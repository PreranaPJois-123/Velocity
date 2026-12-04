"""
auth.py — registration, login, logout, password reset, and the student's own profile.

Sessions are opaque random tokens in an HttpOnly, SameSite=Lax cookie. The
server keeps only the token's SHA-256 hash, so logout (and password reset)
revoke a login immediately. "Remember me" makes the cookie persistent for
30 days; otherwise it is a browser-session cookie backed by a 12-hour server
expiry.
"""
from __future__ import annotations

import logging
import json
import os
import smtplib
import threading
import time
from collections import defaultdict, deque
from email.message import EmailMessage
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator

from . import analytics, db
from . import security as sec

log = logging.getLogger("traceback.auth")

COOKIE = "tb_session"
REMEMBER_SECONDS = 30 * 24 * 3600
SESSION_SECONDS = 12 * 3600
RESET_SECONDS = 30 * 60
LANGS = ("en", "hi", "hinglish", "kn")


def _cookie_secure() -> bool:
    return os.getenv("SESSION_COOKIE_SECURE", "false").lower() in ("1", "true", "yes")


# ------------------------------------------------------------------ request bodies

class RegisterIn(BaseModel):
    full_name: str = Field(..., max_length=200)
    email: str = Field(..., max_length=320)
    password: str = Field(..., max_length=sec.PASSWORD_MAX + 1)
    confirm_password: str = Field(..., max_length=sec.PASSWORD_MAX + 1)
    remember: bool = True

    @field_validator("full_name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = " ".join(v.split())
        if p := sec.name_problem(v):
            raise ValueError(p)
        return v

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = sec.normalise_email(v)
        if p := sec.email_problem(v):
            raise ValueError(p)
        return v

    @field_validator("password")
    @classmethod
    def _password(cls, v: str) -> str:
        if p := sec.password_problem(v):
            raise ValueError(p)
        return v


class LoginIn(BaseModel):
    email: str = Field(..., max_length=320)
    password: str = Field(..., max_length=sec.PASSWORD_MAX + 1)
    remember: bool = False


class ForgotIn(BaseModel):
    email: str = Field(..., max_length=320)


class ResetIn(BaseModel):
    token: str = Field(..., min_length=20, max_length=200)
    password: str = Field(..., max_length=sec.PASSWORD_MAX + 1)
    confirm_password: str = Field(..., max_length=sec.PASSWORD_MAX + 1)

    @field_validator("password")
    @classmethod
    def _password(cls, v: str) -> str:
        if p := sec.password_problem(v):
            raise ValueError(p)
        return v


class PrefsIn(BaseModel):
    """Only preferences the app actually honours."""
    theme: Optional[Literal["light", "dark", "system"]] = None
    solver_mode: Optional[Literal["guide", "steps", "answer"]] = None
    detail: Optional[Literal["brief", "standard", "detailed"]] = None
    hint_size: Optional[Literal["small", "normal"]] = None
    reduced_motion: Optional[bool] = None


class ProfileIn(BaseModel):
    full_name: Optional[str] = Field(None, max_length=200)
    language: Optional[Literal["en", "hi", "hinglish", "kn"]] = None
    onboarded: Optional[bool] = None
    prefs: Optional[PrefsIn] = None

    @field_validator("full_name")
    @classmethod
    def _name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        v = " ".join(v.split())
        if p := sec.name_problem(v):
            raise ValueError(p)
        return v


# ------------------------------------------------------------------ login throttling

_FAILS: dict[str, deque] = defaultdict(deque)
_FAIL_LOCK = threading.Lock()
MAX_FAILS, FAIL_WINDOW = 8, 15 * 60


def _throttle_key(request: Request, email: str) -> str:
    ip = request.client.host if request.client else "?"
    return f"{ip}|{sec.normalise_email(email)}"


def _too_many(key: str) -> bool:
    now = time.time()
    with _FAIL_LOCK:
        q = _FAILS[key]
        while q and q[0] < now - FAIL_WINDOW:
            q.popleft()
        return len(q) >= MAX_FAILS


def _record_fail(key: str) -> None:
    with _FAIL_LOCK:
        _FAILS[key].append(time.time())


def _clear_fails(key: str) -> None:
    with _FAIL_LOCK:
        _FAILS.pop(key, None)


# ------------------------------------------------------------------ session helpers

def _start_session(response: Response, request: Request, uid: int, remember: bool) -> None:
    token = sec.new_token()
    ttl = REMEMBER_SECONDS if remember else SESSION_SECONDS
    db.create_auth_session(sec.token_hash(token), uid, time.time() + ttl, remember,
                           request.headers.get("user-agent", ""))
    response.set_cookie(COOKIE, token, max_age=REMEMBER_SECONDS if remember else None, httponly=True,
                        secure=_cookie_secure(), samesite="lax", path="/")


def optional_user(request: Request) -> Optional[dict]:
    token = request.cookies.get(COOKIE)
    if not token or len(token) > 200:
        return None
    return db.user_for_token(sec.token_hash(token))


def current_user(request: Request) -> dict:
    """FastAPI dependency: the logged-in student, or 401."""
    user = optional_user(request)
    if not user:
        raise HTTPException(401, "Please log in to continue.")
    return user


def owner_key(user: dict) -> str:
    return f"user:{user['id']}"


# ------------------------------------------------------------------ password reset delivery

def deliver_reset(email: str, name: str, link: str) -> None:
    """Email the reset link via SMTP if configured; otherwise log it (development only)."""
    host = os.getenv("SMTP_HOST")
    if not host:
        log.warning("SMTP is not configured — password reset link for %s: %s", email, link)
        return
    msg = EmailMessage()
    msg["Subject"] = "Reset your Velocity password"
    msg["From"] = os.getenv("SMTP_FROM", "Velocity <no-reply@velocity.local>")
    msg["To"] = email
    msg.set_content(f"Hi {name},\n\nSomeone asked to reset the password for your Velocity account.\n"
                    f"Open this link within 30 minutes to choose a new password:\n\n{link}\n\n"
                    f"If this wasn't you, you can ignore this email — your password stays the same.\n\n— TIKO")
    try:
        with smtplib.SMTP(host, int(os.getenv("SMTP_PORT", "587")), timeout=10) as s:
            if os.getenv("SMTP_STARTTLS", "true").lower() in ("1", "true", "yes"):
                s.starttls()
            if os.getenv("SMTP_USER"):
                s.login(os.getenv("SMTP_USER", ""), os.getenv("SMTP_PASSWORD", ""))
            s.send_message(msg)
    except Exception:  # noqa: BLE001 — never reveal delivery problems to the requester
        log.exception("could not send password reset email")


# ------------------------------------------------------------------ routes

router = APIRouter(prefix="/api", tags=["auth"])


@router.post("/auth/register", status_code=201)
def register(body: RegisterIn, request: Request, response: Response):
    if not sec.same(body.password, body.confirm_password):
        raise HTTPException(422, "Passwords do not match.")
    if db.get_user_by_email(body.email):
        raise HTTPException(409, "An account with this email already exists. Try logging in instead.")
    user = db.create_user(body.email, body.full_name, sec.hash_password(body.password))
    if not user:   # lost a race with an identical registration
        raise HTTPException(409, "An account with this email already exists. Try logging in instead.")
    _start_session(response, request, user["id"], body.remember)
    return {"user": db.public_user(user)}


@router.post("/auth/login")
def login(body: LoginIn, request: Request, response: Response):
    key = _throttle_key(request, body.email)
    if _too_many(key):
        raise HTTPException(429, "Too many failed attempts. Please wait 15 minutes, or reset your password.")
    user = db.get_user_by_email(sec.normalise_email(body.email))
    if not sec.verify_password(body.password, user["password_hash"] if user else None):
        _record_fail(key)
        raise HTTPException(401, "Incorrect email or password.")
    _clear_fails(key)
    if sec.needs_rehash(user["password_hash"]):
        db.update_user(user["id"], password_hash=sec.hash_password(body.password))
    _start_session(response, request, user["id"], body.remember)
    return {"user": db.public_user(user)}


@router.post("/auth/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get(COOKIE)
    if token:
        db.delete_auth_session(sec.token_hash(token))
    response.delete_cookie(COOKIE, path="/", httponly=True, secure=_cookie_secure(), samesite="lax")
    return {"ok": True}


@router.get("/auth/me")
def me(user: dict = Depends(current_user)):
    return {"user": db.public_user(user)}


@router.post("/auth/forgot-password")
def forgot_password(body: ForgotIn):
    """Always answers the same way, so it can't be used to discover which emails have accounts."""
    email = sec.normalise_email(body.email)
    user = db.get_user_by_email(email) if not sec.email_problem(email) else None
    if user:
        token = sec.new_token()
        db.create_password_reset(sec.token_hash(token), user["id"], time.time() + RESET_SECONDS)
        base = os.getenv("APP_BASE_URL", "http://localhost:5173").rstrip("/")
        deliver_reset(user["email"], user["full_name"], f"{base}/reset-password?token={token}")
    if os.getenv("SMTP_HOST"):
        return {"ok": True, "delivery": "email",
                "message": "If an account exists for that email, a reset link is on its way. It expires in 30 minutes."}
    # Honest about local setups: without SMTP the link is written to the server log, not emailed.
    return {"ok": True, "delivery": "server_log",
            "message": "Email sending isn't set up on this Velocity server, so no email will arrive. If an account "
                       "exists for that address, the reset link (valid for 30 minutes) was written to the server log "
                       "— ask whoever runs this server, or configure SMTP_* in backend/.env."}


@router.post("/auth/reset-password")
def reset_password(body: ResetIn):
    if not sec.same(body.password, body.confirm_password):
        raise HTTPException(422, "Passwords do not match.")
    uid = db.consume_password_reset(sec.token_hash(body.token))
    if not uid:
        raise HTTPException(400, "This reset link is invalid or has expired. Please request a new one.")
    db.update_user(uid, password_hash=sec.hash_password(body.password))
    db.delete_user_auth_sessions(uid)        # sign out everywhere
    return {"ok": True, "message": "Password updated. Please log in with your new password."}


@router.get("/me")
def my_profile(user: dict = Depends(current_user)):
    return {"user": db.public_user(user)}


@router.patch("/me")
def update_profile(body: ProfileIn, user: dict = Depends(current_user)):
    prefs = None
    if body.prefs is not None:
        prefs = json.dumps({**db.user_prefs(user), **body.prefs.model_dump(exclude_none=True)})
    u = db.update_user(user["id"], full_name=body.full_name, language=body.language,
                       onboarded=None if body.onboarded is None else int(body.onboarded), prefs=prefs)
    return {"user": db.public_user(u)}


@router.get("/me/dna", tags=["analytics"])
def my_dna(user: dict = Depends(current_user)):
    """Misconception DNA: recurring mistake patterns by strand, from this student's sessions only."""
    return analytics.dna(owner_key(user))


@router.get("/me/progress", tags=["analytics"])
def my_progress(user: dict = Depends(current_user)):
    """Questions attempted, mistakes found/corrected, concepts mastered, history and badges — all from real sessions."""
    data = analytics.summary(owner_key(user))
    data.pop("student", None)
    return data
