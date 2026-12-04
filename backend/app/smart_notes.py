"""
smart_notes.py — Smart Notes: a student uploads a study PDF, Velocity turns it into notes.

Pipeline (runs in a background thread; the UI polls GET /api/notes/{id}):
  1. extract   real text extraction with pypdf, page by page ("[Page N]" markers kept)
  2. ocr       only when the PDF has (almost) no text layer, i.e. a scanned document:
               Gemini reads the PDF pages. Without a Gemini key a scanned PDF is
               reported as unreadable, never "analysed".
  3. analyse   one Gemini call with a strict JSON schema turns the document text into
               summary, sections, concepts, formulas, questions, quiz and flashcards.
               The prompt forbids anything that is not in the document.

Ask TIKO answers questions with the document text as its only source.
Every document belongs to one account (owner key) and is invisible to everyone else.
"""
from __future__ import annotations

import io
import json
import logging
import re
import threading
import time
import uuid
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from . import ai, auth, db

log = logging.getLogger("traceback.notes")
router = APIRouter(prefix="/api/notes", tags=["smart notes"])

MAX_PDF_BYTES = 15 * 1024 * 1024
MAX_PAGES = 150
MAX_DOCS_PER_STUDENT = 60
MAX_STORED_CHARS = 400_000      # full text kept for Ask TIKO
MAX_AI_CHARS = 120_000          # what the notes generator reads (~30k tokens)
MAX_ASK_CHARS = 90_000
SCANNED_CHARS_PER_PAGE = 40     # below this the PDF has no real text layer
STALE_SECONDS = 15 * 60         # a "processing" doc older than this was interrupted

_lock = threading.Lock()


def _dir() -> Path:
    d = db.DATA_DIR / "notes"
    d.mkdir(parents=True, exist_ok=True)
    return d


# ------------------------------------------------------------------ AI schema

class NoteSection(BaseModel):
    title: str
    summary: str
    key_points: list[str] = Field(default_factory=list)


class NoteConcept(BaseModel):
    name: str
    explanation: str
    example: str = ""


class NoteFormula(BaseModel):
    name: str
    formula: str
    meaning: str
    when_to_use: str


class NoteQuestion(BaseModel):
    question: str
    answer: str
    marks: int = 2


class QuizMCQ(BaseModel):
    question: str
    options: list[str]
    answer_index: int
    explanation: str


class QuizShort(BaseModel):
    question: str
    answer: str


class Flashcard(BaseModel):
    front: str
    back: str
    kind: str = "concept"   # definition | formula | concept


class SmartNotes(BaseModel):
    title: str
    subject: str
    tags: list[str] = Field(default_factory=list)
    summary: str
    summary_points: list[str] = Field(default_factory=list)
    sections: list[NoteSection] = Field(default_factory=list)
    concepts: list[NoteConcept] = Field(default_factory=list)
    formulas: list[NoteFormula] = Field(default_factory=list)
    important_questions: list[NoteQuestion] = Field(default_factory=list)
    mcqs: list[QuizMCQ] = Field(default_factory=list)
    short_questions: list[QuizShort] = Field(default_factory=list)
    flashcards: list[Flashcard] = Field(default_factory=list)


NOTES_SYSTEM = """You are TIKO, a friendly study coach for CBSE Class 10 students in India.
You turn the student's own study material into revision notes.

STRICT RULES
- Use ONLY the DOCUMENT text you are given. Never add facts, formulas, examples or
  questions that the document does not support. If something is not in the document, leave it out.
- If the document has no mathematical or scientific formulas, return an empty formulas list.
- Write in simple, clear English a 15-year-old understands. Short sentences. No fluff.
- summary: 4-7 sentences explaining what the material is about and why it matters.
- summary_points: 3-6 one-line takeaways.
- sections: follow the document's own structure (chapters, headings, topics), 2-10 sections.
- concepts: the 4-12 most important ideas, each explained simply with a short example from the document when possible.
- formulas: write each formula in plain text (use ^ for powers, sqrt(), /), say what each symbol means and when to use it.
- important_questions: 5-10 likely exam-style questions with model answers taken from the document; marks 1-5.
- mcqs: 6-10 questions, exactly 4 options each, answer_index is 0-based, explanation says why.
- short_questions: 4-6 short-answer questions with answers.
- flashcards: 8-16 cards; kind is one of definition, formula, concept.
- title: a short clear title for the material. subject: e.g. Mathematics, Science, Social Science, English.
- tags: 2-5 short topic tags."""

ASK_SYSTEM = """You are TIKO, a friendly study coach for a CBSE Class 10 student.
Answer the student's question using ONLY the DOCUMENT below (their own uploaded study material).
- If the answer is in the document, explain it simply in 2-6 sentences and mention the page, e.g. "(page 3)".
- If the document does not cover it, say clearly: "I couldn't find that in your document." Then, in one
  sentence, say what the document does cover that is closest. Do not answer from general knowledge.
- Never claim the document says something it does not. No markdown headings; plain sentences, short lists are fine."""

OCR_PROMPT = ("Transcribe all readable text in this PDF, page by page. Start each page with a line "
              "'[Page N]'. Write formulas in plain text (^ for powers, sqrt(), /). Do not summarise, "
              "explain or add anything. If a page has no readable text, write '[Page N] (no readable text)'.")


# ------------------------------------------------------------------ storage helpers

def _now() -> float:
    return time.time()


def _save(doc_id: str, **fields) -> None:
    fields["updated"] = _now()
    for k in ("notes", "history"):
        if k in fields and fields[k] is not None and not isinstance(fields[k], str):
            fields[k] = json.dumps(fields[k])
    cols = ", ".join(f"{k}=?" for k in fields)
    with _lock, db.connect() as con:
        con.execute(f"UPDATE notes_docs SET {cols} WHERE id=?", [*fields.values(), doc_id])


def _row(doc_id: str) -> Optional[dict]:
    with db.connect() as con:
        r = con.execute("SELECT * FROM notes_docs WHERE id=?", (doc_id,)).fetchone()
    if not r:
        return None
    d = dict(r)
    d["notes"] = json.loads(d["notes"]) if d.get("notes") else None
    d["history"] = json.loads(d["history"]) if d.get("history") else []
    if d["status"] == "processing" and _now() - d["updated"] > STALE_SECONDS:
        _save(doc_id, status="failed", stage=None,
              error="Processing was interrupted (the server restarted). Press Try again.")
        d.update(status="failed", stage=None, error="Processing was interrupted (the server restarted). Press Try again.")
    return d


def _owned(doc_id: str, user: dict) -> dict:
    d = _row(doc_id)
    if not d or d["owner"] != auth.owner_key(user):
        raise HTTPException(404, "Document not found.")
    return d


def _out(d: dict, full: bool = True) -> dict:
    out = {k: d[k] for k in ("id", "filename", "size", "pages", "status", "stage", "error", "text_source",
                             "chars", "created", "updated")}
    out["truncated"] = bool(d["truncated"])
    notes = d.get("notes") or {}
    out["title"] = notes.get("title") or Path(d["filename"]).stem
    out["subject"] = notes.get("subject")
    out["tags"] = notes.get("tags", [])
    out["counts"] = {k: len(notes.get(k, [])) for k in
                     ("concepts", "formulas", "important_questions", "mcqs", "flashcards")} if notes else None
    if full:
        out["notes"] = d.get("notes")
        out["history"] = d.get("history") or []
        out["file_url"] = f"/api/notes/{d['id']}/file"
    return out


# ------------------------------------------------------------------ pipeline

class PdfProblem(ValueError):
    pass


def open_pdf(data: bytes):
    """Validate bytes as a PDF and return a pypdf reader (raises PdfProblem with a friendly message)."""
    from pypdf import PdfReader
    if not data.lstrip()[:5].startswith(b"%PDF-"):
        raise PdfProblem("That file isn't a PDF. Please upload a .pdf document.")
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            try:
                if not reader.decrypt(""):
                    raise PdfProblem("This PDF is password-protected. Remove the password and upload it again.")
            except PdfProblem:
                raise
            except Exception as exc:  # noqa: BLE001
                raise PdfProblem("This PDF is password-protected. Remove the password and upload it again.") from exc
        n = len(reader.pages)
    except PdfProblem:
        raise
    except Exception as exc:  # noqa: BLE001
        raise PdfProblem("TIKO couldn't open this PDF — it may be damaged. Try exporting it again.") from exc
    if n == 0:
        raise PdfProblem("This PDF has no pages.")
    if n > MAX_PAGES:
        raise PdfProblem(f"This PDF has {n} pages. Smart Notes reads up to {MAX_PAGES} pages — split it into chapters.")
    return reader


def extract_text(reader) -> tuple[str, int]:
    """Text with [Page N] markers, and the number of real (non-whitespace) characters."""
    parts, real = [], 0
    for i, page in enumerate(reader.pages, 1):
        try:
            t = page.extract_text() or ""
        except Exception:  # noqa: BLE001 - one bad page shouldn't sink the document
            t = ""
        t = re.sub(r"[ \t]+", " ", t)
        t = re.sub(r"\n{3,}", "\n\n", t).strip()
        real += len(re.sub(r"\s", "", t))
        parts.append(f"[Page {i}]\n{t}" if t else f"[Page {i}]")
    return "\n\n".join(parts), real


def _real_chars(text: str) -> int:
    return len(re.sub(r"\s|\[Page \d+\]|\(no readable text\)", "", text))


def _clean_notes(n: SmartNotes) -> dict:
    d = n.model_dump()
    mcqs = []
    for q in d["mcqs"]:
        opts = [o for o in q["options"] if str(o).strip()][:6]
        if len(opts) >= 2 and 0 <= q["answer_index"] < len(opts):
            mcqs.append({**q, "options": opts})
    d["mcqs"] = mcqs
    for q in d["important_questions"]:
        q["marks"] = max(1, min(5, int(q.get("marks") or 2)))
    for f in d["flashcards"]:
        if f["kind"] not in ("definition", "formula", "concept"):
            f["kind"] = "concept"
    return d


def process(doc_id: str) -> None:
    """Runs in a background thread. Every failure ends in status=failed with an honest message."""
    path = db.local_file(_dir() / f"{doc_id}.pdf") or (_dir() / f"{doc_id}.pdf")
    row = _row(doc_id)
    ai.owner_ctx.set(row["owner"] if row else None)   # background thread: attribute AI usage
    try:
        data = path.read_bytes()
        _save(doc_id, status="processing", stage="extract", error=None)
        reader = open_pdf(data)
        pages = len(reader.pages)
        text, real = extract_text(reader)
        source = "text"

        if real < max(200, SCANNED_CHARS_PER_PAGE * pages):
            # Scanned or image-only PDF: only OCR can read it.
            if not ai.available():
                _save(doc_id, status="failed", stage=None, pages=pages, text_source="none",
                      error="This PDF looks scanned (it has no text layer). Reading scanned pages needs "
                            "Velocity's AI, which isn't configured on this server.")
                return
            _save(doc_id, stage="ocr", pages=pages)
            from google.genai import types
            ocr = ai.generate_text(OCR_PROMPT, "You transcribe documents exactly.", temperature=0.0,
                                   parts=[types.Part.from_bytes(data=data, mime_type="application/pdf")],
                                   feature="notes_ocr", max_output=16000)
            if _real_chars(ocr) > real:
                text, real, source = ocr, _real_chars(ocr), "ocr"

        if real < 50:
            _save(doc_id, status="failed", stage=None, pages=pages, text_source=source,
                  error="TIKO couldn't find any readable text in this PDF. Is it blank, or only pictures?")
            return

        stored = text[:MAX_STORED_CHARS]
        truncated = len(text) > MAX_AI_CHARS
        _save(doc_id, stage="analyse", pages=pages, text=stored, chars=real, text_source=source,
              truncated=int(truncated))

        if not ai.available():
            _save(doc_id, status="failed", stage=None,
                  error="The text was extracted, but writing notes needs Velocity's AI, which isn't configured on this server.")
            return
        note = "" if not truncated else "\n\n(The document is long: only the beginning is included.)"
        notes = ai.generate_json(
            [f"DOCUMENT ({pages} pages):\n\n{text[:MAX_AI_CHARS]}{note}"],
            SmartNotes, NOTES_SYSTEM, temperature=0.2, feature="notes_generate", max_output=12000)
        _save(doc_id, status="ready", stage=None, notes=_clean_notes(notes))
    except PdfProblem as exc:
        _save(doc_id, status="failed", stage=None, error=str(exc))
    except ai.BudgetError as exc:
        _save(doc_id, status="failed", stage=None, error=str(exc))
    except ai.AIError as exc:
        log.warning("Smart Notes AI failure for %s: %s", doc_id, exc)
        _save(doc_id, status="failed", stage=None,
              error="Velocity's AI is busy or unavailable right now, so the notes couldn't be written. Try again in a minute.")
    except Exception:  # noqa: BLE001
        log.exception("Smart Notes processing failed for %s", doc_id)
        _save(doc_id, status="failed", stage=None, error="Something went wrong while reading this PDF. Try again.")


def _start(doc_id: str) -> None:
    threading.Thread(target=process, args=(doc_id,), daemon=True).start()


# ------------------------------------------------------------------ routes

class AskNotesIn(BaseModel):
    question: str = Field(min_length=1, max_length=600)


@router.get("")
def list_docs(user: dict = Depends(auth.current_user)):
    with db.connect() as con:
        ids = [r[0] for r in con.execute(
            "SELECT id FROM notes_docs WHERE owner=? ORDER BY created DESC", (auth.owner_key(user),))]
    return {"documents": [_out(d, full=False) for d in map(_row, ids) if d],
            "ai_available": ai.available(), "max_mb": MAX_PDF_BYTES // (1024 * 1024), "max_pages": MAX_PAGES}


@router.post("", status_code=201)
async def upload(file: UploadFile = File(...), user: dict = Depends(auth.current_user)):
    """Upload one PDF (≤ 15 MB, ≤ 150 pages). Returns the document; poll it until status != processing."""
    name = Path(file.filename or "document.pdf").name[:120] or "document.pdf"
    if file.content_type not in ("application/pdf", "application/x-pdf", "application/octet-stream") \
            and not name.lower().endswith(".pdf"):
        raise HTTPException(415, "Please upload a PDF file.")
    data = await file.read(MAX_PDF_BYTES + 1)
    if len(data) > MAX_PDF_BYTES:
        raise HTTPException(413, f"That PDF is larger than {MAX_PDF_BYTES // (1024 * 1024)} MB. Try a smaller file or one chapter.")
    if not data:
        raise HTTPException(400, "That file is empty.")
    try:
        reader = open_pdf(data)
    except PdfProblem as exc:
        raise HTTPException(400, str(exc)) from exc
    owner = auth.owner_key(user)
    with db.connect() as con:
        n = con.execute("SELECT COUNT(*) FROM notes_docs WHERE owner=?", (owner,)).fetchone()[0]
    if n >= MAX_DOCS_PER_STUDENT:
        raise HTTPException(409, f"You have {n} documents. Delete a few old ones to upload more.")
    doc_id = uuid.uuid4().hex[:14]
    db.put_file(_dir() / f"{doc_id}.pdf", data)
    now = _now()
    with _lock, db.connect() as con:
        con.execute("INSERT INTO notes_docs (id, owner, filename, size, pages, status, stage, created, updated) "
                    "VALUES (?,?,?,?,?,?,?,?,?)",
                    (doc_id, owner, name, len(data), len(reader.pages), "processing", "extract", now, now))
    _start(doc_id)
    return _out(_row(doc_id))


@router.get("/{doc_id}")
def get_doc(doc_id: str, user: dict = Depends(auth.current_user)):
    return _out(_owned(doc_id, user))


@router.get("/{doc_id}/file", include_in_schema=False)
def get_file(doc_id: str, user: dict = Depends(auth.current_user)):
    d = _owned(doc_id, user)
    path = db.local_file(_dir() / f"{doc_id}.pdf")
    if not path:
        raise HTTPException(404, "The PDF file is missing.")
    # same-origin framing is allowed so the workspace can preview the PDF
    return FileResponse(path, media_type="application/pdf",
                        headers={"Content-Disposition": f'inline; filename="{d["filename"].replace(chr(34), "")}"',
                                 "X-Frame-Options": "SAMEORIGIN",
                                 "Content-Security-Policy": "frame-ancestors 'self'",
                                 "Cache-Control": "private, max-age=300"})


@router.post("/{doc_id}/retry")
def retry(doc_id: str, user: dict = Depends(auth.current_user)):
    d = _owned(doc_id, user)
    if d["status"] == "processing":
        raise HTTPException(409, "This document is still being processed.")
    _save(doc_id, status="processing", stage="extract", error=None)
    _start(doc_id)
    return _out(_row(doc_id))


@router.post("/{doc_id}/ask")
def ask(doc_id: str, body: AskNotesIn, user: dict = Depends(auth.current_user)):
    d = _owned(doc_id, user)
    if not d.get("text"):
        raise HTTPException(409, "TIKO hasn't read this document yet.")
    if not ai.available():
        raise HTTPException(503, "Ask TIKO needs Velocity's AI, which isn't configured on this server.")
    history = d.get("history") or []
    recent = "\n".join(f"{'Student' if h['role'] == 'student' else 'TIKO'}: {h['text']}" for h in history[-6:])
    prompt = (f"DOCUMENT:\n{d['text'][:MAX_ASK_CHARS]}\n\n"
              + (f"EARLIER IN THIS CHAT:\n{recent}\n\n" if recent else "")
              + f"STUDENT'S QUESTION: {body.question.strip()}")
    try:
        reply = ai.generate_text(prompt, ASK_SYSTEM, temperature=0.2, feature="notes_ask", max_output=1200)
    except ai.BudgetError as exc:
        raise HTTPException(429, str(exc)) from exc
    except ai.AIError as exc:
        raise HTTPException(503, "TIKO's AI is busy right now. Try asking again in a moment.") from exc
    reply = reply or "I couldn't find that in your document."
    history = [*history, {"role": "student", "text": body.question.strip(), "at": _now()},
               {"role": "tiko", "text": reply, "at": _now()}][-40:]
    _save(doc_id, history=history)
    return {"reply": reply, "history": history}


@router.delete("/{doc_id}")
def delete(doc_id: str, user: dict = Depends(auth.current_user)):
    _owned(doc_id, user)
    with _lock, db.connect() as con:
        con.execute("DELETE FROM notes_docs WHERE id=?", (doc_id,))
    db.delete_file(_dir() / f"{doc_id}.pdf")
    return {"ok": True}
