"""Token budget: weekly 3% cap, daily limit, reservations, reconciliation, concurrency, retries, cache, admin."""
import os
import tempfile
import threading
import time
from types import SimpleNamespace

os.environ.setdefault("TRACEBACK_DATA_DIR", tempfile.mkdtemp(prefix="tb-test-"))
os.environ.pop("GEMINI_API_KEY", None)
os.environ.pop("GOOGLE_API_KEY", None)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import ai, db, main, token_budget as tb  # noqa: E402

H = {"X-Requested-With": "TraceBack"}


@pytest.fixture(autouse=True)
def clean(monkeypatch):
    with db.connect() as con:
        con.execute("DELETE FROM ai_usage")
        con.execute("DELETE FROM ai_cache")
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("WEEKLY_TOKEN_BUDGET", "1000000")      # cap = 30,000
    monkeypatch.delenv("DAILY_TOKEN_LIMIT", raising=False)
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    yield


class FakeModels:
    def __init__(self, script):
        self.script = list(script)      # each item: an Exception, or (text, usage-or-None)
        self.calls = []

    def generate_content(self, model, contents, config):
        self.calls.append((model, config.max_output_tokens))
        item = self.script.pop(0) if self.script else ("ok", (100, 20, 120))
        if isinstance(item, Exception):
            raise item
        text, usage = item
        meta = None if usage is None else SimpleNamespace(
            prompt_token_count=usage[0], candidates_token_count=usage[1], thoughts_token_count=0, total_token_count=usage[2])
        return SimpleNamespace(text=text, parsed=None, usage_metadata=meta)


def fake_client(monkeypatch, script):
    models = FakeModels(script)
    monkeypatch.setattr(ai, "client", lambda: SimpleNamespace(models=models))
    return models


def rows():
    with db.connect() as con:
        return [dict(r) for r in con.execute("SELECT * FROM ai_usage ORDER BY id")]


class HttpErr(Exception):
    def __init__(self, msg, code):
        super().__init__(msg)
        self.code = code


def test_cap_is_three_percent_of_budget():
    c = tb.config()
    assert c.weekly_budget == 1_000_000 and c.weekly_cap == 30_000


def test_unconfigured_budget_blocks_ai(monkeypatch):
    monkeypatch.delenv("WEEKLY_TOKEN_BUDGET")
    models = fake_client(monkeypatch, [])
    assert not ai.available()
    with pytest.raises(ai.BudgetError):
        ai.generate_text("hi", "sys", feature="t")
    assert models.calls == [] and rows() == []


def test_below_cap_records_actual_usage_and_releases_reservation(monkeypatch):
    models = fake_client(monkeypatch, [("hello", (150, 40, 190))])
    assert ai.generate_text("hi", "sys", feature="tiko_ask", max_output=500, cache=False) == "hello"
    assert models.calls[0][1] == 500                      # max_output_tokens is always sent
    [r] = rows()
    assert r["status"] == "done" and r["estimated"] == 0
    assert (r["input_tokens"], r["output_tokens"], r["total_tokens"]) == (150, 40, 190)
    assert r["reserved_tokens"] >= 500                    # upper bound was reserved first
    assert tb.report()["weekly_used"] == 190              # unused reservation released


def test_exact_cap_then_over_cap():
    cap = tb.config().weekly_cap
    tb.reserve("x", "m", None, cap)                       # exactly the cap: allowed
    with pytest.raises(tb.BudgetExceeded) as e:
        tb.reserve("x", "m", None, 1)                     # one more token: refused
    assert e.value.scope == "weekly"


def test_request_above_cap_never_reaches_provider(monkeypatch):
    models = fake_client(monkeypatch, [])
    with pytest.raises(ai.BudgetError):
        ai.generate_text("hi", "sys", feature="t", max_output=40_000, cache=False)
    assert models.calls == []


def test_concurrent_reservations_never_exceed_cap():
    cap = tb.config().weekly_cap
    each = cap // 10 + 1                                  # only 9 can fit
    ok, refused = [], []

    def go():
        try:
            ok.append(tb.reserve("x", "m", None, each))
        except tb.BudgetExceeded:
            refused.append(1)
    ts = [threading.Thread(target=go) for _ in range(25)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert len(ok) == 9 and len(refused) == 16
    assert tb.report()["weekly_used"] == 9 * each <= cap


def test_daily_limit(monkeypatch):
    monkeypatch.setenv("DAILY_TOKEN_LIMIT", "5000")
    tb.reserve("x", "m", None, 5000)
    with pytest.raises(tb.BudgetExceeded) as e:
        tb.reserve("x", "m", None, 1)
    assert e.value.scope == "daily"


def test_weekly_reset():
    now = time.time()
    last_week = tb.week_start(now) - 3600
    tb.reserve("x", "m", None, tb.config().weekly_cap, now=last_week)   # full cap used last week
    tb.reserve("x", "m", None, 1000, now=now)                            # this week starts fresh
    assert tb.report(now)["weekly_used"] == 1000


def test_retry_after_503_is_budgeted_per_attempt(monkeypatch):
    models = fake_client(monkeypatch, [HttpErr("503 UNAVAILABLE high demand", 503), ("second", (80, 10, 90))])
    assert ai.generate_text("hi", "sys", feature="t", cache=False) == "second"
    r1, r2 = rows()
    assert r1["status"] == "failed" and r1["total_tokens"] == 0          # provider error: not billed
    assert r2["status"] == "done" and r2["total_tokens"] == 90
    assert len(models.calls) == 2


def test_timeout_is_charged_as_estimate(monkeypatch):
    fake_client(monkeypatch, [TimeoutError("timed out")] * 3)
    with pytest.raises(ai.AIError):
        ai.generate_text("hi", "sys", feature="t", max_output=300, cache=False)
    rs = rows()
    assert len(rs) == 3 and all(r["status"] == "failed" and r["estimated"] == 1 and r["total_tokens"] >= 300 for r in rs)


def test_missing_usage_metadata_is_labelled_estimate(monkeypatch):
    fake_client(monkeypatch, [("x", None)])
    ai.generate_text("hi", "sys", feature="t", max_output=300, cache=False)
    [r] = rows()
    assert r["estimated"] == 1 and r["total_tokens"] == r["reserved_tokens"]
    rep = tb.report()
    assert rep["estimated_tokens"] == r["total_tokens"] and rep["actual_tokens"] == 0


def test_identical_request_uses_cache(monkeypatch):
    models = fake_client(monkeypatch, [("first", (10, 5, 15))])
    assert ai.generate_text("same", "sys", feature="t") == "first"
    assert ai.generate_text("same", "sys", feature="t") == "first"
    assert len(models.calls) == 1
    assert [r["status"] for r in rows()] == ["done", "cached"]


def test_concurrent_identical_requests_pay_once(monkeypatch):
    gate = threading.Event()

    class Slow(FakeModels):
        def generate_content(self, model, contents, config):
            gate.wait(2)
            return super().generate_content(model, contents, config)
    models = Slow([("shared", (10, 5, 15))])
    monkeypatch.setattr(ai, "client", lambda: SimpleNamespace(models=models))
    out = []
    ts = [threading.Thread(target=lambda: out.append(ai.generate_text("dup", "sys", feature="t"))) for _ in range(4)]
    [t.start() for t in ts]
    time.sleep(0.2)
    gate.set()
    [t.join() for t in ts]
    assert out == ["shared"] * 4 and len(models.calls) == 1


def test_admin_report_is_admin_only(monkeypatch):
    monkeypatch.setenv("ADMIN_EMAILS", "boss@example.com")
    student = TestClient(main.app, headers=H)
    student.post("/api/auth/register", json={"full_name": "Sam Student", "email": "student-tok@example.com",
                                             "password": "maths123", "confirm_password": "maths123"})
    assert student.get("/api/admin/usage").status_code == 403
    assert student.get("/api/auth/me").json()["user"]["is_admin"] is False
    h = student.get("/api/health").json()
    assert "weekly_used" not in h and h["ai_state"] in ("ok", "paused", "off")
    boss = TestClient(main.app, headers=H)
    boss.post("/api/auth/register", json={"full_name": "Boss Admin", "email": "boss@example.com",
                                          "password": "maths123", "confirm_password": "maths123"})
    r = boss.get("/api/admin/usage")
    assert r.status_code == 200 and r.json()["weekly_cap"] == 30_000


def test_prefs_round_trip():
    c = TestClient(main.app, headers=H)
    c.post("/api/auth/register", json={"full_name": "Pia Prefs", "email": "prefs@example.com",
                                       "password": "maths123", "confirm_password": "maths123"})
    assert c.get("/api/auth/me").json()["user"]["prefs"]["theme"] == "system"
    u = c.patch("/api/me", json={"prefs": {"theme": "dark", "solver_mode": "guide"}}).json()["user"]
    assert u["prefs"]["theme"] == "dark" and u["prefs"]["solver_mode"] == "guide" and u["prefs"]["detail"] == "standard"
    assert c.patch("/api/me", json={"prefs": {"theme": "neon"}}).status_code == 422
