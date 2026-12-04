"""API + tutor tests: Student A, Student B (evaluator demo), corrections, hints, AI failure handling."""
import os
import tempfile
import time

os.environ["TRACEBACK_DATA_DIR"] = tempfile.mkdtemp(prefix="tb-test-")
os.environ.pop("GEMINI_API_KEY", None)
os.environ.pop("GOOGLE_API_KEY", None)

from fastapi.testclient import TestClient  # noqa: E402

from app import ai, main  # noqa: E402

HEADERS = {"X-Requested-With": "TraceBack"}
client = TestClient(main.app, headers=HEADERS)          # a logged-in student
assert client.post("/api/auth/register", json={"full_name": "Test Student", "email": "tutor-tests@example.com",
                                               "password": "maths123", "confirm_password": "maths123"}).status_code == 201
evaluator = TestClient(main.app, headers=HEADERS)       # an anonymous evaluator using the A/B demo


def _wait(c, job):
    for _ in range(100):
        j = c.get(f"/api/jobs/{job['job_id']}").json()
        if j["state"] != "running":
            break
        time.sleep(0.05)
    assert j["state"] == "done", j
    assert [s["state"] for s in j["stages"]] == ["done"] * 5   # real stages all completed
    return c.get(f"/api/sessions/{j['session_id']}").json()


def new_session(sample="01_transposition"):
    job = client.post("/api/analyze", data={"sample_id": sample, "language": "en"}).json()
    return _wait(client, job)


def demo_session(who):
    job = evaluator.post(f"/api/demo/{who}/start", data={"language": "en"}).json()
    return _wait(evaluator, job)


def answer(sid, text, c=client):
    return c.post(f"/api/sessions/{sid}/answer", json={"answer": text}).json()


def action(sid, a, c=client):
    return c.post(f"/api/sessions/{sid}/action", json={"action": a}).json()


def test_student_a_quick_learner():
    s = demo_session("a")
    assert s["report"]["first_error_index"] == 1
    assert s["tutor"]["mood"] == "mistake" and len(s["tutor"]["hints"]) == 1
    assert s["annotated_url"]                                   # Red Pen image exists
    s = answer(s["session_id"], "2x = 15 - 5", evaluator)
    assert s["tutor"]["verdict"] == "correct"
    assert s["tutor"]["phase"] == "trap"
    assert "perfect_correction" in s["tutor"]["badges"]
    s = answer(s["session_id"], "x = 5", evaluator)             # trap: x + 7 = 12
    assert s["tutor"]["verdict"] == "trap_passed"
    assert s["tutor"]["phase"] == "mastered"
    assert s["tutor"]["solution"][-1] == "x = 5"
    assert s["tutor"]["support_level"] == "standard"           # never needed simpler help


def test_student_b_struggling_learner_adapts():
    s = demo_session("b")
    sid = s["session_id"]
    s = action(sid, "confused", evaluator)
    assert s["tutor"]["support_level"] == "simple"
    assert s["tutor"]["visual"]["type"] == "balance"            # visual mode unlocks
    s = answer(sid, "2x = 15 + 5", evaluator)                   # same mistake again
    assert s["tutor"]["verdict"] == "same_mistake"
    s = action(sid, "hint", evaluator)
    assert max(h["level"] for h in s["tutor"]["hints"]) == 4
    s = answer(sid, "2x = 10", evaluator)
    assert s["tutor"]["verdict"] == "correct" and s["tutor"]["phase"] == "trap"
    first_trap = s["tutor"]["trap"]["prompt"]
    s = answer(sid, "x = 19", evaluator)                        # falls for the trap
    assert s["tutor"]["verdict"] == "trap_fell"
    assert s["tutor"]["trap"]["prompt"] != first_trap           # a NEW trap, not a repeat
    s = answer(sid, "x = 5", evaluator)
    assert s["tutor"]["phase"] == "mastered"
    stats = evaluator.get("/api/demo/b/progress").json()
    assert stats["mistakes_corrected"] == 1 and stats["concepts_mastered"] == 1
    # the demo sandbox never leaks into a real student's account
    assert all(r["id"] != sid for r in client.get("/api/me/progress").json()["recent"])


def test_different_wrong_answer_is_recognised():
    s = new_session()
    s = answer(s["session_id"], "2x = 15 * 5")
    assert s["tutor"]["verdict"] in ("different_mistake", "same_mistake")
    assert s["tutor"]["phase"] == "hinting"


def test_hint_requests_progress_and_cap_at_four():
    s = new_session()
    for lvl in (2, 3, 4, 4):
        s = action(s["session_id"], "hint")
        assert max(h["level"] for h in s["tutor"]["hints"]) == lvl


def test_unreadable_answer_and_copying_previous_line():
    s = new_session()
    assert answer(s["session_id"], "2x = ???")["tutor"]["verdict"] == "unreadable"
    assert answer(s["session_id"], "2x + 5 = 15")["tutor"]["verdict"] == "no_change"


def test_reveal_only_on_request():
    s = new_session()
    assert s["tutor"]["solution"] is None                      # not shown up-front
    s = action(s["session_id"], "reveal")
    assert s["tutor"]["phase"] == "revealed" and s["tutor"]["solution"][-1] == "x = 5"


def test_all_correct_and_unreadable_samples():
    ok = new_session("04_correct")
    assert ok["report"]["status"] == "all_correct" and ok["tutor"]["mood"] == "celebrating"
    blur = new_session("07_unreadable")
    assert blur["report"]["status"] == "needs_clarification" and blur["report"]["clarify_index"] == 1
    fixed = client.post(f"/api/sessions/{blur['session_id']}/clarify",
                        json={"steps": ["6x = 28 + 4", "6x = 24", "x = 4"]}).json()
    assert fixed["report"]["status"] == "mistake_found" and fixed["report"]["first_error_index"] == 1


def test_upload_validation_and_missing_key():
    r = client.post("/api/analyze", files={"file": ("a.txt", b"hello", "text/plain")}, data={})
    assert r.status_code == 415
    import io
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", (40, 40), "white").save(buf, "PNG")
    r = client.post("/api/analyze", files={"file": ("a.png", buf.getvalue(), "image/png")}, data={})
    assert r.status_code == 503 and "GEMINI_API_KEY" in r.json()["detail"]


def test_gemini_failure_fails_job_gracefully(monkeypatch):
    monkeypatch.setattr(ai, "available", lambda: True)

    def boom(*a, **k):
        raise ai.AIError("simulated outage")
    monkeypatch.setattr(main.reader, "read_with_gemini", boom)
    job = client.post("/api/analyze", data={"sample_id": "01_transposition", "use_ai": "true"}).json()
    for _ in range(100):
        j = client.get(f"/api/jobs/{job['job_id']}").json()
        if j["state"] != "running":
            break
        time.sleep(0.05)
    assert j["state"] == "failed"
    assert "simulated outage" in j["error"]
    assert j["stages"][0]["state"] == "failed"


def test_ask_tiko_offline_fallback_stays_on_topic():
    s = new_session()
    r = client.post(f"/api/sessions/{s['session_id']}/ask", json={"question": "why does the sign change?"}).json()
    assert r["ai"] is False and "sign" in r["reply"].lower()


def test_old_misconception_practice_endpoints_are_gone():
    # Challenges is now chapter-based (see test_curriculum.py)
    assert client.get("/api/practice/distribution").status_code in (404, 405)


# ------------------------------------------------------------------ upload → Gemini (mocked) → Red Pen on the photo

def test_uploaded_photo_is_read_checked_and_annotated(monkeypatch):
    """Offline, deterministic: Gemini is replaced by a fake reader; the photo, SymPy check and
    Red Pen annotation are real."""
    import io
    from PIL import Image, ImageChops
    from app import ai, handwriting_reader as reader
    from app.schemas import ExtractedStep, Extraction
    seen = {}

    def fake_read(jpeg):
        seen["bytes"] = len(jpeg)
        return Extraction(question_text="Solve 3x + 4 = 19", question_expression="3x + 4 = 19", problem_type="solve",
                          steps=[ExtractedStep(text="3x = 19 + 4", bbox=[300, 100, 380, 600]),
                                 ExtractedStep(text="3x = 23", bbox=[400, 100, 480, 600]),
                                 ExtractedStep(text="x = 23/3", bbox=[500, 100, 580, 600])])
    monkeypatch.setattr(ai, "available", lambda: True)
    monkeypatch.setattr(reader, "read_with_gemini", fake_read)
    buf = io.BytesIO()
    Image.new("RGB", (800, 1000), "white").save(buf, "PNG")
    job = client.post("/api/analyze", files={"file": ("page.png", buf.getvalue(), "image/png")}, data={"language": "en"}).json()
    s = _wait(client, job)
    assert seen["bytes"] > 0                                    # the backend received and passed on the real image
    assert s["report"]["status"] == "mistake_found" and s["report"]["first_error_index"] == 1
    assert s["misconception"]["id"] == "transposition_sign"
    assert s["image_url"] and s["annotated_url"]
    orig = Image.open(io.BytesIO(client.get(s["image_url"]).content)).convert("RGB")
    marked = Image.open(io.BytesIO(client.get(s["annotated_url"]).content)).convert("RGB")
    assert ImageChops.difference(orig.resize(marked.size), marked).getbbox()    # red pen actually drawn


# ------------------------------------------------------------------ evaluator demo inside a CBSE chapter challenge

def _play(c, sid, moves):
    out = None
    for kind, val in moves:
        out = c.post(f"/api/sessions/{sid}/{kind}", json={kind: val}).json()
    return out


def test_chapter_demo_student_a_and_b_behave_differently():
    a = evaluator.post("/api/demo/a/chapter", data={"language": "en"}).json()
    assert a["practice"]["chapter"] == "triangles" and a["report"]["first_error_index"] == 3
    end_a = _play(evaluator, a["session_id"], [("answer", "EC = 2"), ("answer", "EC = 4")])
    assert end_a["tutor"]["verdict"] == "trap_passed" and "trap_dodger" in end_a["tutor"]["badges"]

    b = evaluator.post("/api/demo/b/chapter", data={"language": "en"}).json()
    sid = b["session_id"]
    conf = _play(evaluator, sid, [("action", "confused")])
    assert conf["tutor"]["support_level"] == "simple"
    same = _play(evaluator, sid, [("answer", "EC = 1/2")])
    assert same["tutor"]["verdict"] == "same_mistake"
    fixed = _play(evaluator, sid, [("action", "hint"), ("answer", "EC = 2")])
    assert fixed["tutor"]["verdict"] == "correct"
    first_trap = fixed["tutor"]["trap"]["prompt"]
    fell = _play(evaluator, sid, [("answer", "EC = 6")])
    assert fell["tutor"]["verdict"] == "trap_fell" and fell["tutor"]["trap"]["prompt"] != first_trap
    end_b = _play(evaluator, sid, [("answer", "EC = 6")])
    assert end_b["tutor"]["verdict"] == "trap_passed" and "comeback" in end_b["tutor"]["badges"]
    # demo profiles never leak into real accounts
    assert client.get(f"/api/sessions/{sid}").status_code == 404
