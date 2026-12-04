"""
ai.py — the single gateway to the Gemini API (google-genai SDK).

Gemini is used for language jobs only:
  * reading handwriting into structured JSON          (handwriting_reader.py)
  * rewording / translating tutor messages            (hint_generator.py)
  * answering "Ask TIKO" doubts about the current step (adaptive_tutor.py)
  * Smart Notes: reading scanned PDFs, writing study notes and answering
    questions grounded in the student's own document     (smart_notes.py)
  * AI Solver: reading a question and writing a worked solution — whose
    answers SymPy then verifies independently           (solver.py)

It never decides mathematical correctness. Everything degrades gracefully: with no key
(or no configured token budget) callers fall back to deterministic behaviour.

Every provider request passes through token_budget: reserve → send → settle/fail.
Identical requests are answered from a cache, and concurrent identical requests
(two tabs, a double click, a refresh) wait for the first one instead of paying twice.
"""
from __future__ import annotations

import contextvars
import hashlib
import json
import logging
import os
import re
import threading
import time
from typing import Callable, Optional, Type

from pydantic import BaseModel

from . import db, token_budget as tb

log = logging.getLogger("velocity.ai")

# Model is configurable; we try the configured one first, then fall back
# through a short list of Flash models. gemini-2.5-flash was dropped: it is closed
# to new API keys. The Lite models are the fallback when Flash is overloaded.
DEFAULT_MODELS = ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]

# Errors worth trying the next model for: model missing, overloaded, out of quota, or too slow.
_RETRYABLE = ("not found", "404", "not supported", "503", "504", "unavailable", "overloaded",
              "high demand", "429", "resource_exhausted", "no longer available",
              "timed out", "timeout", "deadline")

# Without a timeout a stalled Gemini request blocks its worker forever.
TIMEOUT_MS = int(os.getenv("GEMINI_TIMEOUT_MS", "120000"))
SLOW_COOLDOWN_S = 10 * 60
CACHE_TTL = 7 * 86400
DEFAULT_MAX_OUTPUT = 2048

# Models that recently timed out (504 / deadline) are deprioritised behind faster fallbacks.
_slow_until: dict[str, float] = {}
_slow_lock = threading.Lock()

# Who the current AI request is for (an owner key like "user:12"); set by callers.
owner_ctx: contextvars.ContextVar[Optional[str]] = contextvars.ContextVar("ai_owner", default=None)
progress_ctx: contextvars.ContextVar[Optional[Callable[[str], None]]] = contextvars.ContextVar("ai_progress", default=None)


def _retryable(exc: Exception) -> bool:
    msg = str(exc).lower()
    return any(k in msg for k in _RETRYABLE)


def _models() -> list[str]:
    env = os.getenv("GEMINI_MODEL", "").strip()
    return ([env] if env else []) + [m for m in DEFAULT_MODELS if m != env]


_client = None


def _raw_key() -> str:
    return (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()


def key_fingerprint(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def key_revoked() -> bool:
    """True when the configured key is on the GEMINI_REVOKED_KEY_SHA256 list (leaked keys).
    Only SHA-256 fingerprints are stored, never the keys themselves."""
    k = _raw_key()
    revoked = {h.strip().lower() for h in os.getenv("GEMINI_REVOKED_KEY_SHA256", "").split(",") if h.strip()}
    return bool(k) and key_fingerprint(k) in revoked


def key_present() -> bool:
    """A usable key is configured (set, and not a revoked/leaked one)."""
    return bool(_raw_key()) and not key_revoked()


def available() -> bool:
    """AI can be used: a usable key exists AND a weekly token budget has been configured."""
    return key_present() and tb.config().configured


def state() -> str:
    """Why AI is on or off — safe for /api/health (no secrets, no numbers)."""
    if not _raw_key():
        return "no_key"
    if key_revoked():
        return "revoked_key"
    if not tb.config().configured:
        return "no_budget"
    return "ok"


def _redact(text) -> str:
    """Remove the API key from any text before it is logged, stored or shown."""
    text = str(text)
    k = _raw_key()
    if k and len(k) >= 8:
        text = text.replace(k, "[redacted-key]")
    return re.sub(r"(key=)[A-Za-z0-9_\-.]{16,}", r"\1[redacted-key]", text)


def install_log_redaction() -> None:
    """Scrub the key from EVERY log record, from any logger and any handler (including ones added
    later by uvicorn or a library): the redaction happens when the record is created."""
    old = logging.getLogRecordFactory()
    if getattr(old, "_velocity_redacts", False):
        return

    def factory(*args, **kwargs):
        record = old(*args, **kwargs)
        k = _raw_key()
        if k and len(k) >= 8:
            try:
                msg = record.getMessage()
            except Exception:  # noqa: BLE001 - malformed record: leave it to logging
                return record
            if k in msg:
                record.msg, record.args = _redact(msg), ()
            if record.exc_info and record.exc_info[1] is not None and k in str(record.exc_info[1]):
                record.exc_text = _redact(logging.Formatter().formatException(record.exc_info))
                record.exc_info = None
        return record

    factory._velocity_redacts = True
    logging.setLogRecordFactory(factory)


install_log_redaction()


def client():
    global _client
    if _client is None:
        from google import genai  # imported lazily so tests run without the SDK configured
        from google.genai import types
        _client = genai.Client(api_key=_raw_key(), http_options=types.HttpOptions(timeout=TIMEOUT_MS))
    return _client


class AIError(RuntimeError):
    def __init__(self, message: str, *, kind: str = "error", retryable: bool = True):
        super().__init__(message)
        self.kind = kind
        self.retryable = retryable


def _mark_slow(model: str, seconds: float = SLOW_COOLDOWN_S) -> None:
    with _slow_lock:
        _slow_until[model] = max(_slow_until.get(model, 0.0), time.time() + seconds)


def _is_slow(model: str) -> bool:
    now = time.time()
    with _slow_lock:
        until = _slow_until.get(model, 0.0)
        if until and until <= now:
            _slow_until.pop(model, None)
            return False
        return until > now


def _is_timeout_error(exc: Exception, msg: str) -> bool:
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    low = msg.lower()
    return isinstance(exc, TimeoutError) or code == 504 or any(k in low for k in ("504", "deadline", "timed out", "timeout"))


def _is_rate_limit_error(exc: Exception, msg: str) -> bool:
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    low = msg.lower()
    return code == 429 or "429" in low or "resource_exhausted" in low or "quota" in low


def _is_auth_error(exc: Exception, msg: str) -> bool:
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    low = msg.lower()
    return code in (401, 403) or "permission_denied" in low or "api_key_invalid" in low or "unauthenticated" in low


class BudgetError(AIError):
    """Raised instead of calling Gemini when the daily limit / weekly cap would be broken."""

    def __init__(self, exc: tb.BudgetExceeded):
        super().__init__(str(exc))
        self.scope = exc.scope
        self.resets_at = exc.resets_at


# ------------------------------------------------------------------ cache + in-flight de-duplication

_inflight: dict[str, threading.Event] = {}
_inflight_lock = threading.Lock()


def _part_fingerprint(p) -> str:
    if isinstance(p, str):
        return p
    blob = getattr(p, "inline_data", None)
    if blob is not None and getattr(blob, "data", None) is not None:
        return f"{blob.mime_type}:{hashlib.sha256(blob.data).hexdigest()}"
    return repr(p)


def _cache_key(kind: str, feature: str, system: str, parts: list, extra: str) -> str:
    h = hashlib.sha256()
    for piece in (kind, feature, system, extra, *map(_part_fingerprint, parts)):
        h.update(piece.encode("utf-8", "ignore"))
        h.update(b"\x00")
    return h.hexdigest()


def _cache_get(key: str) -> Optional[str]:
    with db.connect() as con:
        r = con.execute("SELECT response, created FROM ai_cache WHERE key=?", (key,)).fetchone()
    if r and time.time() - r["created"] < CACHE_TTL:
        return r["response"]
    return None


def _cache_put(key: str, feature: str, response: str) -> None:
    with db.connect() as con:
        con.execute("INSERT INTO ai_cache (key, feature, response, created) VALUES (?,?,?,?) "
                    "ON CONFLICT(key) DO UPDATE SET feature=excluded.feature, response=excluded.response, "
                    "created=excluded.created",
                    (key, feature, response, time.time()))


def _usage(resp) -> tuple[Optional[int], Optional[int], Optional[int]]:
    u = getattr(resp, "usage_metadata", None)
    if u is None:
        return None, None, None
    inp = getattr(u, "prompt_token_count", None)
    out = (getattr(u, "candidates_token_count", None) or 0) + (getattr(u, "thoughts_token_count", None) or 0)
    tot = getattr(u, "total_token_count", None)
    if inp is None and tot is None and not out:
        return None, None, None
    return inp, out, tot


def _is_http_error(exc: Exception) -> bool:
    """The provider answered with an error status (not billed) vs. we don't know (timeout/network)."""
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    return isinstance(code, int) and 400 <= code < 600


def _call(kind: str, parts: list, system: str, temperature: float, feature: str, max_output: int,
          schema: Optional[Type[BaseModel]], cache: bool, *,
          timeout_ms: Optional[int] = None, disable_thinking: bool = False,
          on_progress: Optional[Callable[[str], None]] = None) -> str:
    """Budgeted, cached, de-duplicated call. Returns the raw response text."""
    if not key_present():
        raise AIError("GEMINI_API_KEY is not set", kind="config", retryable=False)
    owner = owner_ctx.get()
    eff_timeout_ms = min(TIMEOUT_MS, timeout_ms) if timeout_ms else TIMEOUT_MS
    key = _cache_key(kind, feature, system, parts, f"{temperature}|{max_output}|{schema.__name__ if schema else ''}")

    def progress(text: str) -> None:
        cb = on_progress or progress_ctx.get()
        if cb:
            try:
                cb(text)
            except Exception:  # noqa: BLE001
                pass

    if cache:
        hit = _cache_get(key)
        if hit is not None:
            progress("Loaded cached transcription")
            tb.record_cache_hit(feature, owner)
            return hit
        with _inflight_lock:
            ev = _inflight.get(key)
            leader = ev is None
            if leader:
                ev = _inflight[key] = threading.Event()
        if not leader:      # an identical request is already running: wait for it, then use its result
            progress("Joining identical in-progress analysis…")
            ev.wait(timeout=min(eff_timeout_ms / 1000 * len(_models()) + 5, 90))
            hit = _cache_get(key)
            if hit is not None:
                tb.record_cache_hit(feature, owner)
                return hit
            # the first request failed: fall through and try ourselves (still budgeted)

    from google.genai import types
    texts = [system] + [p for p in parts if isinstance(p, str)]
    reserve_tokens = tb.estimate_input(texts, [p for p in parts if not isinstance(p, str)]) + max_output
    last: Optional[Exception] = None
    saw_rate_limit = False
    saw_timeout = False
    started = time.monotonic()
    max_total_s = max(eff_timeout_ms / 1000 * 2.2, 45.0)
    try:
        models = _models()
        usable = [m for m in models if not tb.model_cooling(m)]
        if not usable:
            until = min(tb.model_cooling(m) or 0 for m in models)
            raise AIError("Google Gemini's request quota for every configured model is temporarily exhausted. "
                          f"Please retry after {time.strftime('%H:%M UTC', time.gmtime(until))}, "
                          "or try a sample notebook in the meantime.", kind="rate_limit", retryable=True)
        # Put models that recently timed out after faster fallbacks so students aren't stalled repeatedly.
        usable.sort(key=lambda m: 1 if _is_slow(m) else 0)
        for idx, model in enumerate(usable):
            if idx > 0 and (time.monotonic() - started) >= max_total_s:
                saw_timeout = True
                break
            try:
                rid = tb.reserve(feature, model, owner, reserve_tokens)
            except tb.BudgetExceeded as exc:
                raise BudgetError(exc) from exc
            progress(f"Reading with {model}…" if idx == 0 else f"Switched to fallback {model}…")
            t0 = time.monotonic()
            try:
                cfg: dict = dict(system_instruction=system, temperature=temperature, max_output_tokens=max_output,
                                 http_options=types.HttpOptions(timeout=eff_timeout_ms))
                if schema is not None:
                    cfg.update(response_mime_type="application/json", response_schema=schema)
                resp = client().models.generate_content(model=model, contents=parts,
                                                        config=types.GenerateContentConfig(**cfg))
            except Exception as exc:  # noqa: BLE001 - account for it, then try the next model
                elapsed = time.monotonic() - t0
                msg = _redact(exc)
                tb.fail(rid, msg, charged=not _is_http_error(exc))
                tb.observe_provider_error(model, exc, msg)       # records Google's quota + cooldown on 429
                last = exc
                if _is_timeout_error(exc, msg):
                    saw_timeout = True
                    # Only mark a model slow when a real network/provider timeout occurred (504 or >= 5s).
                    if getattr(exc, "code", None) == 504 or "504" in msg or elapsed >= 5.0:
                        _mark_slow(model)
                    log.warning("Gemini model %s timed out after %.1fs: %s", model, elapsed, msg[:300])
                    if idx + 1 < len(usable):
                        progress(f"{model} timed out after {int(round(elapsed))}s — trying {usable[idx + 1]}…")
                elif _is_rate_limit_error(exc, msg):
                    saw_rate_limit = True
                    log.warning("Gemini model %s rate-limited (429) after %.1fs: %s", model, elapsed, msg[:300])
                    if idx + 1 < len(usable):
                        progress(f"{model} hit rate limit — trying {usable[idx + 1]}…")
                else:
                    if (getattr(exc, "code", None) == 503 or "503" in msg or "high demand" in msg.lower()) and elapsed >= 1.0:
                        _mark_slow(model, 180)
                    log.warning("Gemini model %s failed after %.1fs: %s", model, elapsed, msg[:400])
                    if idx + 1 < len(usable) and _retryable(exc):
                        progress(f"{model} is busy — switching to {usable[idx + 1]}…")
                if _is_auth_error(exc, msg):
                    raise AIError("Gemini API rejected this request (HTTP 401/403). Please verify GEMINI_API_KEY permissions.",
                                  kind="auth", retryable=False) from exc
                if _retryable(exc):
                    continue
                break
            tb.settle(rid, *_usage(resp))
            text = (resp.text or "").strip()
            if schema is not None:
                parsed = getattr(resp, "parsed", None)
                if parsed is not None:
                    text = parsed.model_dump_json() if isinstance(parsed, BaseModel) else json.dumps(parsed)
            if cache and text:
                _cache_put(key, feature, text)
            return text
        if saw_rate_limit and not saw_timeout:
            raise AIError("Google Gemini's rate limit (HTTP 429) was reached across available models. "
                          "Please wait a minute and tap Retry, or try a sample notebook.",
                          kind="rate_limit", retryable=True)
        if saw_timeout:
            raise AIError("Reading your handwriting took too long and timed out. Your photo is still saved — tap Retry to try again.",
                          kind="timeout", retryable=True)
        raise AIError(f"Gemini request failed: {_redact(last)[:300]}", kind="error", retryable=True)
    finally:
        if cache:
            with _inflight_lock:
                done = _inflight.pop(key, None)
            if done is not None:
                done.set()


def generate_json(parts: list, schema: Type[BaseModel], system: str, temperature: float = 0.0, *,
                  feature: str = "other", max_output: int = DEFAULT_MAX_OUTPUT, cache: bool = True,
                  timeout_ms: Optional[int] = None, disable_thinking: bool = False,
                  on_progress: Optional[Callable[[str], None]] = None) -> BaseModel:
    """Call Gemini with a response schema and return a validated Pydantic object."""
    if not available():
        if key_present() and not tb.config().configured:
            raise BudgetError(tb.BudgetExceeded("AI is switched off until WEEKLY_TOKEN_BUDGET is configured.", "unconfigured"))
        raise AIError("GEMINI_API_KEY is not set", kind="config", retryable=False)
    text = _call("json", parts, system, temperature, feature, max_output, schema, cache,
                 timeout_ms=timeout_ms, disable_thinking=disable_thinking, on_progress=on_progress)
    try:
        return schema.model_validate(json.loads(text))
    except Exception as exc:  # noqa: BLE001 - e.g. output cut off at max_output_tokens
        raise AIError(f"Gemini returned an unreadable answer: {exc}", kind="parse", retryable=True) from exc


def generate_text(prompt: str, system: str, temperature: float = 0.4, parts: Optional[list] = None, *,
                  feature: str = "other", max_output: int = DEFAULT_MAX_OUTPUT, cache: bool = True) -> str:
    """Plain-text answer. `parts` (e.g. a PDF Part) are sent before the prompt."""
    if not available():
        if key_present() and not tb.config().configured:
            raise BudgetError(tb.BudgetExceeded("AI is switched off until WEEKLY_TOKEN_BUDGET is configured.", "unconfigured"))
        raise AIError("GEMINI_API_KEY is not set")
    return _call("text", [*(parts or []), prompt], system, temperature, feature, max_output, None, cache)
