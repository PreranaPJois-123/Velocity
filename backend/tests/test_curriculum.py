"""Challenges: CBSE Class 10 chapter selection, topic filtering, question relevance, answer checking,
tutor integration and progress persistence."""
import os
import tempfile

os.environ.setdefault("TRACEBACK_DATA_DIR", tempfile.mkdtemp(prefix="tb-curr-"))
os.environ.pop("GEMINI_API_KEY", None)
os.environ.pop("GOOGLE_API_KEY", None)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import main, practice_engine as pe  # noqa: E402
from app.curriculum import BY_SLUG, CHAPTERS, UNITS  # noqa: E402
from app.misconceptions import LIBRARY  # noqa: E402
from app.question_bank import BY_ID, QUESTIONS  # noqa: E402

H = {"X-Requested-With": "TraceBack"}


def student(email):
    c = TestClient(main.app, headers=H)
    r = c.post("/api/auth/register", json={"full_name": "Chapter Student", "email": email,
                                           "password": "maths123", "confirm_password": "maths123"})
    assert r.status_code == 201, r.text
    return c


# ------------------------------------------------------------------ syllabus structure

def test_fourteen_chapters_in_seven_units():
    assert len(CHAPTERS) == 14 and len(UNITS) == 7
    assert [c.number for c in CHAPTERS] == list(range(1, 15))
    assert {c.unit for c in CHAPTERS} == set(UNITS)


def test_every_chapter_and_topic_has_questions_at_every_level():
    for c in CHAPTERS:
        qs = [q for q in QUESTIONS if q.chapter == c.slug]
        assert qs, c.slug
        for t in c.topics:
            assert any(q.topic == t.id for q in qs), (c.slug, t.id)
        assert {q.difficulty for q in qs} >= {"foundation", "board"}, c.slug


def test_questions_belong_to_real_chapters_topics_and_misconceptions():
    for q in QUESTIONS:
        c = BY_SLUG[q.chapter]
        assert q.topic in {t.id for t in c.topics}, q.id
        assert q.misconception in LIBRARY, q.id
        for _, _, mid in q.wrong:
            assert mid in LIBRARY, (q.id, mid)


def test_chapter_misconceptions_are_relevant_to_their_chapter():
    chapter_ones = [m for m in LIBRARY.values() if m.chapter]
    assert len(chapter_ones) >= 28
    for m in chapter_ones:
        assert m.topic in {t.id for t in BY_SLUG[m.chapter].topics}, m.id
        assert m.traps and len(m.hints["standard"]) == 4 and len(m.hints["simple"]) == 4


def test_no_out_of_syllabus_content_in_prompts():
    banned = ["euclid's division", "cross-multiplication", "completing the square", "frustum", "ogive",
              "area of a triangle with vertices", "complementary angles"]
    for q in QUESTIONS:
        low = q.prompt.lower()
        assert not any(b in low for b in banned), q.id


@pytest.mark.parametrize("q", QUESTIONS, ids=lambda q: q.id)
def test_every_worked_solution_is_verified_by_the_checker(q):
    r = pe.analyse(q, list(q.solution))
    assert r.status == "all_correct" and r.note is None, [(s.text, s.status, s.note) for s in r.steps]


@pytest.mark.parametrize("qid, lines, step, mid", [
    ("tr-b-1", ["AD/DB = AE/EC", "1.5/3 = 1/EC", "EC = 3"], 3, "tri_bpt_ratio"),
    ("rn-hcf-1", ["6 = 2 × 3", "20 = 2^2 × 5", "HCF = 60"], 3, "rn_hcf_lcm_mixup"),
    ("ap-n-1", ["a10 = 2 + 10 × 5 = 52"], 1, "ap_nth_term"),
    ("qe-nat-1", ["D = 16 - 24 = -8", "two distinct real roots"], 2, "qe_discriminant"),
    ("pr-c-1", ["P(E) = 3/5"], 1, "pr_total_outcomes"),
    ("tg-r-1", ["AC = 25", "sin A = 24/25"], 2, "trig_ratio_definition"),
    ("po-zero-1", ["(x - 4)(x + 2) = 0", "x = -4 or x = 2"], 2, "poly_zeroes_factor"),
    ("rn-fta-1", ["156 = 2 × 78", "156 = 2 × 2 × 38"], 2, "arithmetic"),
])
def test_first_wrong_line_and_its_misconception(qid, lines, step, mid):
    r = pe.analyse(BY_ID[qid], lines)
    assert r.status == "mistake_found"
    assert r.first_error_index == step and r.misconception_id == mid


def test_correct_but_unfinished_working_is_not_counted_as_done():
    r = pe.analyse(BY_ID["rn-fta-1"], ["156 = 2 × 78", "156 = 4 × 39"])
    assert r.status == "all_correct" and r.note


# ------------------------------------------------------------------ API: chapter selection & filtering

def test_curriculum_lists_units_chapters_and_empty_progress_for_new_student():
    c = student("curr-new@example.com")
    d = c.get("/api/curriculum").json()
    assert [u["number"] for u in d["units"]] == list(range(1, 8))
    chapters = [ch for u in d["units"] for ch in u["chapters"]]
    assert len(chapters) == 14
    assert all(ch["question_count"] > 0 for ch in chapters)
    assert all(ch["progress"]["questions_attempted"] == 0 and ch["progress"]["accuracy"] is None for ch in chapters)
    assert d["overall"]["chapters_attempted"] == 0


def test_chapter_page_and_topic_and_difficulty_filters():
    c = student("curr-filter@example.com")
    ch = c.get("/api/curriculum/quadratic-equations").json()
    assert ch["name"] == "Quadratic Equations" and ch["unit_name"] == "Algebra"
    assert {t["id"] for t in ch["topics"]} == {"standard-form", "factorisation", "formula", "nature-of-roots", "word-problems"}
    assert ch["misconceptions"] and all(m["topic"] for m in ch["misconceptions"])
    qs = c.get("/api/curriculum/quadratic-equations/questions", params={"topic": "formula"}).json()["questions"]
    assert qs and all(q["topic"] == "formula" and q["chapter"] == "quadratic-equations" for q in qs)
    board = c.get("/api/curriculum/quadratic-equations/questions",
                  params={"topic": "formula", "difficulty": "board"}).json()["questions"]
    assert board and all(q["difficulty"] == "board" for q in board)
    assert "solution" not in str(qs[0]) and "knowns" not in qs[0]           # answers never leave the server
    assert c.get("/api/curriculum/not-a-chapter").status_code == 404
    assert c.get("/api/curriculum/quadratic-equations/questions", params={"topic": "bpt"}).status_code == 404


# ------------------------------------------------------------------ attempt → Red Pen → tutor → progress

def test_attempt_mistake_tutor_correction_trap_and_progress_persist():
    c = student("curr-flow@example.com")
    s = c.post("/api/questions/tr-b-1/attempt", json={"lines": ["AD/DB = AE/EC", "1.5/3 = 1/EC", "EC = 3"]}).json()
    assert s["report"]["status"] == "mistake_found" and s["report"]["first_error_index"] == 3
    assert s["practice"]["chapter"] == "triangles" and s["practice"]["topic"] == "bpt"
    assert s["misconception"]["practice"]["chapter"] == "triangles"
    assert s["extraction"]["source"] == "typed"
    sid = s["session_id"]
    assert c.get(f"/api/sessions/{sid}").status_code == 200

    wrong = c.post(f"/api/sessions/{sid}/answer", json={"answer": "EC = 1/2"}).json()
    assert wrong["tutor"]["verdict"] in ("same_mistake", "different_mistake")
    fixed = c.post(f"/api/sessions/{sid}/answer", json={"answer": "EC = 2"}).json()
    assert fixed["tutor"]["verdict"] == "correct" and fixed["tutor"]["trap"]
    trap = c.post(f"/api/sessions/{sid}/answer", json={"answer": "4"}).json()       # DE ∥ BC, AD 3, DB 6, AE 2 → EC 4
    assert trap["tutor"]["verdict"] == "trap_passed"

    ch = c.get("/api/curriculum/triangles").json()["progress"]
    assert ch["questions_attempted"] == 1 and ch["questions_completed"] == 1
    assert ch["mistakes_identified"] == 1 and ch["mistakes_corrected"] == 1 and ch["concepts_mastered"] == 1
    q = c.get("/api/questions/tr-b-1").json()
    assert q["status"] == "completed" and q["last_session"] == sid

    # persistence across logout / login
    c.post("/api/auth/logout")
    assert c.get("/api/curriculum").status_code == 401
    assert c.post("/api/auth/login", json={"email": "curr-flow@example.com", "password": "maths123"}).status_code == 200
    d = c.get("/api/curriculum").json()
    tri = next(ch for u in d["units"] for ch in u["chapters"] if ch["slug"] == "triangles")
    assert tri["progress"]["questions_completed"] == 1
    assert d["overall"]["chapters_attempted"] == 1


def test_fully_correct_attempt_counts_with_full_accuracy():
    c = student("curr-clean@example.com")
    s = c.post("/api/questions/pr-c-1/attempt", json={"lines": ["n(S) = 8", "n(E) = 3", "P(E) = 3/8"]}).json()
    assert s["report"]["status"] == "all_correct" and s["practice"]["finished"]
    p = c.get("/api/curriculum/probability").json()["progress"]
    assert p["questions_completed"] == 1 and p["accuracy"] == 100


def test_practice_progress_is_private_to_each_student():
    a = student("curr-a@example.com")
    b = student("curr-b@example.com")
    s = a.post("/api/questions/pr-c-1/attempt", json={"lines": ["P(E) = 3/5"]}).json()
    assert b.get(f"/api/sessions/{s['session_id']}").status_code == 404
    assert b.get("/api/curriculum/probability").json()["progress"]["questions_attempted"] == 0
    assert a.get("/api/curriculum/probability").json()["progress"]["questions_attempted"] == 1


def test_attempt_validation():
    c = student("curr-val@example.com")
    assert c.post("/api/questions/nope/attempt", json={"lines": ["x = 1"]}).status_code == 404
    assert c.post("/api/questions/pr-c-1/attempt", json={"lines": ["   "]}).status_code == 400


def test_progress_page_reports_chapters_practised_from_real_attempts():
    c = student("curr-progress@example.com")
    assert c.get("/api/me/progress").json()["chapters_practised"] == 0
    c.post("/api/questions/pr-c-1/attempt", json={"lines": ["P(E) = 3/8"]})
    c.post("/api/questions/tr-b-1/attempt", json={"lines": ["AD/DB = AE/EC", "1.5/3 = 1/EC", "EC = 3"]})
    p = c.get("/api/me/progress").json()
    assert p["chapters_practised"] == 2 and p["questions_attempted"] == 2 and p["mistakes_found"] == 1
    assert {ch["slug"] for ch in p["chapters"]} == {"probability", "triangles"}
    assert {r["chapter"] for r in p["recent"]} == {"Probability", "Triangles"}
