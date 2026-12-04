"""Test-session setup.

By default every test module runs on a throwaway SQLite file (TRACEBACK_DATA_DIR in a temp dir).
To run the same suite on PostgreSQL, point DATABASE_URL at a database whose NAME CONTAINS "test":
the schema is dropped and recreated at session start. Any other database name is refused, so the
suite can never wipe a real database.
"""
import os
from urllib.parse import urlparse


def pytest_sessionstart(session):
    url = os.getenv("DATABASE_URL", "").strip()
    if not url.startswith(("postgres://", "postgresql://")):
        return
    name = urlparse(url).path.lstrip("/")
    if "test" not in name.lower():
        raise SystemExit(f"Refusing to run tests on database '{name}': its name must contain 'test'.")
    import psycopg
    with psycopg.connect(url, autocommit=True) as con:
        con.execute("DROP SCHEMA public CASCADE")
        con.execute("CREATE SCHEMA public")
