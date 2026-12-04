"""AI Solver (with SymPy verification), Alternate Universe, Misconception DNA."""
import os
import tempfile
import time

os.environ.setdefault("TRACEBACK_DATA_DIR", tempfile.mkdtemp(prefix="tb-test-"))
os.environ.pop("GEMINI_API_KEY", None)
os.environ.pop("GOOGLE_API_KEY", None)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import ai, main, solver  # noqa: E402

H = {"X-Requested-With": "TraceBack"}


def student(email):
    c = TestClient(main.app, headers=H)
    assert c.post("/api/auth/register", json={"full_name": "Velo Student", "email": email,
                                              "password": "maths123", "confirm_password": "maths123"}).status_code == 201
    return c


amy = student("solver-amy@example.com")
ben = student("solver-ben@example.com")


def sol(**kw):
    base = dict(question="Solve 2(x + 3) = 14", topic="Linear equations", steps=[
        {"title": "Expand", "work": "2x + 6 = 14", "rule": "Distributive property", "why": "Remove the bracket."},
        {"title": "Isolate", "work": "2x = 8", "rule": "Transposition", "why": "Move 6."},
        {"title": "Divide", "work": "x = 4", "rule": "Division", "why": "Get x alone."}],
        final_answer="x = 4", answers=["x = 4"], check_kind="equation", equations=["2*(x+3)=14"])
    base.update(kw)
    return solver.SolverOut(**base)


# ------------------------------------------------------------------ SymPy verification

def test_verify_agrees():
    v = solver.verify(sol())
    assert v["status"] == "verified" and v["sympy_answers"] == ["x = 4"]
    assert v["checks"][0]["holds"] and v["checks"][0]["left"] == "14"


def test_verify_overrides_wrong_ai_answer():
    v = solver.verify(sol(answers=["x = 5"], final_answer="x = 5"))
    assert v["status"] == "corrected" and v["sympy_answers"] == ["x = 4"] and "SymPy" in v["note"]


def test_verify_multiple_roots_and_missing_root():
    q = dict(equations=["x^2 - 5x + 6 = 0"])
    assert solver.verify(sol(answers=["x = 2", "x = 3"], **q))["status"] == "verified"
    assert solver.verify(sol(answers=["x = 3"], **q))["status"] == "corrected"      # a root is missing


def test_verify_system_and_expression_and_none():
    s = solver.verify(sol(check_kind="system", equations=["x + y = 10", "x - y = 2"], answers=["x = 6", "y = 4"]))
    assert s["status"] == "verified"
    e = solver.verify(sol(check_kind="expression", equations=[], expression="(x+1)^2 - x^2", expected_value="2x + 1"))
    assert e["status"] == "verified"
    n = solver.verify(sol(check_kind="none", equations=[]))
    assert n["status"] == "unverified" and "can't be machine-checked" in n["note"]


def test_student_answer_check():
    v = solver.verify(sol())
    assert solver.check_student_answer("I think x = 4", v) is True
    assert solver.check_student_answer("x=5", v) is False
    assert solver.check_student_answer("first I expand", v) is None


# ------------------------------------------------------------------ Solver API

@pytest.fixture
def fake_ai(monkeypatch):
    calls = []

    def gen_json(parts, schema, system, temperature=0.0, **kw):
        calls.append(kw.get("feature"))
        if schema is solver.SolverOut:
            return sol(answers=["x = 5"]) if "WRONG" in parts[0] else sol()
        if schema is solver._Guide:
            return solver._Guide(message="What happens to the 2 outside the bracket?", mood="thinking")
        raise AssertionError(schema)
    monkeypatch.setattr(ai, "available", lambda: True)
    monkeypatch.setattr(ai, "generate_json", gen_json)
    return calls


def test_solver_needs_ai_and_validates_input():
    assert amy.post("/api/solver", data={"text": "2x = 4"}).status_code == 503       # no AI configured in tests


def test_solver_text_question_all_modes(fake_ai):
    r = amy.post("/api/solver", data={"text": "Solve 2(x + 3) = 14"})
    assert r.status_code == 201, r.text
    d = r.json()
    assert d["stage"] == "solved" and d["result"]["final_answer"] == "x = 4"      # steps + answer modes
    assert d["verification"]["status"] == "verified"
    assert fake_ai == ["solver_solve"]                                              # one AI call serves all modes
    # Guide Me: first hint, then a wrong attempt, then the right answer (checked by SymPy, not the AI)
    g = amy.post(f"/api/solver/{d['id']}/guide", json={"message": ""}).json()
    assert g["guide"][-1]["role"] == "tiko"
    g = amy.post(f"/api/solver/{d['id']}/guide", json={"message": "x = 7"}).json()
    assert g["guide"][-2]["verdict"] is False and not g["guide"][-1]["finished"]
    g = amy.post(f"/api/solver/{d['id']}/guide", json={"message": "so x = 4"}).json()
    assert g["guide"][-2]["verdict"] is True and g["guide"][-1]["finished"]
    # saved + isolated
    assert any(s["id"] == d["id"] for s in amy.get("/api/solver").json()["sessions"])
    assert ben.get(f"/api/solver/{d['id']}").status_code == 404
    assert ben.post(f"/api/solver/{d['id']}/guide", json={"message": "x=4"}).status_code == 404


def test_solver_flags_wrong_ai_answer(fake_ai):
    d = amy.post("/api/solver", data={"text": "WRONG 2(x + 3) = 14"}).json()
    assert d["verification"]["status"] == "corrected" and d["verification"]["sympy_answers"] == ["x = 4"]


def test_solver_rejects_bad_files(fake_ai):
    assert amy.post("/api/solver", files={"file": ("a.txt", b"hello", "text/plain")}).status_code == 415
    assert amy.post("/api/solver", files={"file": ("w.pdf", b"not a pdf", "application/pdf")}).status_code == 400
    assert amy.post("/api/solver", data={"text": "x"}).status_code == 400


def test_solver_budget_message(monkeypatch):
    from app import token_budget as tb
    monkeypatch.setattr(ai, "available", lambda: True)

    def blocked(*a, **k):
        raise ai.BudgetError(tb.BudgetExceeded("weekly allowance used up", "weekly"))
    monkeypatch.setattr(ai, "generate_json", blocked)
    r = amy.post("/api/solver", data={"text": "Solve 3x = 9"})
    assert r.status_code == 429 and "allowance" in r.json()["detail"]


# ------------------------------------------------------------------ Alternate Universe

def test_universe_branches():
    d = amy.post("/api/universe", json={"equation": "2(x + 3) = 14"}).json()
    assert d["solutions"] == ["x = 4"]
    kinds = {b["title"]: b for b in d["branches"]}
    assert kinds["Correct path"]["verdict"] == "valid" and kinds["Correct path"]["steps"][0] == "2(x + 3) = 14"
    assert kinds["Partial distribution"]["answers"] == ["x = 11/2"] and kinds["Partial distribution"]["verdict"] == "wrong"
    assert kinds["Kept the sign when moving"]["checks"][0]["holds"] is False


def test_universe_lost_root_and_errors():
    d = amy.post("/api/universe", json={"equation": "x^2 = 5x"}).json()
    lost = [b for b in d["branches"] if b["title"] == "Divided both sides by x"][0]
    assert lost["verdict"] == "incomplete" and lost["missing"] == ["x = 0"]
    assert amy.post("/api/universe", json={"equation": "x + y = 3"}).status_code == 400
    assert amy.post("/api/universe", json={"equation": "import os = 1"}).status_code == 400


def test_universe_experiment():
    ok = amy.post("/api/universe/experiment", json={"equation": "2x + 6 = 14", "operation": "subtract", "value": "6"}).json()
    assert ok["equivalent"] and ok["after"] == "2x = 8"
    bad = amy.post("/api/universe/experiment", json={"equation": "2x + 6 = 14", "operation": "subtract", "value": "6", "where": "left"}).json()
    assert not bad["equivalent"]
    sq = amy.post("/api/universe/experiment", json={"equation": "x = 3", "operation": "square"}).json()
    assert sq["gained"] == ["x = -3"]
    assert amy.post("/api/universe/experiment", json={"equation": "x = 3", "operation": "divide", "value": "0"}).status_code == 400


# ------------------------------------------------------------------ Misconception DNA

def test_dna_from_real_sessions_only():
    fresh = student("dna-fresh@example.com")
    d = fresh.get("/api/me/dna").json()
    assert d["mistakes"] == 0 and all(s["state"] == "not_seen" for s in d["strands"]) and d["insights"] == []
    job = fresh.post("/api/analyze", data={"sample_id": "01_transposition", "language": "en"}).json()
    for _ in range(100):
        if fresh.get(f"/api/jobs/{job['job_id']}").json()["state"] != "running":
            break
        time.sleep(0.05)
    d = fresh.get("/api/me/dna").json()
    assert d["mistakes"] == 1
    tr = [s for s in d["strands"] if s["id"] == "transposition"][0]
    assert tr["occurrences"] == 1 and tr["state"] == "needs_practice"
    assert len(d["weeks"]) == 8 and d["weeks"][-1]["found"] == 1
    assert ben.get("/api/me/dna").json()["mistakes"] == 0           # isolated per student
