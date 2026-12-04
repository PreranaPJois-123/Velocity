"""
security.py — password hashing, opaque tokens, input rules.

* Passwords are hashed with Argon2id (argon2-cffi defaults: 64 MiB, t=3, p=4).
  Plain-text passwords are never stored or logged.
* Session and reset tokens are 256-bit random strings. Only their SHA-256 hash
  is stored, so a leaked database cannot be replayed as a login.
"""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

# OWASP-recommended Argon2id parameters (19 MiB, t=2, p=1): keeps strong
# brute-force resistance while preventing OOM 502 crashes on 512 MB hosts.
# Existing hashes with older parameters remain fully verifiable via verify().
_ph = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)
# Verifying against this when the email is unknown keeps login timing uniform.
_DUMMY_HASH = _ph.hash(secrets.token_urlsafe(16))

EMAIL_RE = re.compile(r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
                      r"(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$")
PASSWORD_MIN, PASSWORD_MAX = 8, 128


def hash_password(password: str) -> str:
    return _ph.hash(password)


def verify_password(password: str, stored_hash: str | None) -> bool:
    try:
        return _ph.verify(stored_hash or _DUMMY_HASH, password) and stored_hash is not None
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_rehash(stored_hash: str) -> bool:
    try:
        return _ph.check_needs_rehash(stored_hash)
    except InvalidHashError:
        return False


def new_token() -> str:
    return secrets.token_urlsafe(32)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def same(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())


def normalise_email(email: str) -> str:
    return email.strip().lower()


def email_problem(email: str) -> str | None:
    if not email:
        return "Please enter your email address."
    if len(email) > 254 or not EMAIL_RE.match(email):
        return "Please enter a valid email address, like name@example.com."
    return None


def password_problem(password: str) -> str | None:
    if len(password) < PASSWORD_MIN:
        return f"Password must be at least {PASSWORD_MIN} characters."
    if len(password) > PASSWORD_MAX:
        return f"Password must be at most {PASSWORD_MAX} characters."
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        return "Password must contain at least one letter and one number."
    return None


def name_problem(name: str) -> str | None:
    if len(name) < 2:
        return "Please enter your full name (at least 2 characters)."
    if len(name) > 80:
        return "Name must be at most 80 characters."
    if any(ord(c) < 32 for c in name):
        return "Name contains invalid characters."
    return None
