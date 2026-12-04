"""
token_budget.py — backend-enforced AI token budget for every Gemini request.

Policy
  WEEKLY_TOKEN_CAP = WEEKLY_TOKEN_BUDGET × 0.03      (calendar week, Monday 00:00 UTC)
  DAILY_TOKEN_LIMIT                                    (optional, calendar day UTC; 0/unset = no separate daily limit)
  If WEEKLY_TOKEN_BUDGET is not configured, AI requests are refused: the budget must be set
  deliberately before production AI use. Non-AI features keep working.

Lifecycle of one provider request (ai.py calls this for every attempt, retries included)
  1. reserve()   inside one SQLite IMMEDIATE transaction (a write lock across threads, tabs and
                 processes): sum what this day / week has used or still holds in reservation,
                 and insert a reservation for an upper bound (conservative input estimate +
                 max_output_tokens). If it does not fit, nothing is sent.
  2. the request is sent
  3. settle()    replaces the reservation with the provider's usage_metadata (estimated=0).
                 No metadata -> the reservation stays charged and is marked estimated=1.
     fail()      provider returned an HTTP error -> 0 tokens (not billed); network error or
                 timeout -> the reservation stays charged as an estimate (we can't know).
  Reservations never released (crash) expire after RESERVATION_TTL but stay counted until then.

Input estimates are deliberately high: 1 token per 3 characters, IMAGE_TOKENS per image,
PDF_PAGE_TOKENS per PDF page. They are only used to reserve, and are always labelled estimates.
"""
from __future__ import annotations

import datetime as dt
import io
import json
import logging
import math
import os
import re
import threading
import time
from dataclasses import dataclass
from typing import Optional

from . import db

log = logging.getLogger("velocity.tokens")

WEEKLY_CAP_FRACTION = 0.03
IMAGE_TOKENS = 1800
PDF_PAGE_TOKENS = 800
CHARS_PER_TOKEN = 3
RESERVATION_TTL = 30 * 60
ALERT_LEVELS = (0.8, 0.95)

_lock = threading.Lock()
_alerted: set[tuple[float, float]] = set()


class BudgetExceeded(RuntimeError):
    """The request would break the daily limit or the weekly cap (or no budget is configured)."""

    def __init__(self, message: str, scope: str, resets_at: Optional[float] = None):
        super().__init__(message)
        self.scope = scope
        self.resets_at = resets_at


@dataclass
class Config:
    weekly_budget: int
    weekly_cap: int
    daily_limit: int

    @property
    def configured(self) -> bool:
        return self.weekly_budget > 0


def _int_env(name: str) -> int:
    raw = (os.getenv(name) or "").strip().replace("_", "").replace(",", "")
    try:
        return max(0, int(raw)) if raw else 0
    except ValueError:
        log.error("%s=%r is not a whole number; treating it as not configured", name, raw)
        return 0


def config() -> Config:
    budget = _int_env("WEEKLY_TOKEN_BUDGET")
    return Config(budget, math.floor(budget * WEEKLY_CAP_FRACTION), _int_env("DAILY_TOKEN_LIMIT"))


# ------------------------------------------------------------------ windows (UTC)

def day_start(now: Optional[float] = None) -> float:
    n = dt.datetime.fromtimestamp(now or time.time(), dt.timezone.utc)
    return n.replace(hour=0, minute=0, second=0, microsecond=0).timestamp()


def week_start(now: Optional[float] = None) -> float:
    n = dt.datetime.fromtimestamp(now or time.time(), dt.timezone.utc)
    monday = (n - dt.timedelta(days=n.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
    return monday.timestamp()


# ------------------------------------------------------------------ estimates

def estimate_input(texts: list[str], parts: Optional[list] = None) -> int:
    """Conservative upper estimate of input tokens for a request."""
    n = sum(math.ceil(len(t or "") / CHARS_PER_TOKEN) for t in texts)
    for p in parts or []:
        if isinstance(p, str):
            n += math.ceil(len(p) / CHARS_PER_TOKEN)
            continue
        blob = getattr(p, "inline_data", None)
        mime = (getattr(blob, "mime_type", "") or "") if blob else ""
        if mime == "application/pdf":
            pages = 1
            try:
                from pypdf import PdfReader
                pages = max(1, len(PdfReader(io.BytesIO(blob.data)).pages))
            except Exception:  # noqa: BLE001 - unknown page count: assume a large document
                pages = 50
            n += pages * PDF_PAGE_TOKENS
        elif mime.startswith("image/"):
            n += IMAGE_TOKENS
        else:
            n += IMAGE_TOKENS   # unknown media: same conservative allowance
    return n + 50                # request framing / system overhead


# ------------------------------------------------------------------ ledger

# a live reservation counts as the larger of what it reserved and what is already recorded
_CHARGE = ("CASE WHEN status='reserved' AND reserved_tokens > total_tokens THEN reserved_tokens "
           "ELSE total_tokens END")


def _used_since(con, since: float, now: float) -> int:
    # reservations that were never settled (e.g. a process crash) keep charging what they reserved
    return int(con.execute(f"SELECT COALESCE(SUM({_CHARGE}), 0) FROM ai_usage WHERE created >= ?",
                           (since,)).fetchone()[0])


def reserve(feature: str, model: str, owner: Optional[str], tokens: int, now: Optional[float] = None) -> int:
    """Atomically reserve `tokens`. Returns the ledger row id, or raises BudgetExceeded."""
    cfg = config()
    now = now or time.time()
    if not cfg.configured:
        raise BudgetExceeded("AI features are switched off: the weekly AI token budget (WEEKLY_TOKEN_BUDGET) "
                             "has not been configured on this server.", "unconfigured")
    tokens = max(1, int(tokens))
    # one exclusive transaction per reservation: SQLite BEGIN IMMEDIATE / Postgres advisory lock,
    # plus an in-process lock, so concurrent requests from any feature, model or process can't overspend
    with _lock, db.connect(exclusive=True) as con:
        ws, ds = week_start(now), day_start(now)
        week_used = _used_since(con, ws, now)
        if week_used + tokens > cfg.weekly_cap:
            raise BudgetExceeded(
                "Velocity's weekly AI allowance has been used up, so AI features are paused. "
                "Everything you saved is safe, and non-AI features still work. The allowance resets "
                "on Monday at 00:00 UTC.", "weekly", ws + 7 * 86400)
        if cfg.daily_limit:
            day_used = _used_since(con, ds, now)
            if day_used + tokens > cfg.daily_limit:
                raise BudgetExceeded(
                    "Velocity's daily AI allowance has been used up. AI features come back at 00:00 UTC; "
                    "everything else keeps working.", "daily", ds + 86400)
        rid = con.insert(
            "INSERT INTO ai_usage (created, owner, feature, model, status, reserved_tokens, estimated, updated) "
            "VALUES (?,?,?,?, 'reserved', ?, 1, ?)", (now, owner, feature, model, tokens, now))
    return rid


def settle(rid: int, input_tokens: Optional[int], output_tokens: Optional[int], total_tokens: Optional[int]) -> None:
    """Record the provider's actual usage and release the rest of the reservation."""
    now = time.time()
    with _lock, db.connect() as con:
        r = con.execute("SELECT reserved_tokens FROM ai_usage WHERE id=?", (rid,)).fetchone()
        if not r:
            return
        if total_tokens is None and input_tokens is None and output_tokens is None:
            # no usage metadata: keep charging the reservation, clearly marked as an estimate
            con.execute("UPDATE ai_usage SET status='done', total_tokens=reserved_tokens, estimated=1, updated=? "
                        "WHERE id=?", (now, rid))
        else:
            i, o = int(input_tokens or 0), int(output_tokens or 0)
            t = int(total_tokens) if total_tokens else i + o
            con.execute("UPDATE ai_usage SET status='done', input_tokens=?, output_tokens=?, total_tokens=?, "
                        "estimated=0, updated=? WHERE id=?", (i, o, t, now, rid))
    _maybe_alert()


def fail(rid: int, error: str, charged: bool) -> None:
    """A request failed. charged=True keeps the reservation as an estimated charge (timeouts etc.)."""
    now = time.time()
    with _lock, db.connect() as con:
        if charged:
            con.execute("UPDATE ai_usage SET status='failed', total_tokens=reserved_tokens, estimated=1, error=?, "
                        "updated=? WHERE id=?", (error[:300], now, rid))
        else:
            con.execute("UPDATE ai_usage SET status='failed', total_tokens=0, estimated=0, error=?, updated=? "
                        "WHERE id=?", (error[:300], now, rid))


def record_cache_hit(feature: str, owner: Optional[str]) -> None:
    now = time.time()
    with _lock, db.connect() as con:
        con.execute("INSERT INTO ai_usage (created, owner, feature, model, status, estimated, updated) "
                    "VALUES (?,?,?,NULL,'cached',0,?)", (now, owner, feature, now))


def _maybe_alert() -> None:
    cfg = config()
    if not cfg.weekly_cap:
        return
    ws = week_start()
    with db.connect() as con:
        used = _used_since(con, ws, time.time())
    for lvl in ALERT_LEVELS:
        if used >= cfg.weekly_cap * lvl and (ws, lvl) not in _alerted:
            _alerted.add((ws, lvl))
            log.warning("AI token usage at %d%% of the weekly cap (%d / %d tokens)", int(lvl * 100), used, cfg.weekly_cap)


# ------------------------------------------------------------------ reporting (admin only)

def report(now: Optional[float] = None) -> dict:
    cfg = config()
    now = now or time.time()
    ws, ds = week_start(now), day_start(now)
    with db.connect() as con:
        week_used = _used_since(con, ws, now)
        day_used = _used_since(con, ds, now)
        rows = [dict(r) for r in con.execute(
            f"SELECT feature, model, status, estimated, input_tokens, output_tokens, {_CHARGE} AS charged "
            "FROM ai_usage WHERE created >= ?", (ws,)).fetchall()]

    def group(key: str) -> list[dict]:
        out: dict[str, dict] = {}
        for r in rows:
            k = r[key] or "—"
            g = out.setdefault(k, {key: k, "requests": 0, "tokens": 0, "input": 0, "output": 0})
            g["requests"] += 1
            g["tokens"] += r["charged"]
            g["input"] += r["input_tokens"]
            g["output"] += r["output_tokens"]
        return sorted(out.values(), key=lambda g: -g["tokens"])

    actual = sum(r["charged"] for r in rows if not r["estimated"])
    estimated = sum(r["charged"] for r in rows if r["estimated"])
    pct = (week_used / cfg.weekly_cap * 100) if cfg.weekly_cap else 0.0
    return {
        "configured": cfg.configured,
        "weekly_budget": cfg.weekly_budget,
        "cap_fraction": WEEKLY_CAP_FRACTION,
        "weekly_cap": cfg.weekly_cap,
        "weekly_used": week_used,
        "weekly_remaining": max(0, cfg.weekly_cap - week_used),
        "weekly_percent": round(pct, 2),
        "alert": "blocked" if cfg.weekly_cap and week_used >= cfg.weekly_cap else
                 "critical" if pct >= 95 else "warning" if pct >= 80 else "ok",
        "daily_limit": cfg.daily_limit,
        "daily_used": day_used,
        "week_starts": ws, "week_resets": ws + 7 * 86400, "day_resets": ds + 86400,
        "input_tokens": sum(r["input_tokens"] for r in rows),
        "output_tokens": sum(r["output_tokens"] for r in rows),
        "actual_tokens": actual,
        "estimated_tokens": estimated,
        "requests": {s: sum(1 for r in rows if r["status"] == s) for s in ("done", "failed", "cached", "reserved")},
        "by_model": [g for g in group("model") if g["model"] != "—"],
        "by_feature": group("feature"),
        "provider_limits": provider_limits(),
        "budget_note": "WEEKLY_TOKEN_BUDGET is your own safety budget, not Google's quota. Google's real "
                       "limits are shown under provider_limits as Google reports them.",
    }



# ------------------------------------------------------------------ Google's own limits (observed, never guessed)
# An API key cannot read the project's quotas. The only real source is Google's 429 response,
# which names the quota that was hit (e.g. GenerateRequestsPerDayPerProjectPerModel-FreeTier = 20)
# and when to retry. We record exactly that, and skip a model until its retry time.

_RETRY_RE = re.compile(r"retry(?:Delay)?['\"]?\s*[:=]?\s*['\"]?(\d+(?:\.\d+)?)s", re.I)
_RETRY_HMS = re.compile(r"retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?", re.I)


def _quota_details(exc: Exception, msg: str) -> tuple[list[dict], Optional[float]]:
    details = getattr(exc, "details", None)
    blob = json.dumps(details) if isinstance(details, (dict, list)) else msg
    quotas = []
    for m in re.finditer(r"quotaId['\"]?\s*:\s*['\"]([^'\"]+)", blob):
        tail = blob[m.end():m.end() + 300]
        val = re.search(r"quotaValue['\"]?\s*:\s*['\"]?([0-9]+)", tail) or \
            re.search(r"quotaValue['\"]?\s*:\s*['\"]?([0-9]+)", blob[max(0, m.start() - 300):m.start()])
        metric = re.search(r"quotaMetric['\"]?\s*:\s*['\"]([^'\"]+)", blob[max(0, m.start() - 300):m.end() + 300])
        quotas.append({"quota_id": m.group(1), "quota_value": val.group(1) if val else None,
                       "quota_metric": metric.group(1) if metric else None})
    delay = None
    r = _RETRY_RE.search(blob)
    if r:
        delay = float(r.group(1))
    else:
        h = _RETRY_HMS.search(blob)
        if h and any(h.groups()):
            delay = int(h.group(1) or 0) * 3600 + int(h.group(2) or 0) * 60 + float(h.group(3) or 0)
    return quotas, delay


def observe_provider_error(model: str, exc: Exception, msg: str, now: Optional[float] = None) -> None:
    """On a 429 / RESOURCE_EXHAUSTED: remember Google's quota and cool the model down until its retry time."""
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if code != 429 and "RESOURCE_EXHAUSTED" not in msg:
        return
    now = now or time.time()
    quotas, delay = _quota_details(exc, msg)
    until = now + (delay if delay is not None else 60)       # unknown retry time: back off for a minute
    rows = quotas or [{"quota_id": "unknown", "quota_value": None, "quota_metric": None}]
    with db.connect() as con:
        for q in rows:
            con.execute(
                "INSERT INTO provider_limits (model, quota_id, quota_metric, quota_value, retry_until, observed, hits) "
                "VALUES (?,?,?,?,?,?,1) ON CONFLICT(model, quota_id) DO UPDATE SET "
                "quota_metric=excluded.quota_metric, quota_value=excluded.quota_value, "
                "retry_until=excluded.retry_until, observed=excluded.observed, hits=provider_limits.hits+1",
                (model, q["quota_id"], q["quota_metric"], q["quota_value"], until, now))
    log.warning("Google quota hit for %s (%s); skipping it until %s UTC", model,
                ", ".join(f"{q['quota_id']}={q['quota_value']}" for q in rows),
                time.strftime("%Y-%m-%d %H:%M", time.gmtime(until)))


def model_cooling(model: str, now: Optional[float] = None) -> Optional[float]:
    """If Google told us to wait for this model, the time we may retry; else None."""
    now = now or time.time()
    with db.connect() as con:
        r = con.execute("SELECT MAX(retry_until) FROM provider_limits WHERE model=?", (model,)).fetchone()
    until = r[0] if r else None
    return float(until) if until and until > now else None


def provider_limits() -> list[dict]:
    with db.connect() as con:
        rows = con.execute("SELECT model, quota_id, quota_metric, quota_value, retry_until, observed, hits "
                           "FROM provider_limits ORDER BY observed DESC").fetchall()
    now = time.time()
    return [{**dict(r), "cooling": bool(r["retry_until"] and r["retry_until"] > now)} for r in rows]
