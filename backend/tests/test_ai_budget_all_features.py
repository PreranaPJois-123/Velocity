"""Every AI feature and every model shares ONE application-level budget; key safety; Google's own limits."""
import ast
import logging
import multiprocessing as mp
import os
import tempfile
import time
from pathlib import Path

os.environ.setdefault("TRACEBACK_DATA_DIR", tempfile.mkdtemp(prefix="tb-test-"))
os.environ.pop("GEMINI_API_KEY", None)
os.environ.pop("GOOGLE_API_KEY", None)

import pytest  # noqa: E402

from app import ai, db, token_budget as tb  # noqa: E402
from tests.test_token_budget import HttpErr, fake_client, rows  # noqa: E402

APP = Path(__file__).resolve().parent.parent / "app"
FEATURES = {"handwriting", "tutor_wording", "tiko_ask", "notes_ocr", "notes_generate", "notes_ask",
            "solver_read", "solver_solve", "solver_guide"}
FAKE_KEY = "FAKE-TEST-KEY-not-a-real-key-0123456789"


@pytest.fixture(autouse=True)
def clean(monkeypatch):
    db.init()
    with db.connect() as con:
        for t in ("ai_usage", "ai_cache", "provider_limits"):
            con.execute(f"DELETE FROM {t}")
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_KEY)
    monkeypatch.setenv("WEEKLY_TOKEN_BUDGET", "1000000")          # app cap = 30,000 tokens / week
    monkeypatch.delenv("DAILY_TOKEN_LIMIT", raising=False)
    monkeypatch.delenv("GEMINI_REVOKED_KEY_SHA256", raising=False)
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    yield


def _ai_calls():
    """(module, call) for every ai.generate_json / ai.generate_text call in the app."""
    for f in sorted(APP.glob("*.py")):
        if f.name == "ai.py":
            continue
        for node in ast.walk(ast.parse(f.read_text())):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) \
                    and node.func.attr in ("generate_json", "generate_text") \
                    and isinstance(node.func.value, ast.Name) and node.func.value.id == "ai":
                yield f.name, node


# ------------------------------------------------------------------ static: one gateway, labelled, bounded

def test_every_ai_feature_goes_through_the_budgeted_gateway():
    seen = set()
    for mod, call in _ai_calls():
        kw = {k.arg: k.value for k in call.keywords}
        assert "feature" in kw and isinstance(kw["feature"], ast.Constant), f"{mod}:{call.lineno} has no feature label"
        assert "max_output" in kw, f"{mod}:{call.lineno} has no output-token limit"
        seen.add(kw["feature"].value)
    assert seen == FEATURES


def test_nothing_else_talks_to_gemini_directly():
    for f in APP.glob("*.py"):
        if f.name == "ai.py":
            continue
        src = f.read_text()
        assert "generate_content" not in src and "genai.Client" not in src and "from google import genai" not in src, f.name


# ------------------------------------------------------------------ one shared weekly cap / daily limit

def test_all_features_share_one_weekly_cap(monkeypatch):
    models = fake_client(monkeypatch, [("ok", (2000, 1000, 3000))] * 9)
    for f in sorted(FEATURES):                                   # 9 features x 3,000 actual tokens = 27,000
        ai.generate_text(f"q for {f}", "sys", feature=f, max_output=500, cache=False)
    assert tb.report()["weekly_used"] == 27_000
    assert {g["feature"] for g in tb.report()["by_feature"]} == FEATURES
    # 3,000 left of 30,000: a request that must reserve more is refused, whichever feature asks
    for f in ("solver_solve", "notes_generate", "handwriting"):
        with pytest.raises(ai.BudgetError) as e:
            ai.generate_text("big", "sys", feature=f, max_output=5000, cache=False)
        assert e.value.scope == "weekly"
    assert len(models.calls) == 9                                # the refused ones never reached Google


def test_daily_limit_is_shared_by_all_features_and_models(monkeypatch):
    monkeypatch.setenv("DAILY_TOKEN_LIMIT", "5000")
    fake_client(monkeypatch, [("ok", (1500, 500, 2000))] * 5)
    ai.generate_text("a", "s", feature="solver_solve", max_output=200, cache=False)
    ai.generate_text("b", "s", feature="notes_ask", max_output=200, cache=False)
    with pytest.raises(ai.BudgetError) as e:                     # 4,000 used; needs > 1,000 more
        ai.generate_text("c", "s", feature="tiko_ask", max_output=1500, cache=False)
    assert e.value.scope == "daily"


def test_fallback_models_draw_from_the_same_cap(monkeypatch):
    # 1st model overloaded (503: Google didn't bill it), 2nd model answers: both attempts are in ONE ledger
    models = fake_client(monkeypatch, [HttpErr("503 UNAVAILABLE", 503), ("ok", (100, 50, 150))])
    ai.generate_text("hello", "sys", feature="solver_guide", max_output=300, cache=False)
    r = rows()
    assert [x["model"] for x in r] == ai._models()[:2] and [x["status"] for x in r] == ["failed", "done"]
    assert tb.report()["weekly_used"] == 150
    assert [m for m, _ in models.calls] == ai._models()[:2]


def test_fallback_stops_when_the_shared_cap_runs_out(monkeypatch):
    # pre-spend so only ONE reservation fits; the first model times out (charged as an estimate),
    # so the fallback model's reservation no longer fits and it is never called
    need = tb.estimate_input(["sys", "hello"]) + 300
    rid = tb.reserve("other", "seed", None, 30_000 - need - 10)
    tb.settle(rid, 30_000 - need - 10, 0, 30_000 - need - 10)
    models = fake_client(monkeypatch, [TimeoutError("timed out")])
    with pytest.raises(ai.BudgetError):
        ai.generate_text("hello", "sys", feature="notes_ask", max_output=300, cache=False)
    assert [m for m, _ in models.calls] == [ai._models()[0]]
    assert tb.report()["weekly_used"] <= 30_000


# ------------------------------------------------------------------ concurrency across PROCESSES

def _worker(n, size, q):
    """Runs in a separate process: its own interpreter, its own in-process lock."""
    from app import token_budget as t
    ok = 0
    while time.time() < float(os.environ["TB_START"]):
        time.sleep(0.001)
    for _ in range(n):
        try:
            t.reserve("concurrency", "m", None, size)
            ok += 1
        except t.BudgetExceeded:
            pass
    q.put(ok)


def test_concurrent_processes_never_exceed_the_cap(monkeypatch):
    monkeypatch.setenv("TB_START", str(time.time() + 2.0))
    monkeypatch.setenv("TRACEBACK_DATA_DIR", str(db.DATA_DIR))   # children must open the SAME database
    ctx = mp.get_context("spawn")
    q = ctx.Queue()
    procs = [ctx.Process(target=_worker, args=(10, 1000, q)) for _ in range(6)]   # 60 attempts x 1,000
    for p in procs:
        p.start()
    for p in procs:
        p.join(60)
    granted = sum(q.get(timeout=5) for _ in procs)
    assert granted == 30                                          # exactly the cap: 30 x 1,000 = 30,000
    assert tb.report()["weekly_used"] == 30_000


# ------------------------------------------------------------------ Google's own limits (observed)

QUOTA_429 = ("429 RESOURCE_EXHAUSTED. {'error': {'code': 429, 'message': 'Quota exceeded ... Please retry in 1h0m0s.', "
             "'details': [{'@type': 'type.googleapis.com/google.rpc.QuotaFailure', 'violations': [{'quotaMetric': "
             "'generativelanguage.googleapis.com/generate_content_free_tier_requests', 'quotaId': "
             "'GenerateRequestsPerDayPerProjectPerModel-FreeTier', 'quotaValue': '20'}]}, "
             "{'@type': 'type.googleapis.com/google.rpc.RetryInfo', 'retryDelay': '3600s'}]}}")


def test_google_429_is_recorded_and_the_model_is_skipped(monkeypatch):
    first, second = ai._models()[:2]
    models = fake_client(monkeypatch, [HttpErr(QUOTA_429, 429), ("ok", (10, 5, 15)), ("ok", (10, 5, 15))])
    ai.generate_text("a", "s", feature="solver_solve", max_output=100, cache=False)
    lim = tb.provider_limits()
    assert lim[0]["model"] == first and lim[0]["quota_id"] == "GenerateRequestsPerDayPerProjectPerModel-FreeTier"
    assert lim[0]["quota_value"] == "20" and lim[0]["cooling"] and 3500 < lim[0]["retry_until"] - time.time() <= 3600
    ai.generate_text("b", "s", feature="solver_solve", max_output=100, cache=False)
    assert [m for m, _ in models.calls] == [first, second, second]       # exhausted model skipped next time
    assert tb.report()["provider_limits"][0]["quota_value"] == "20"


def test_all_models_exhausted_stops_before_any_reservation(monkeypatch):
    for m in ai._models():
        tb.observe_provider_error(m, HttpErr(QUOTA_429, 429), QUOTA_429)
    models = fake_client(monkeypatch, [])
    with pytest.raises(ai.AIError) as e:
        ai.generate_text("x", "s", feature="notes_ask", max_output=100, cache=False)
    assert "quota" in str(e.value).lower() and models.calls == [] and rows() == []


# ------------------------------------------------------------------ key safety

def test_revoked_key_disables_ai_without_calling_google(monkeypatch):
    monkeypatch.setenv("GEMINI_REVOKED_KEY_SHA256", ai.key_fingerprint(FAKE_KEY))
    models = fake_client(monkeypatch, [])
    assert not ai.available() and ai.state() == "revoked_key"
    with pytest.raises(ai.AIError):
        ai.generate_text("x", "s", feature="solver_solve", max_output=100)
    assert models.calls == [] and rows() == []
    monkeypatch.setenv("GEMINI_API_KEY", "a-brand-new-key-0123456789")   # replacing the key re-enables AI
    assert ai.available() and ai.state() == "ok"


def test_key_never_reaches_errors_ledger_or_logs(monkeypatch, caplog):
    fake_client(monkeypatch, [HttpErr(f"400 bad request for key={FAKE_KEY} ({FAKE_KEY})", 400)])
    with caplog.at_level(logging.WARNING), pytest.raises(ai.AIError) as e:
        ai.generate_text("x", "s", feature="tiko_ask", max_output=100, cache=False)
    assert FAKE_KEY not in str(e.value)
    assert all(FAKE_KEY not in (r["error"] or "") for r in rows())
    assert FAKE_KEY not in caplog.text and "[redacted-key]" in caplog.text
    # any logger, any handler — including one attached AFTER start-up — and tracebacks
    import io
    buf = io.StringIO()
    late = logging.StreamHandler(buf)
    logging.getLogger().addHandler(late)
    try:
        logging.getLogger("velocity.test").warning("leak attempt %s", FAKE_KEY)
        try:
            raise RuntimeError(f"boom {FAKE_KEY}")
        except RuntimeError:
            logging.getLogger("some.library").exception("failed")
    finally:
        logging.getLogger().removeHandler(late)
    assert buf.getvalue() and FAKE_KEY not in buf.getvalue() and "[redacted-key]" in buf.getvalue()
