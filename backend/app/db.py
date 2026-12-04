"""
db.py — persistence: student accounts, login sessions, learning sessions, events, AI ledger, files.

Two engines, one API:
  * SQLite (default) — backend/data/traceback.db. Zero setup, good for local development.
  * PostgreSQL — set DATABASE_URL=postgresql://... Durable on hosts whose disk is wiped on
    every deploy/restart (e.g. Render's free web services), and safe for several processes.

Callers write portable SQL with `?` placeholders; the Postgres adapter translates them.
Every learning session / event is stored against an *owner key*:
  user:<id>             a registered student
  demo:<visitor>:<a|b>  the evaluator-only Student A / B sandbox
"""
from __future__ import annotations

import json
import os
import re
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any, Optional

DATA_DIR = Path(os.getenv("TRACEBACK_DATA_DIR", Path(__file__).resolve().parent.parent / "data"))
DB_PATH = DATA_DIR / "traceback.db"
UPLOADS = DATA_DIR / "uploads"
_lock = threading.Lock()


def _db_url() -> str:
    return os.getenv("DATABASE_URL", "").strip()


def engine() -> str:
    return "postgres" if _db_url().startswith(("postgres://", "postgresql://")) else "sqlite"


def engine_label() -> str:
    """Safe to show/log: never includes the URL, host or credentials."""
    return "PostgreSQL" if engine() == "postgres" else "SQLite"


IntegrityError: tuple = (sqlite3.IntegrityError,)
try:  # psycopg is only needed when DATABASE_URL points at Postgres
    import psycopg  # type: ignore
    IntegrityError = (sqlite3.IntegrityError, psycopg.IntegrityError)
except ImportError:  # pragma: no cover
    psycopg = None

LEDGER_LOCK_KEY = 7340177     # pg_advisory_xact_lock key that serialises AI-budget reservations


class Row(dict):
    """dict row that also supports r[0] like sqlite3.Row."""
    def __getitem__(self, k):
        if isinstance(k, int):
            return list(self.values())[k]
        return super().__getitem__(k)


def _pg_rows(cursor):
    names = [c.name for c in cursor.description or []]
    return lambda values: Row(zip(names, values))


_QMARK = re.compile(r"\?")


def pg_sql(sql: str) -> str:
    """Portable SQL (sqlite flavour, ? placeholders) -> psycopg SQL."""
    return _QMARK.sub("%s", sql.replace("%", "%%"))


def _pg_connect_kwargs(url: str) -> dict:
    from urllib.parse import urlparse
    host = urlparse(url).hostname or ""
    local = host in ("", "localhost", "127.0.0.1", "::1")
    kw: dict = {"row_factory": _pg_rows, "autocommit": False, "connect_timeout": 15}   # Neon cold start
    if not local and "sslmode=" not in url:
        kw["sslmode"] = "require"            # never talk to a hosted database in plain text
    if "-pooler" in host:
        kw["prepare_threshold"] = None       # Neon's pooled endpoint is PgBouncer (transaction mode)
    return kw


def describe_url(url: Optional[str] = None) -> dict:
    """Non-secret facts about DATABASE_URL, safe to print (no user, password or full host)."""
    from urllib.parse import urlparse
    url = url if url is not None else _db_url()
    if not url:
        return {"engine": "SQLite"}
    u = urlparse(url)
    host = u.hostname or ""
    return {"engine": "PostgreSQL", "provider": "Neon" if host.endswith("neon.tech") else ("local" if host in ("", "localhost", "127.0.0.1") else "other"),
            "pooled_endpoint": "-pooler" in host, "database": u.path.lstrip("/"),
            "tls": "sslmode=" in (u.query or "") or host not in ("", "localhost", "127.0.0.1")}


_pool = None
_pool_url = None
_pool_lock = threading.Lock()


def _pg_pool():
    global _pool, _pool_url
    url = _db_url()
    with _pool_lock:
        if _pool is None or _pool_url != url:
            if psycopg is None:
                raise RuntimeError("DATABASE_URL is set but psycopg is not installed (pip install -r requirements.txt)")
            from psycopg_pool import ConnectionPool  # type: ignore
            if _pool is not None:
                _pool.close()
            _pool = ConnectionPool(url, min_size=0, max_size=int(os.getenv("DB_POOL_SIZE", "10")),
                                   kwargs=_pg_connect_kwargs(url), open=True, timeout=30,
                                   # hosted Postgres (Neon) suspends idle compute and drops connections:
                                   # validate each connection on checkout and recycle idle ones early
                                   check=ConnectionPool.check_connection, max_idle=240, max_lifetime=1800,
                                   reconnect_timeout=60)
            _pool_url = url
        return _pool


class Conn:
    """One unit of work. `with connect() as con:` commits on success, rolls back on error, then releases."""

    def __init__(self, exclusive: bool = False):
        self.pg = engine() == "postgres"
        self.exclusive = exclusive
        if self.pg:
            self._pool = _pg_pool()
            self.raw = self._pool.getconn()
        else:
            DATA_DIR.mkdir(parents=True, exist_ok=True)
            UPLOADS.mkdir(parents=True, exist_ok=True)
            self.raw = sqlite3.connect(DB_PATH, check_same_thread=False, timeout=15, isolation_level=None)
            self.raw.row_factory = sqlite3.Row
            self.raw.execute("PRAGMA foreign_keys = ON")
        self._open = False

    # -- transactions
    def begin(self) -> None:
        if self.pg:
            if self.exclusive:   # serialise all budget reservations across every process
                self.raw.execute("SELECT pg_advisory_xact_lock(%s)", (LEDGER_LOCK_KEY,))
        else:
            self.raw.execute("BEGIN IMMEDIATE" if self.exclusive else "BEGIN")
        self._open = True

    def commit(self) -> None:
        if self.pg:
            self.raw.commit()
        elif self._open:
            self.raw.execute("COMMIT")
        self._open = False

    def rollback(self) -> None:
        try:
            if self.pg:
                self.raw.rollback()
            elif self._open:
                self.raw.execute("ROLLBACK")
        finally:
            self._open = False

    def close(self) -> None:
        if self.pg:
            self._pool.putconn(self.raw)
        else:
            self.raw.close()

    def __enter__(self) -> "Conn":
        self.begin()
        return self

    def __exit__(self, exc_type, *_):
        try:
            self.commit() if exc_type is None else self.rollback()
        finally:
            self.close()
        return False

    # -- statements
    def execute(self, sql: str, params: Any = ()):
        if self.pg:
            return self.raw.execute(pg_sql(sql), tuple(params) if params else None)
        return self.raw.execute(sql, params)

    def insert(self, sql: str, params: Any = ()) -> int:
        """INSERT ... and return the new row's integer id (portable lastrowid)."""
        return self.execute(sql + " RETURNING id", params).fetchone()[0]


def connect(exclusive: bool = False) -> Conn:
    return Conn(exclusive)


def init() -> None:
    from . import migrations
    with _lock:
        migrations.apply()


def save_session(row: dict) -> None:
    row = {**row, "updated": time.time()}
    cols = list(row.keys())
    with _lock, connect() as con:
        con.execute(
            f"INSERT INTO sessions ({','.join(cols)}) VALUES ({','.join('?' * len(cols))}) "
            f"ON CONFLICT(id) DO UPDATE SET {','.join(f'{c}=excluded.{c}' for c in cols if c != 'id')}",
            [json.dumps(v) if isinstance(v, (dict, list)) else v for v in row.values()],
        )


def get_session(sid: str) -> Optional[dict]:
    with connect() as con:
        r = con.execute("SELECT * FROM sessions WHERE id=?", (sid,)).fetchone()
    if not r:
        return None
    d = dict(r)
    for k in ("extraction", "report", "state", "history"):
        d[k] = json.loads(d[k]) if d.get(k) else None
    return d


def list_sessions(student: str) -> list[dict]:
    with connect() as con:
        rows = con.execute("SELECT * FROM sessions WHERE student=? ORDER BY created DESC", (student,)).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["state"] = json.loads(d["state"]) if d.get("state") else {}
        out.append(d)
    return out


def log_event(session_id: str, student: str, type_: str, payload: dict) -> None:
    with _lock, connect() as con:
        con.execute("INSERT INTO events (session_id, student, ts, type, payload) VALUES (?,?,?,?,?)",
                    (session_id, student, time.time(), type_, json.dumps(payload)))


def events(student: str) -> list[dict]:
    with connect() as con:
        rows = con.execute("SELECT * FROM events WHERE student=? ORDER BY ts", (student,)).fetchall()
    return [dict(r) for r in rows]


def reset_student(student: str) -> None:
    with _lock, connect() as con:
        con.execute("DELETE FROM sessions WHERE student=?", (student,))
        con.execute("DELETE FROM events WHERE student=?", (student,))


# ------------------------------------------------------------------ accounts

USER_PUBLIC = ("id", "email", "full_name", "language", "onboarded", "created")


DEFAULT_PREFS = {"theme": "system", "solver_mode": "steps", "detail": "standard", "hint_size": "normal",
                 "reduced_motion": False}


def user_prefs(u: dict) -> dict:
    try:
        stored = json.loads(u.get("prefs") or "{}")
    except (TypeError, ValueError):
        stored = {}
    return {**DEFAULT_PREFS, **{k: v for k, v in stored.items() if k in DEFAULT_PREFS}}


def is_admin(u: dict) -> bool:
    admins = {e.strip().lower() for e in os.getenv("ADMIN_EMAILS", "").split(",") if e.strip()}
    return u.get("email", "").lower() in admins


def public_user(u: dict) -> dict:
    """The only user fields that ever leave the server (never the password hash)."""
    out = {k: (bool(u[k]) if k == "onboarded" else u[k]) for k in USER_PUBLIC}
    out["prefs"] = user_prefs(u)
    out["is_admin"] = is_admin(u)
    return out


def create_user(email: str, full_name: str, password_hash: str, language: str = "en") -> Optional[dict]:
    """Returns the new user, or None if the email is already registered."""
    now = time.time()
    try:
        with _lock, connect() as con:
            uid = con.insert("INSERT INTO users (email, full_name, password_hash, language, onboarded, created, updated) "
                             "VALUES (?,?,?,?,0,?,?)", (email, full_name, password_hash, language, now, now))
    except IntegrityError:
        return None
    return get_user(uid)


def get_user(uid: int) -> Optional[dict]:
    with connect() as con:
        r = con.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
    return dict(r) if r else None


def get_user_by_email(email: str) -> Optional[dict]:
    with connect() as con:
        r = con.execute("SELECT * FROM users WHERE LOWER(email)=LOWER(?)", (email,)).fetchone()
    return dict(r) if r else None


def update_user(uid: int, **fields) -> Optional[dict]:
    allowed = {"full_name", "language", "onboarded", "password_hash", "prefs"}
    fields = {k: v for k, v in fields.items() if k in allowed and v is not None}
    if fields:
        fields["updated"] = time.time()
        with _lock, connect() as con:
            con.execute(f"UPDATE users SET {','.join(f'{k}=?' for k in fields)} WHERE id=?",
                        [*fields.values(), uid])
    return get_user(uid)


def create_auth_session(token_hash: str, uid: int, expires: float, remember: bool, user_agent: str) -> None:
    with _lock, connect() as con:
        con.execute("INSERT INTO auth_sessions (token_hash, user_id, created, expires, remember, user_agent) "
                    "VALUES (?,?,?,?,?,?)", (token_hash, uid, time.time(), expires, int(remember), user_agent[:200]))


def user_for_token(token_hash: str) -> Optional[dict]:
    with connect() as con:
        r = con.execute("SELECT u.* FROM auth_sessions s JOIN users u ON u.id = s.user_id "
                        "WHERE s.token_hash=? AND s.expires > ?", (token_hash, time.time())).fetchone()
    return dict(r) if r else None


def delete_auth_session(token_hash: str) -> None:
    with _lock, connect() as con:
        con.execute("DELETE FROM auth_sessions WHERE token_hash=?", (token_hash,))


def delete_user_auth_sessions(uid: int) -> None:
    with _lock, connect() as con:
        con.execute("DELETE FROM auth_sessions WHERE user_id=?", (uid,))
        con.execute("DELETE FROM auth_sessions WHERE expires <= ?", (time.time(),))


def create_password_reset(token_hash: str, uid: int, expires: float) -> None:
    with _lock, connect() as con:
        con.execute("UPDATE password_resets SET used=1 WHERE user_id=?", (uid,))   # only the newest link works
        con.execute("INSERT INTO password_resets (token_hash, user_id, created, expires, used) VALUES (?,?,?,?,0)",
                    (token_hash, uid, time.time(), expires))


def consume_password_reset(token_hash: str) -> Optional[int]:
    """Marks a valid, unused, unexpired reset token as used and returns its user id."""
    with _lock, connect() as con:
        r = con.execute("SELECT user_id FROM password_resets WHERE token_hash=? AND used=0 AND expires > ?",
                        (token_hash, time.time())).fetchone()
        if not r:
            return None
        con.execute("UPDATE password_resets SET used=1 WHERE token_hash=?", (token_hash,))
        return r[0]


# ------------------------------------------------------------------ files
# Notebook photos and Smart Notes PDFs live on disk under DATA_DIR. With Postgres they are ALSO
# stored in the `files` table, so they survive hosts that wipe the disk on every deploy/restart:
# a missing file is restored from the database the next time it is needed.

def file_name(p) -> str:
    """Portable storage name relative to DATA_DIR (e.g. 'uploads/ab12.png'), also for old absolute paths."""
    p = Path(p)
    try:
        return p.resolve().relative_to(DATA_DIR.resolve()).as_posix()
    except ValueError:
        parts = p.parts
        for anchor in ("uploads", "notes"):
            if anchor in parts:
                i = len(parts) - 1 - parts[::-1].index(anchor)
                return "/".join(parts[i:])
        return p.name


def _store_blob(name: str, data: bytes) -> None:
    with connect() as con:
        con.execute("INSERT INTO files (name, data, size, created) VALUES (?,?,?,?) "
                    "ON CONFLICT(name) DO UPDATE SET data=excluded.data, size=excluded.size, created=excluded.created",
                    (name, data, len(data), time.time()))


def put_file(path: Path, data: bytes) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    if engine() == "postgres":
        _store_blob(file_name(path), data)
    return path


def keep_file(path: Optional[Path]) -> None:
    """Persist a file something else already wrote to disk (e.g. the Red Pen image)."""
    if path and engine() == "postgres" and Path(path).exists():
        _store_blob(file_name(path), Path(path).read_bytes())


def local_file(stored) -> Optional[Path]:
    """Path of a stored file on this machine, restoring it from the database if the disk lost it."""
    if not stored:
        return None
    p = DATA_DIR / file_name(stored)
    if p.exists():
        return p
    if Path(stored).exists():
        return Path(stored)
    if engine() == "postgres":
        with connect() as con:
            r = con.execute("SELECT data FROM files WHERE name=?", (file_name(stored),)).fetchone()
        if r:
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(bytes(r[0]))
            return p
    return None


def delete_file(stored) -> None:
    if not stored:
        return
    (DATA_DIR / file_name(stored)).unlink(missing_ok=True)
    if engine() == "postgres":
        with connect() as con:
            con.execute("DELETE FROM files WHERE name=?", (file_name(stored),))


# ------------------------------------------------------------------ storage monitoring (admin page)

APP_TABLES = ["users", "auth_sessions", "password_resets", "sessions", "events", "notes_docs",
              "solver_sessions", "ai_usage", "ai_cache", "provider_limits", "files"]


def storage_report() -> dict:
    """Database size, per-table sizes and file storage. No secrets. Neon compute usage is only visible
    in the Neon console/API; this shows the storage side, which is what this app grows."""
    warn_mb = float(os.getenv("DB_STORAGE_WARN_MB", "0") or 0)
    out: dict = {"engine": engine_label(), **describe_url(), "warn_mb": warn_mb or None}
    with connect() as con:
        if engine() == "postgres":
            out["database_bytes"] = int(con.execute("SELECT pg_database_size(current_database())").fetchone()[0])
            sizes = {r[0]: int(r[1]) for r in con.execute(
                "SELECT relname, pg_total_relation_size(relid) FROM pg_catalog.pg_statio_user_tables").fetchall()}
            f = con.execute("SELECT COUNT(*), COALESCE(SUM(size), 0) FROM files").fetchone()
            out["files"] = {"count": int(f[0]), "bytes": int(f[1]), "where": "database (files table)"}
        else:
            out["database_bytes"] = DB_PATH.stat().st_size if DB_PATH.exists() else 0
            sizes = {}
            blobs = [p for d in ("uploads", "notes") for p in (DATA_DIR / d).glob("*") if p.is_file()]
            out["files"] = {"count": len(blobs), "bytes": sum(p.stat().st_size for p in blobs), "where": "local disk"}
        out["tables"] = [{"table": t, "rows": int(con.execute(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0]),
                          "bytes": sizes.get(t)} for t in APP_TABLES]
    out["files_share"] = round(out["files"]["bytes"] / out["database_bytes"] * 100, 1) \
        if engine() == "postgres" and out["database_bytes"] else None
    out["warning"] = bool(warn_mb and out["database_bytes"] > warn_mb * 1024 * 1024)
    return out
