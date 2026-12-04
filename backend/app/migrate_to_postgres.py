"""
migrate_to_postgres.py — copy Velocity's SQLite database (and uploaded files) into PostgreSQL, safely.

    cd backend
    python -m app.migrate_to_postgres --env-file neon.env --dry-run    # copy + verify, then roll back
    python -m app.migrate_to_postgres --env-file neon.env              # copy + verify + commit
    python -m app.migrate_to_postgres --env-file neon.env --verify-only   # later: is everything still there?
  (neon.env holds one line, DATABASE_URL=postgresql://..., and is git-ignored by the *.env rule.)

Safety rules:
  1. A verified backup copy of the SQLite file is made first (data/backups/), using SQLite's backup API.
  2. The SQLite source is opened READ-ONLY and is never modified or deleted.
  3. The target must be empty (no student data); otherwise the tool stops without writing anything.
  4. All rows and files are copied inside ONE Postgres transaction, then verified inside that same
     transaction: row counts + a per-table checksum of every value (normalised to the target column
     type) + a SHA-256 of every file. It COMMITs only if everything matches; any difference = ROLLBACK.
  5. The database URL (which contains the password) is never printed or logged.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sqlite3
import sys
import time
from pathlib import Path
from urllib.parse import urlparse

# copy order respects foreign keys (users before auth_sessions / password_resets)
ORDER = ["users", "auth_sessions", "password_resets", "sessions", "events", "notes_docs",
         "solver_sessions", "ai_usage", "ai_cache", "provider_limits", "files"]
SKIP = {"sqlite_sequence", "schema_migrations",
        "files"}   # SQLite keeps files on DISK (its files table is unused); files are copied and verified from disk
IDENTITY_TABLES = ["users", "events", "ai_usage"]       # INTEGER PRIMARY KEY AUTOINCREMENT in SQLite
FILE_DIRS = ["uploads", "notes"]
PK = {"users": ["id"], "auth_sessions": ["token_hash"], "password_resets": ["token_hash"], "sessions": ["id"],
      "events": ["id"], "notes_docs": ["id"], "solver_sessions": ["id"], "ai_usage": ["id"], "ai_cache": ["key"],
      "provider_limits": ["model", "quota_id"], "files": ["name"]}


def _safe_target(url: str) -> str:
    u = urlparse(url)
    return f"PostgreSQL database '{u.path.lstrip('/') or '?'}'"


def _norm(value, pg_type: str):
    """Normalise a value to what it means in the TARGET column type, for checksums."""
    if value is None:
        return None
    if pg_type in ("bigint", "integer", "smallint"):
        return int(value)
    if pg_type in ("double precision", "real", "numeric"):
        return repr(float(value))
    if pg_type == "bytea":
        return hashlib.sha256(bytes(value)).hexdigest()
    return str(value)


def _checksum(rows: list[tuple]) -> str:
    h = hashlib.sha256()
    for r in sorted(json.dumps(list(r), sort_keys=True, default=str) for r in rows):
        h.update(r.encode())
        h.update(b"\n")
    return h.hexdigest()


def backup_sqlite(src: Path, dest_dir: Path) -> Path:
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / f"traceback-{time.strftime('%Y%m%d-%H%M%S')}-{time.time_ns() % 10**6:06d}.db"
    with sqlite3.connect(f"file:{src}?mode=ro", uri=True) as s, sqlite3.connect(dest) as d:
        s.backup(d)
    with sqlite3.connect(dest) as d:
        if d.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise SystemExit("Backup failed its integrity check; nothing was migrated.")
    return dest


def main(argv=None) -> int:
    from . import db, migrations

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--sqlite", type=Path, default=db.DB_PATH, help="source SQLite file")
    ap.add_argument("--data-dir", type=Path, default=db.DATA_DIR, help="folder holding uploads/ and notes/")
    ap.add_argument("--dry-run", action="store_true", help="copy + verify, then ROLLBACK")
    ap.add_argument("--env-file", type=Path, default=None,
                    help="read DATABASE_URL from this file (e.g. neon.env, git-ignored) instead of the shell")
    ap.add_argument("--verify-only", action="store_true",
                    help="no writes: check every SQLite row and file still exists unchanged in Postgres")
    args = ap.parse_args(argv)

    if args.env_file:
        from dotenv import dotenv_values
        if not args.env_file.exists():
            print(f"{args.env_file} not found.")
            return 2
        val = (dotenv_values(args.env_file).get("DATABASE_URL") or "").strip()
        os.environ["DATABASE_URL"] = val          # this process only; never printed
    url = os.getenv("DATABASE_URL", "").strip()
    if not url.startswith(("postgres://", "postgresql://")):
        print("Set DATABASE_URL to the target PostgreSQL URL (it is never printed).")
        return 2
    if not args.sqlite.exists():
        print(f"Source SQLite file not found: {args.sqlite}")
        return 2
    target = _safe_target(url)
    print(f"Target: {db.describe_url(url)}")
    if args.verify_only:
        return verify_only(args, db)
    report: dict = {"source": str(args.sqlite), "target": target, "started": time.time(), "tables": {}, "files": {}}

    # 1. verified backup
    backup = backup_sqlite(args.sqlite, args.data_dir / "backups")
    report["backup"] = str(backup)
    print(f"✓ Backup written and integrity-checked: {backup}")

    # 2. read-only source
    src = sqlite3.connect(f"file:{args.sqlite}?mode=ro", uri=True)
    src_tables = [r[0] for r in src.execute("SELECT name FROM sqlite_master WHERE type='table'")]
    src_tables = [t for t in src_tables if t not in SKIP and not t.startswith("sqlite_")]
    unknown = [t for t in src_tables if t not in ORDER]
    if unknown:
        print(f"Source has tables this tool doesn't know: {unknown}. Stopping (nothing written).")
        return 2

    # 3. target schema (idempotent) + must be empty
    migrations.apply()
    print(f"✓ Target schema is up to date on {target}")
    con = db.connect()
    con.begin()
    try:
        cols_of = {}
        for t in ORDER:
            rows = con.execute("SELECT column_name, data_type FROM information_schema.columns "
                               "WHERE table_schema = current_schema() AND table_name = ? ORDER BY ordinal_position",
                               (t,)).fetchall()
            cols_of[t] = {r[0]: r[1] for r in rows}
        existing = {t: con.execute(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0] for t in ORDER}
        if any(existing.values()):
            con.rollback()
            print(f"Target is not empty ({ {k: v for k, v in existing.items() if v} }). Stopping; nothing was written.")
            return 3

        # 4a. rows
        cur = con.raw.cursor()
        for t in [t for t in ORDER if t in src_tables]:
            s_cols = [r[1] for r in src.execute(f'PRAGMA table_info("{t}")')]
            missing = [c for c in s_cols if c not in cols_of[t]]
            if missing:
                raise RuntimeError(f"{t}: target lacks columns {missing}")
            data = src.execute(f'SELECT {", ".join(chr(34) + c + chr(34) for c in s_cols)} FROM "{t}"').fetchall()
            if data:
                sql = db.pg_sql(f'INSERT INTO "{t}" ({", ".join(chr(34) + c + chr(34) for c in s_cols)}) '
                                f'VALUES ({", ".join("?" * len(s_cols))})')
                types = [cols_of[t][c] for c in s_cols]
                cur.executemany(sql, [tuple((str(v) if (ty == "text" and v is not None and not isinstance(v, str)) else v)
                                            for v, ty in zip(row, types)) for row in data])
            report["tables"][t] = {"columns": s_cols, "source_rows": len(data)}

        # 4b. files -> files table
        file_hashes = {}
        for d in FILE_DIRS:
            folder = args.data_dir / d
            if not folder.is_dir():
                continue
            for f in sorted(p for p in folder.rglob("*") if p.is_file()):
                name = f.relative_to(args.data_dir).as_posix()
                blob = f.read_bytes()
                cur.execute(db.pg_sql("INSERT INTO files (name, data, size, created) VALUES (?,?,?,?) "
                                      "ON CONFLICT(name) DO NOTHING"), (name, blob, len(blob), f.stat().st_mtime))
                file_hashes[name] = hashlib.sha256(blob).hexdigest()

        # 4c. identity sequences continue after the copied ids
        for t in IDENTITY_TABLES:
            con.execute(f"SELECT setval(pg_get_serial_sequence('{t}', 'id'), COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM \"{t}\"")

        # 5. verify inside the same transaction
        ok = True
        for t, info in report["tables"].items():
            s_cols = info["columns"]
            types = [cols_of[t][c] for c in s_cols]
            qcols = ", ".join(chr(34) + c + chr(34) for c in s_cols)
            s_rows = [tuple(_norm(v, ty) for v, ty in zip(r, types)) for r in src.execute(f'SELECT {qcols} FROM "{t}"')]
            t_rows = [tuple(_norm(r[c], ty) for c, ty in zip(s_cols, types))
                      for r in con.execute(f'SELECT {qcols} FROM "{t}"').fetchall()]
            s_sum, t_sum = _checksum(s_rows), _checksum(t_rows)
            match = len(s_rows) == len(t_rows) and s_sum == t_sum
            ok &= match
            info.update(target_rows=len(t_rows), checksum=s_sum, match=match)
            print(f"  {'✓' if match else '✗'} {t:<16} {len(s_rows):>6} → {len(t_rows):>6} rows   checksum {'match' if match else 'MISMATCH'}")
        for name, h in file_hashes.items():
            r = con.execute("SELECT data FROM files WHERE name=?", (name,)).fetchone()
            match = bool(r) and hashlib.sha256(bytes(r[0])).hexdigest() == h
            ok &= match
            report["files"][name] = {"sha256": h, "match": match}
            print(f"  {'✓' if match else '✗'} file {name}  sha256 {'match' if match else 'MISMATCH'}")

        if not ok:
            con.rollback()
            print("✗ Verification failed: ROLLED BACK. The target is unchanged and SQLite was never modified.")
            report["result"] = "rolled_back_verification_failed"
            return 1
        if args.dry_run:
            con.rollback()
            print("✓ Dry run: everything copied and verified, then rolled back on purpose.")
            report["result"] = "dry_run_verified"
            return 0
        con.commit()
        report["result"] = "committed"
        print(f"✓ Migration committed and verified. The SQLite file was not modified: {args.sqlite}")
        return 0
    except Exception as exc:  # noqa: BLE001
        con.rollback()
        report["result"] = f"rolled_back_error: {exc}"
        print(f"✗ Error, ROLLED BACK (nothing written; SQLite untouched): {exc}")
        return 1
    finally:
        con.close()
        src.close()
        report["finished"] = time.time()
        out = args.data_dir / "backups" / f"migration-report-{time.strftime('%Y%m%d-%H%M%S')}-{time.time_ns() % 10**6:06d}.json"
        out.write_text(json.dumps(report, indent=2, default=str))
        print(f"Report: {out}")


def verify_only(args, db) -> int:
    """Read-only: every migrated row/file must still be in Postgres. Rows that the live app has changed
    since (a profile edit, a logout, new ledger rows) are reported separately, not as data loss."""
    src = sqlite3.connect(f"file:{args.sqlite}?mode=ro", uri=True)
    src_tables = {r[0] for r in src.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    missing_total = 0
    with db.connect() as con:
        for t in [t for t in ORDER if t in src_tables and t not in SKIP]:
            cols = [r[1] for r in src.execute(f'PRAGMA table_info("{t}")')]
            types = {r[0]: r[1] for r in con.execute(
                "SELECT column_name, data_type FROM information_schema.columns "
                "WHERE table_schema = current_schema() AND table_name = ?", (t,)).fetchall()}
            q = ", ".join(chr(34) + c + chr(34) for c in cols)
            pk = PK[t]
            key = lambda r: tuple(_norm(r[cols.index(k)], types[k]) for k in pk)  # noqa: E731
            norm = lambda r: tuple(_norm(v, types[c]) for v, c in zip(r, cols))  # noqa: E731
            s_rows = {key(r): norm(r) for r in src.execute(f'SELECT {q} FROM "{t}"')}
            t_rows = {}
            for r in con.execute(f'SELECT {q} FROM "{t}"').fetchall():
                vals = [r[c] for c in cols]
                t_rows[key(vals)] = norm(vals)
            missing = [k for k in s_rows if k not in t_rows]
            changed = [k for k in s_rows if k in t_rows and t_rows[k] != s_rows[k]]
            new = len(set(t_rows) - set(s_rows))
            missing_total += len(missing)
            print(f"  {'✓' if not missing else '✗'} {t:<16} source {len(s_rows):>5} | present {len(s_rows) - len(missing):>5}"
                  f" | changed since {len(changed):>3} | new since {new:>4}")
        for d in FILE_DIRS:
            folder = args.data_dir / d
            for f in sorted(p for p in folder.rglob("*") if p.is_file()) if folder.is_dir() else []:
                name = f.relative_to(args.data_dir).as_posix()
                r = con.execute("SELECT data FROM files WHERE name=?", (name,)).fetchone()
                ok = bool(r) and hashlib.sha256(bytes(r[0])).hexdigest() == hashlib.sha256(f.read_bytes()).hexdigest()
                missing_total += 0 if ok else 1
                print(f"  {'✓' if ok else '✗'} file {name} sha256 {'match' if ok else 'MISSING/MISMATCH'}")
    src.close()
    print("✓ All migrated data is present in Postgres." if not missing_total else f"✗ {missing_total} item(s) missing.")
    return 0 if not missing_total else 1


if __name__ == "__main__":
    sys.exit(main())
