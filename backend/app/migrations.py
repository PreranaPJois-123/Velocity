"""
migrations.py — tiny versioned schema migrations, for SQLite and PostgreSQL.
The SQL below is written once (SQLite flavour) and translated for Postgres by `for_postgres`.

Each migration runs exactly once, in order, inside a transaction, and is
recorded in `schema_migrations`. To change the schema, APPEND a new entry —
never edit one that has already shipped.
"""
from __future__ import annotations

import re
import time

MIGRATIONS: list[tuple[int, str, str]] = [
    (1, "learning sessions and events", """
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  student TEXT NOT NULL,
  created REAL NOT NULL,
  updated REAL NOT NULL,
  question TEXT,
  problem_type TEXT,
  status TEXT,
  misconception_id TEXT,
  first_error_index INTEGER,
  demo INTEGER DEFAULT 0,
  language TEXT DEFAULT 'en',
  image_path TEXT,
  annotated_path TEXT,
  extraction TEXT,
  report TEXT,
  state TEXT,
  history TEXT DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT,
  student TEXT,
  ts REAL,
  type TEXT,
  payload TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_student ON sessions(student);
CREATE INDEX IF NOT EXISTS idx_events_student ON events(student);
"""),
    (2, "student accounts, login sessions, password resets", """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  onboarded INTEGER NOT NULL DEFAULT 0,
  created REAL NOT NULL,
  updated REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created REAL NOT NULL,
  expires REAL NOT NULL,
  remember INTEGER NOT NULL DEFAULT 0,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created REAL NOT NULL,
  expires REAL NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);
"""),
    (3, "CBSE chapter practice attempts", """
ALTER TABLE sessions ADD COLUMN practice_id TEXT;
ALTER TABLE sessions ADD COLUMN chapter TEXT;
ALTER TABLE sessions ADD COLUMN topic TEXT;
ALTER TABLE sessions ADD COLUMN difficulty TEXT;
CREATE INDEX IF NOT EXISTS idx_sessions_chapter ON sessions(student, chapter);
"""),
    (4, "Smart Notes: uploaded study PDFs and their AI notes", """
CREATE TABLE IF NOT EXISTS notes_docs (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  filename TEXT NOT NULL,
  size INTEGER NOT NULL,
  pages INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  stage TEXT,
  error TEXT,
  text_source TEXT,
  text TEXT,
  chars INTEGER NOT NULL DEFAULT 0,
  truncated INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  history TEXT,
  created REAL NOT NULL,
  updated REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_docs_owner ON notes_docs(owner, created);
"""),
    (5, "Velocity: AI token ledger, AI response cache, student preferences, AI Solver", """
CREATE TABLE IF NOT EXISTS ai_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created REAL NOT NULL,
  owner TEXT,
  feature TEXT NOT NULL,
  model TEXT,
  status TEXT NOT NULL,
  reserved_tokens INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated INTEGER NOT NULL DEFAULT 1,
  error TEXT,
  updated REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON ai_usage(created);
CREATE TABLE IF NOT EXISTS ai_cache (
  key TEXT PRIMARY KEY,
  feature TEXT NOT NULL,
  response TEXT NOT NULL,
  created REAL NOT NULL
);
ALTER TABLE users ADD COLUMN prefs TEXT;
CREATE TABLE IF NOT EXISTS solver_sessions (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  source TEXT NOT NULL,
  question TEXT NOT NULL,
  solution TEXT,
  verification TEXT,
  guide TEXT,
  created REAL NOT NULL,
  updated REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_solver_owner ON solver_sessions(owner, created);
"""),
    (6, "Durable file store (notebook photos, Smart Notes PDFs) for hosts with ephemeral disks", """
CREATE TABLE IF NOT EXISTS files (
  name TEXT PRIMARY KEY,
  data BLOB NOT NULL,
  size INTEGER NOT NULL,
  created REAL NOT NULL
);
"""),
    (7, "Provider (Google) quota limits observed from 429 responses, and per-model cooldowns", """
CREATE TABLE IF NOT EXISTS provider_limits (
  model TEXT NOT NULL,
  quota_id TEXT NOT NULL,
  quota_metric TEXT,
  quota_value TEXT,
  retry_until REAL,
  observed REAL NOT NULL,
  hits INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (model, quota_id)
);
"""),
]

# extra Postgres-only DDL, run right after the translated migration of the same version
PG_EXTRA = {
    # SQLite enforced case-insensitive unique emails with COLLATE NOCASE
    2: "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email));",
}


def for_postgres(sql: str) -> str:
    sql = sql.replace("INTEGER PRIMARY KEY AUTOINCREMENT", "BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY")
    sql = re.sub(r"\bINTEGER\b", "BIGINT", sql)
    sql = re.sub(r"\bREAL\b", "DOUBLE PRECISION", sql)     # Postgres REAL is 4-byte: would truncate timestamps
    sql = re.sub(r"\bBLOB\b", "BYTEA", sql)
    sql = sql.replace(" COLLATE NOCASE", "")
    return sql


def apply() -> list[int]:
    """Apply pending migrations on the configured engine. Returns the versions applied in this call."""
    from . import db
    pg = db.engine() == "postgres"
    with db.connect(exclusive=True) as con:       # one migrator at a time
        con.execute("CREATE TABLE IF NOT EXISTS schema_migrations (version BIGINT PRIMARY KEY, "
                    "name TEXT NOT NULL, applied DOUBLE PRECISION NOT NULL)")
        done = {r[0] for r in con.execute("SELECT version FROM schema_migrations").fetchall()}
        applied = []
        for version, name, sql in MIGRATIONS:
            if version in done:
                continue
            statements = for_postgres(sql) if pg else sql
            if pg and version in PG_EXTRA:
                statements += "\n" + PG_EXTRA[version]
            for stmt in (x.strip() for x in statements.split(";")):
                if stmt:
                    con.execute(stmt)
            con.execute("INSERT INTO schema_migrations (version, name, applied) VALUES (?,?,?)",
                        (version, name, time.time()))
            applied.append(version)
    return applied
