"""Smart Notes: PDF validation, real text extraction, honest failures, AI notes, Ask TIKO, isolation."""
import os
import tempfile
import time

os.environ.setdefault("TRACEBACK_DATA_DIR", tempfile.mkdtemp(prefix="tb-test-"))
os.environ.pop("GEMINI_API_KEY", None)
os.environ.pop("GOOGLE_API_KEY", None)

from fastapi.testclient import TestClient  # noqa: E402

from app import ai, main, smart_notes  # noqa: E402

HEADERS = {"X-Requested-With": "TraceBack"}


def _student(email):
    c = TestClient(main.app, headers=HEADERS)
    r = c.post("/api/auth/register", json={"full_name": "Notes Student", "email": email,
                                           "password": "maths123", "confirm_password": "maths123"})
    assert r.status_code == 201, r.text
    return c


alice = _student("notes-alice@example.com")
bob = _student("notes-bob@example.com")


def make_pdf(pages):
    """A minimal valid PDF; each entry of `pages` is the text of one page ('' = blank page)."""
    objs = ["<< /Type /Catalog /Pages 2 0 R >>", None,
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    kids = []
    for text in pages:
        lines = [ln.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") for ln in text.split("\n")]
        ops = "".join(f"BT /F1 11 Tf 40 {760 - 16 * i} Td ({ln}) Tj ET\n" for i, ln in enumerate(lines) if ln)
        objs.append(f"<< /Length {len(ops)} >>\nstream\n{ops}endstream")
        content = len(objs)
        objs.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                    f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content} 0 R >>")
        kids.append(f"{len(objs)} 0 R")
    objs[1] = f"<< /Type /Pages /Kids [{' '.join(kids)}] /Count {len(kids)} >>"
    out, offsets = b"%PDF-1.4\n", []
    for i, o in enumerate(objs, 1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n{o}\nendobj\n".encode()
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    out += "".join(f"{o:010d} 00000 n \n" for o in offsets).encode()
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return out


CHAPTER = "\n".join([
    "Chapter 4 Quadratic Equations",
    "A quadratic equation in the variable x is an equation of the form ax^2 + bx + c = 0,",
    "where a, b, c are real numbers and a is not equal to 0.",
    "The roots can be found by factorisation or by the quadratic formula.",
    "Quadratic formula: x = (-b + sqrt(b^2 - 4ac)) / 2a or x = (-b - sqrt(b^2 - 4ac)) / 2a",
    "The discriminant D = b^2 - 4ac decides the nature of the roots.",
    "If D > 0 there are two distinct real roots. If D = 0 two equal real roots.",
    "If D < 0 there are no real roots.",
])


def upload(c, data, name="chapter4.pdf"):
    return c.post("/api/notes", files={"file": (name, data, "application/pdf")})


def wait(c, doc_id):
    for _ in range(200):
        d = c.get(f"/api/notes/{doc_id}").json()
        if d["status"] != "processing":
            return d
        time.sleep(0.03)
    raise AssertionError("still processing")


def test_rejects_non_pdf_and_empty():
    r = upload(alice, b"hello, I am not a pdf", "fake.pdf")
    assert r.status_code == 400 and "isn't a PDF" in r.json()["detail"]
    assert upload(alice, b"", "empty.pdf").status_code == 400
    r = alice.post("/api/notes", files={"file": ("x.png", b"\x89PNG....", "image/png")})
    assert r.status_code == 415


def test_rejects_damaged_pdf():
    r = upload(alice, b"%PDF-1.4\n garbage garbage")
    assert r.status_code == 400


def test_text_pdf_without_ai_is_extracted_but_not_faked():
    r = upload(alice, make_pdf([CHAPTER, CHAPTER]))
    assert r.status_code == 201, r.text
    doc = r.json()
    assert doc["pages"] == 2 and doc["status"] == "processing"
    d = wait(alice, doc["id"])
    assert d["status"] == "failed"
    assert "AI" in d["error"]
    assert d["notes"] is None                 # nothing invented
    assert d["text_source"] == "text" and d["chars"] > 300
    # Ask TIKO refuses honestly without AI
    r = alice.post(f"/api/notes/{doc['id']}/ask", json={"question": "What is the discriminant?"})
    assert r.status_code == 503


def test_scanned_pdf_without_ai_is_reported_not_analysed():
    d = wait(alice, upload(alice, make_pdf(["", ""]), "scan.pdf").json()["id"])
    assert d["status"] == "failed" and "scanned" in d["error"]
    assert d["notes"] is None


def test_extraction_keeps_page_markers():
    from pypdf import PdfReader
    import io
    text, real = smart_notes.extract_text(PdfReader(io.BytesIO(make_pdf([CHAPTER, "Second page text here"]))))
    assert "[Page 1]" in text and "[Page 2]" in text and "discriminant" in text and real > 100


def test_ai_notes_ask_and_isolation(monkeypatch):
    seen = {}

    def fake_json(parts, schema, system, temperature=0.0, **kw):
        seen["prompt"] = parts[0]
        return schema(
            title="Quadratic Equations", subject="Mathematics", tags=["Quadratics"],
            summary="A quadratic equation has the form ax^2 + bx + c = 0.",
            summary_points=["D decides the roots"],
            sections=[{"title": "Standard form", "summary": "ax^2+bx+c=0", "key_points": ["a ≠ 0"]}],
            concepts=[{"name": "Discriminant", "explanation": "D = b^2 - 4ac", "example": ""}],
            formulas=[{"name": "Quadratic formula", "formula": "x = (-b ± sqrt(b^2-4ac))/2a",
                       "meaning": "roots", "when_to_use": "any quadratic"}],
            important_questions=[{"question": "State the quadratic formula.", "answer": "x = ...", "marks": 9}],
            mcqs=[{"question": "If D < 0 the roots are", "options": ["real", "equal", "not real", "zero"],
                   "answer_index": 2, "explanation": "page 1"},
                  {"question": "broken", "options": ["only one"], "answer_index": 0, "explanation": ""}],
            short_questions=[{"question": "What is D?", "answer": "b^2-4ac"}],
            flashcards=[{"front": "D", "back": "b^2-4ac", "kind": "weird"}],
        )

    def fake_text(prompt, system, temperature=0.4, parts=None, **kw):
        seen["ask"] = prompt
        return "The discriminant is D = b^2 - 4ac (page 1)."

    monkeypatch.setattr(ai, "available", lambda: True)
    monkeypatch.setattr(ai, "generate_json", fake_json)
    monkeypatch.setattr(ai, "generate_text", fake_text)

    doc = upload(alice, make_pdf([CHAPTER])).json()
    d = wait(alice, doc["id"])
    assert d["status"] == "ready", d
    assert "discriminant" in seen["prompt"]          # the real extracted text reached the AI
    n = d["notes"]
    assert n["title"] == "Quadratic Equations"
    assert len(n["mcqs"]) == 1                       # malformed MCQ dropped
    assert n["important_questions"][0]["marks"] == 5  # clamped
    assert n["flashcards"][0]["kind"] == "concept"
    assert d["title"] == "Quadratic Equations" and d["counts"]["formulas"] == 1

    r = alice.post(f"/api/notes/{doc['id']}/ask", json={"question": "What is the discriminant?"})
    assert r.status_code == 200 and "page 1" in r.json()["reply"]
    assert "DOCUMENT" in seen["ask"] and "discriminant" in seen["ask"]
    assert len(alice.get(f"/api/notes/{doc['id']}").json()["history"]) == 2   # saved

    # the PDF preview is served to its owner, framable same-origin only
    f = alice.get(f"/api/notes/{doc['id']}/file")
    assert f.status_code == 200 and f.content.startswith(b"%PDF")
    assert f.headers["x-frame-options"] == "SAMEORIGIN"

    # another student sees nothing
    assert bob.get(f"/api/notes/{doc['id']}").status_code == 404
    assert bob.get(f"/api/notes/{doc['id']}/file").status_code == 404
    assert bob.post(f"/api/notes/{doc['id']}/ask", json={"question": "hi"}).status_code == 404
    assert bob.delete(f"/api/notes/{doc['id']}").status_code == 404
    assert all(x["id"] != doc["id"] for x in bob.get("/api/notes").json()["documents"])
    assert any(x["id"] == doc["id"] for x in alice.get("/api/notes").json()["documents"])


def test_ai_failure_is_reported(monkeypatch):
    def boom(*a, **k):
        raise ai.AIError("503 overloaded")
    monkeypatch.setattr(ai, "available", lambda: True)
    monkeypatch.setattr(ai, "generate_json", boom)
    d = wait(alice, upload(alice, make_pdf([CHAPTER])).json()["id"])
    assert d["status"] == "failed" and "busy" in d["error"] and d["notes"] is None


def test_delete_and_login_required():
    doc = upload(alice, make_pdf([CHAPTER])).json()
    wait(alice, doc["id"])
    assert alice.delete(f"/api/notes/{doc['id']}").status_code == 200
    assert alice.get(f"/api/notes/{doc['id']}").status_code == 404
    anon = TestClient(main.app, headers=HEADERS)
    assert anon.get("/api/notes").status_code == 401
