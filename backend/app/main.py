"""
main.py — Velocity FastAPI app (the project was formerly called TraceBack; internal names keep that).

Flow:
  POST /api/analyze        -> starts a background job, returns job_id
  GET  /api/jobs/{id}      -> real stage-by-stage progress (the UI's loading screen polls this)
  GET  /api/sessions/{id}  -> notebook, Thinking Map, mistake report, tutor state
  POST /api/sessions/{id}/answer | action | ask | clarify | language
  GET  /api/me/progress, /api/samples
  /api/curriculum/*, /api/questions/* -> Challenges: CBSE Class 10 chapters, topics, questions
  /api/notes/*               -> Smart Notes: study PDFs turned into notes, quiz, flashcards
  /api/auth/*                -> registration, login, logout, password reset (see auth.py)
  /api/demo/{a|b}/*          -> evaluator-only Student A / B sandbox

Every session, job and progress endpoint is authorised against its owner:
a student can only ever see and change their own learning data.
"""
from __future__ import annotations

import hashlib
import io
import logging
import os
import secrets
import threading
import time
import uuid
from pathlib import Path
from typing import Literal, Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

from . import adaptive_tutor as tutor  # noqa: E402
from . import ai, analytics, annotator, auth, db, handwriting_reader as reader  # noqa: E402
from . import practice_api, practice_engine as pe, smart_notes, solver, token_budget as tb, universe  # noqa: E402
from .curriculum import BY_SLUG, DIFFICULTIES, practice_link, topic_name  # noqa: E402
from .question_bank import BY_ID as QUESTION_BY_ID  # noqa: E402
from . import hint_generator as hg  # noqa: E402
from . import math_validator as mv  # noqa: E402
from .mistake_detector import analyse  # noqa: E402
from .misconceptions import LIBRARY, get as get_misconception  # noqa: E402
from .schemas import (ActionIn, AnswerIn, AskIn, AttemptIn, ClarifyIn, Extraction, ExtractedStep, JobStage,  # noqa: E402
                      JobStatus, LanguageIn, MistakeReport, SessionOut, TutorTurn)

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("traceback")

app = FastAPI(title="Velocity API", version="1.0.0",
              description="Finds the first broken step in a student's handwritten maths and tutors them to fix it.")
_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip() and o.strip() != "*"]
if _origins:   # cookies only ever travel to explicitly listed origins
    app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_credentials=True,
                       allow_methods=["GET", "POST", "PATCH", "DELETE"], allow_headers=["Content-Type", "X-Requested-With"])
db.init()
app.include_router(auth.router)
app.include_router(practice_api.router)
app.include_router(smart_notes.router)
app.include_router(solver.router)
app.include_router(universe.router)

UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


@app.middleware("http")
async def security_middleware(request: Request, call_next):
    # CSRF: state-changing API calls must carry a custom header. Browsers refuse to add it
    # cross-site without a CORS preflight, and SameSite=Lax keeps the cookie off cross-site POSTs.
    if request.method in UNSAFE and request.url.path.startswith("/api/") \
            and request.headers.get("x-requested-with") != "TraceBack":
        return JSONResponse({"detail": "Missing X-Requested-With header."}, status_code=403)
    # who any AI request made while serving this call is for (token ledger attribution).
    # Skip unauthenticated auth/health endpoints to avoid unnecessary DB roundtrips on login/register.
    owner = None
    p = request.url.path
    if p.startswith("/api/") and p not in ("/api/health", "/api/auth/login", "/api/auth/register", "/api/auth/forgot-password", "/api/auth/reset-password"):
        u = auth.optional_user(request)
        owner = auth.owner_key(u) if u else (f"demo:{request.cookies.get(DEMO_COOKIE, '')[:16]}" if p.startswith("/api/demo/") else None)
    tok = ai.owner_ctx.set(owner)
    try:
        response = await call_next(request)
    finally:
        ai.owner_ctx.reset(tok)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "same-origin")
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    """Turn pydantic errors into one friendly sentence (plus the raw list for tooling)."""
    errs = exc.errors()
    first = errs[0] if errs else {}
    msg = str(first.get("msg", "Invalid request.")).removeprefix("Value error, ")
    field = first.get("loc", [None])[-1]
    if first.get("type") == "missing" and field:
        msg = f"Please fill in {str(field).replace('_', ' ')}."
    return JSONResponse({"detail": msg, "errors": [{"loc": e.get("loc"), "msg": e.get("msg")} for e in errs]},
                        status_code=422)


MAX_BYTES = 8 * 1024 * 1024
ALLOWED_TYPES = {"image/jpeg", "image/png", "image/jpg"}
DEMO_COOKIE = "tb_demo"
DEMO_SAMPLE = "01_transposition"

STAGES = [
    ("read", "Reading your handwriting"),
    ("understand", "Understanding your mathematical steps"),
    ("check", "Checking each calculation"),
    ("find", "Finding the first mistake"),
    ("hints", "Preparing your personal hints"),
]
JOBS: dict[str, JobStatus] = {}
JOB_OWNERS: dict[str, str] = {}
JOB_META: dict[str, dict] = {}
_ACTIVE_UPLOADS: dict[tuple[str, str], str] = {}
_JOBS_LOCK = threading.Lock()


# ------------------------------------------------------------------ helpers

def _stage(job: JobStatus, key: str, state: str, detail: Optional[str] = None) -> None:
    for s in job.stages:
        if s.key == key:
            s.state, s.detail = state, detail


def _demo_enabled() -> bool:
    return os.getenv("EVALUATOR_DEMO_ENABLED", "true").lower() in ("1", "true", "yes")


def _demo_owner(request: Request, who: str) -> Optional[str]:
    vid = request.cookies.get(DEMO_COOKIE)
    if not _demo_enabled() or not vid or len(vid) > 64:
        return None
    return f"demo:{vid}:{who}"


def _authorise(owner: str, request: Request) -> None:
    """Raise unless the caller owns `owner`. Not-yours is reported as 404 so ids can't be probed."""
    if owner.startswith("user:"):
        user = auth.optional_user(request)
        if not user:
            raise HTTPException(401, "Please log in to continue.")
        if owner != auth.owner_key(user):
            raise HTTPException(404, "session not found")
        return
    if owner.startswith("demo:") and owner in (_demo_owner(request, "a"), _demo_owner(request, "b")):
        return
    raise HTTPException(404, "session not found")


def _forbidden(report: MistakeReport) -> list[str]:
    return (report.solution or [])[-1:]


def _localise(turn: TutorTurn, language: str, report: MistakeReport) -> TutorTurn:
    """Translate / reword tutor text with Gemini (math-safe, answer-safe). English stays deterministic."""
    if language == "en" or not ai.available():
        return turn
    texts = [turn.message] + [h.text for h in turn.hints]
    if turn.visual and turn.visual.get("caption"):
        texts.append(turn.visual["caption"])
    out, used = hg.polish(texts, language, turn.mood, _forbidden(report))
    if not used:
        return turn
    turn.message = out[0]
    for h, t in zip(turn.hints, out[1:1 + len(turn.hints)]):
        h.text = t
    if turn.visual and turn.visual.get("caption"):
        turn.visual["caption"] = out[-1]
    turn.ai_polished = True
    return turn


def _session_out(row: dict, turn: Optional[TutorTurn] = None) -> SessionOut:
    report = MistakeReport(**row["report"])
    state = tutor.TutorState.from_dict(row["state"])
    if turn is None:
        turn = (row.get("history") or [{}])[-1].get("turn")
        turn = TutorTurn(**turn) if turn else tutor.start(report, state.language)[1]
    m = get_misconception(report.misconception_id) if report.misconception_id else None
    return SessionOut(
        session_id=row["id"], student=row["student"], language=row["language"] or "en",
        image_url=f"/api/sessions/{row['id']}/image" if row.get("image_path") else None,
        annotated_url=f"/api/sessions/{row['id']}/annotated" if row.get("annotated_path") else None,
        extraction=Extraction(**row["extraction"]), report=report, demo=bool(row["demo"]),
        misconception=({"id": m.id, "name": m.name, "concept": m.concept, "category": m.category,
                        "rule": m.rule, "explanation": m.explanation, "micro_example": m.micro_example,
                        "visual": m.visual, "practice": practice_link(m.id)} if m else None),
        tutor=turn, history=[{"role": h["role"], "text": h["text"]} for h in (row.get("history") or [])],
        practice=_practice_info(row),
    )


def _practice_info(row: dict) -> Optional[dict]:
    q = QUESTION_BY_ID.get(row.get("practice_id") or "")
    if not q:
        return None
    report = row.get("report") or {}
    return {"question_id": q.id, "chapter": q.chapter, "chapter_name": BY_SLUG[q.chapter].name,
            "chapter_number": BY_SLUG[q.chapter].number, "topic": q.topic, "topic_name": topic_name(q.chapter, q.topic),
            "difficulty": q.difficulty, "difficulty_name": DIFFICULTIES[q.difficulty], "prompt": q.prompt,
            "names": list(q.names), "table": q.table,
            "finished": practice_api.is_complete({**row, "report": report}),
            "incomplete_note": report.get("note")}



def _run_pipeline(sid: str, extraction: Extraction, image_path: Optional[Path], job: Optional[JobStatus]):
    """Stages 2-5 (shared by first analysis and by 'Did I read this right?' edits)."""
    def stage(key, st, detail=None):
        if job:
            _stage(job, key, st, detail)

    stage("understand", "running")
    mode = "expression" if extraction.problem_type == "simplify" else "auto"
    readable = 0
    for s in extraction.steps:
        if mv.parse_conclusion(s.text) or mv.parse_check_header(s.text) or mv.parse_eval_chain(s.text):
            readable += 1
            continue
        try:
            mv.parse_step_or_branches(s.text, mode)
            readable += 1
        except mv.MathParseError:
            pass
    stage("understand", "done", f"{readable} of {len(extraction.steps)} lines understood")

    stage("check", "running")
    report = analyse(extraction.question_expression,
                     [s.model_dump() for s in extraction.steps], extraction.problem_type)
    checked = sum(1 for a in report.steps if a.status not in ("pending", "given"))
    stage("check", "done", f"{checked} steps checked with SymPy")

    stage("find", "running")
    annotated = None
    if image_path and report.status != "needs_clarification":
        out = image_path.with_name(image_path.stem + "_redpen.png")
        if annotator.annotate(image_path, out, extraction.steps, report.steps):
            annotated = out
            db.keep_file(out)
    stage("find", "done", {"mistake_found": f"First mistake: step {report.first_error_index}",
                           "all_correct": "No mistakes found!",
                           "needs_clarification": "Need your help reading one line"}[report.status])
    return report, annotated


# ------------------------------------------------------------------ analysis jobs

def _job_worker(job: JobStatus, sid: str, student: str, language: str, image_path: Optional[Path],
                sample_id: Optional[str], use_ai: bool, dedup_key: Optional[tuple[str, str]] = None) -> None:
    ai.owner_ctx.set(student)   # background thread: attribute AI usage to this student
    t_start = time.monotonic()
    try:
        _stage(job, "read", "running", "Preparing your photo…")
        if sample_id and not use_ai:
            extraction = reader.read_sample(sample_id)
            _stage(job, "read", "done", "Demo sample — transcription from the sample's answer key")
        else:
            jpeg, _, dims = reader.prepare_image(image_path.read_bytes())
            _stage(job, "read", "running", f"Optimised photo ({dims[0]}×{dims[1]}, {max(1, len(jpeg) // 1024)} KB) — sending to Gemini…")
            ptok = ai.progress_ctx.set(lambda d: _stage(job, "read", "running", d))
            try:
                extraction = reader.read_with_gemini(jpeg)
            finally:
                ai.progress_ctx.reset(ptok)
            elapsed = time.monotonic() - t_start
            _stage(job, "read", "done", f"Read {len(extraction.steps)} lines in {elapsed:.1f}s")
        if not extraction.readable or not extraction.steps:
            for k in ("understand", "check", "find", "hints"):
                _stage(job, k, "skipped")
            raise ValueError("TIKO couldn't find readable maths working in this photo. "
                             "Try a brighter photo with the whole page in view.")

        report, annotated = _run_pipeline(sid, extraction, image_path, job)

        _stage(job, "hints", "running")
        state, turn = tutor.start(report, language)
        turn = _localise(turn, language, report)
        _stage(job, "hints", "done", {"mistake_found": "Clue 1 of 4 ready",
                                      "all_correct": "Celebration ready",
                                      "needs_clarification": "Question for you ready"}[report.status])
        db.save_session({
            "id": sid, "student": student, "created": time.time(),
            "question": extraction.question_text, "problem_type": extraction.problem_type,
            "status": report.status, "misconception_id": report.misconception_id,
            "first_error_index": report.first_error_index, "demo": int(bool(sample_id and not use_ai)),
            "language": language, "image_path": str(image_path) if image_path else None,
            "annotated_path": str(annotated) if annotated else None,
            "extraction": extraction.model_dump(), "report": report.model_dump(), "state": state.to_dict(),
            "history": [{"role": "tiko", "text": turn.message, "turn": turn.model_dump()}],
        })
        db.log_event(sid, student, "analysed", {"status": report.status, "misconception": report.misconception_id})
        job.session_id, job.state = sid, "done"
    except ai.BudgetError as exc:
        _fail(job, str(exc) + " Sample notebooks still work without AI.", retryable=False)
    except ai.AIError as exc:
        log.warning("AI handwriting failure (%s): %s", exc.kind, exc)
        _fail(job, str(exc), retryable=exc.retryable)
    except Exception as exc:  # noqa: BLE001
        log.exception("analysis failed")
        _fail(job, str(exc) or "Something went wrong while analysing.", retryable=False)
    finally:
        if dedup_key is not None:
            with _JOBS_LOCK:
                if _ACTIVE_UPLOADS.get(dedup_key) == job.job_id:
                    _ACTIVE_UPLOADS.pop(dedup_key, None)


def _fail(job: JobStatus, msg: str, *, retryable: bool = False) -> None:
    for s in job.stages:
        if s.state == "running":
            s.state = "failed"
            s.detail = msg
    job.state, job.error, job.retryable = "failed", msg, retryable


def _launch(owner: str, language: str, image_path: Optional[Path], sample_id: Optional[str],
            use_ai: bool, sid: str, dedup_digest: Optional[str] = None) -> JobStatus:
    dedup_key = (owner, dedup_digest) if dedup_digest else None
    with _JOBS_LOCK:
        if dedup_key is not None:
            existing_id = _ACTIVE_UPLOADS.get(dedup_key)
            existing = JOBS.get(existing_id) if existing_id else None
            if existing is not None and existing.state == "running":
                return existing
        job = JobStatus(job_id=uuid.uuid4().hex[:12], state="running",
                        stages=[JobStage(key=k, label=lbl) for k, lbl in STAGES])
        JOBS[job.job_id] = job
        JOB_OWNERS[job.job_id] = owner
        JOB_META[job.job_id] = {"owner": owner, "language": language, "image_path": image_path,
                                "sample_id": sample_id, "use_ai": use_ai, "sid": sid, "digest": dedup_digest}
        if dedup_key is not None:
            _ACTIVE_UPLOADS[dedup_key] = job.job_id
    threading.Thread(target=_job_worker, args=(job, sid, owner, language, image_path, sample_id, use_ai, dedup_key),
                     daemon=True).start()
    return job


def _copy_sample(sample_id: str, sid: str) -> Path:
    src = reader.sample_image_path(sample_id)
    if not src:
        raise HTTPException(404, "sample not found")
    return db.put_file(db.UPLOADS / f"{sid}.png", src.read_bytes())


@app.post("/api/analyze", response_model=JobStatus, tags=["analysis"])
async def start_analysis(file: Optional[UploadFile] = File(None), sample_id: Optional[str] = Form(None),
                         language: Optional[str] = Form(None), use_ai: bool = Form(False),
                         user: dict = Depends(auth.current_user)):
    """Upload a notebook photo (JPG/PNG ≤ 8 MB) or pick a bundled sample. Returns a job to poll."""
    language = language or user["language"] or "en"
    if language not in hg.LANG_NAMES:
        raise HTTPException(400, "unsupported language")
    sid = uuid.uuid4().hex[:12]
    image_path: Optional[Path] = None
    dedup_digest: Optional[str] = None
    if sample_id:
        if use_ai and not ai.available():
            raise HTTPException(400, "Gemini is not configured — run the sample with its answer key instead.")
        dedup_digest = f"sample:{sample_id}:{int(use_ai)}:{language}"
        image_path = _copy_sample(sample_id, sid)
    elif file is not None:
        if file.content_type not in ALLOWED_TYPES:
            raise HTTPException(415, "Please upload a JPG or PNG photo.")
        data = await file.read()
        if len(data) > MAX_BYTES:
            raise HTTPException(413, "That photo is larger than 8 MB — try a smaller one.")
        try:
            img = Image.open(io.BytesIO(data))
            img.verify()
        except Exception:  # noqa: BLE001
            raise HTTPException(415, "That file doesn't look like a valid image.")
        if not ai.available():
            raise HTTPException(503, "Reading your own photos needs a Gemini API key (GEMINI_API_KEY). "
                                     "You can try a sample notebook right now.")
        dedup_digest = f"upload:{hashlib.sha256(data).hexdigest()}:{language}"
        with _JOBS_LOCK:
            existing_id = _ACTIVE_UPLOADS.get((auth.owner_key(user), dedup_digest))
            existing = JOBS.get(existing_id) if existing_id else None
            if existing is not None and existing.state == "running":
                return existing
        img = Image.open(io.BytesIO(data))
        from PIL import ImageOps
        img = ImageOps.exif_transpose(img).convert("RGB")
        img.thumbnail((1600, 1600))
        buf = io.BytesIO()
        img.save(buf, "PNG")
        image_path = db.put_file(db.UPLOADS / f"{sid}.png", buf.getvalue())
        use_ai = True
    else:
        raise HTTPException(400, "Send a photo or choose a sample.")
    return _launch(auth.owner_key(user), language, image_path, sample_id, use_ai, sid, dedup_digest=dedup_digest)


@app.get("/api/jobs/{job_id}", response_model=JobStatus, tags=["analysis"])
def job_status(job_id: str, request: Request):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(404, "job not found")
    _authorise(JOB_OWNERS.get(job_id, ""), request)
    return job


@app.post("/api/jobs/{job_id}/retry", response_model=JobStatus, tags=["analysis"])
def retry_job(job_id: str, request: Request):
    """Retry a failed analysis job using the already-preserved uploaded image."""
    job = JOBS.get(job_id)
    meta = JOB_META.get(job_id)
    if not job or not meta:
        raise HTTPException(404, "job not found")
    _authorise(JOB_OWNERS.get(job_id, ""), request)
    if job.state == "running":
        return job
    img_path = db.local_file(meta["image_path"]) if meta.get("image_path") else None
    if not img_path or not img_path.exists():
        raise HTTPException(410, "The original photo is no longer available. Please upload it again.")
    new_sid = uuid.uuid4().hex[:12]
    return _launch(meta["owner"], meta["language"], img_path, meta["sample_id"], meta["use_ai"], new_sid,
                   dedup_digest=meta.get("digest"))


# ------------------------------------------------------------------ sessions & tutoring

def _load(sid: str, request: Request) -> dict:
    row = db.get_session(sid)
    if not row:
        raise HTTPException(404, "session not found")
    _authorise(row["student"], request)
    return row


def _advance(row: dict, state: tutor.TutorState, turn: TutorTurn, student_text: Optional[str],
             event: str) -> SessionOut:
    report = MistakeReport(**row["report"])
    turn = _localise(turn, state.language, report)
    hist = row.get("history") or []
    if student_text:
        hist.append({"role": "student", "text": student_text})
    hist.append({"role": "tiko", "text": turn.message, "turn": turn.model_dump()})
    row.update(state=state.to_dict(), history=hist)
    db.save_session({k: row[k] for k in ("id", "student", "created", "question", "problem_type", "status",
                                         "misconception_id", "first_error_index", "demo", "language",
                                         "image_path", "annotated_path", "extraction", "report", "state",
                                         "history")})
    db.log_event(row["id"], row["student"], event, {"verdict": turn.verdict, "phase": turn.phase})
    return _session_out(row, turn)


@app.get("/api/sessions/{sid}", response_model=SessionOut, tags=["tutoring"])
def get_session(sid: str, request: Request):
    return _session_out(_load(sid, request))


@app.post("/api/sessions/{sid}/answer", response_model=SessionOut, tags=["tutoring"])
def submit_answer(sid: str, body: AnswerIn, request: Request):
    """Check a corrected step (or a trap answer) with SymPy and let the tutor react."""
    row = _load(sid, request)
    if row["status"] != "mistake_found":
        raise HTTPException(409, "nothing to correct in this session")
    state = tutor.TutorState.from_dict(row["state"])
    report = MistakeReport(**row["report"])
    q = QUESTION_BY_ID.get(row.get("practice_id") or "")
    checker = (lambda text: pe.check_correction(q, report, text)) if q else None
    turn = tutor.answer(state, report, body.answer, row["problem_type"], checker=checker)
    return _advance(row, state, turn, body.answer, "answer")


@app.post("/api/sessions/{sid}/action", response_model=SessionOut, tags=["tutoring"])
def tutor_action(sid: str, body: ActionIn, request: Request):
    """'hint' = next hint, 'confused' = simpler explanation, 'reveal' = full solution."""
    row = _load(sid, request)
    if row["status"] != "mistake_found":
        raise HTTPException(409, "nothing to tutor in this session")
    state = tutor.TutorState.from_dict(row["state"])
    turn = tutor.action(state, MistakeReport(**row["report"]), body.action)
    label = {"hint": "Can I have another hint?", "confused": "I'm still confused 😕",
             "reveal": "Show me the full solution"}[body.action]
    return _advance(row, state, turn, label, body.action)


@app.post("/api/sessions/{sid}/ask", tags=["tutoring"])
def ask_tiko(sid: str, body: AskIn, request: Request):
    """Contextual doubt panel: knows the question, the steps, the mistake and the hints so far."""
    row = _load(sid, request)
    report = MistakeReport(**row["report"])
    state = tutor.TutorState.from_dict(row["state"])
    wrong = next((s.text for s in report.steps if s.index == report.first_error_index), None)
    ctx = {"question": row["question"], "steps": [s.text for s in report.steps[1:]],
           "first_error_index": report.first_error_index, "wrong_text": wrong,
           "misconception_id": report.misconception_id, "solution": report.solution}
    reply, used_ai = tutor.ask(body.question, ctx, state)
    db.log_event(sid, row["student"], "ask", {"q": body.question, "ai": used_ai})
    return {"reply": reply, "ai": used_ai}


@app.post("/api/sessions/{sid}/clarify", response_model=SessionOut, tags=["analysis"])
def clarify(sid: str, body: ClarifyIn, request: Request):
    """'Did I read this right?' — the student corrects the transcription; analysis re-runs."""
    row = _load(sid, request)
    ex = Extraction(**row["extraction"])
    old = ex.steps
    new_steps = []
    for i, t in enumerate(body.steps):
        bbox = old[i].bbox if i < len(old) else None
        new_steps.append(ExtractedStep(text=t.strip(), bbox=bbox, confidence=1.0, unclear=False))
    ex.steps = [s for s in new_steps if s.text]
    if body.question_expression:
        ex.question_expression = body.question_expression
    ex.source = "student_edit" if ex.source != "typed" else "typed"
    img = db.local_file(row.get("image_path"))
    q = QUESTION_BY_ID.get(row.get("practice_id") or "")
    if q:
        report, annotated = pe.analyse(q, [st.text for st in ex.steps]), None
    else:
        report, annotated = _run_pipeline(sid, ex, img, None)
    state, turn = tutor.start(report, row["language"] or "en")
    turn = _localise(turn, row["language"] or "en", report)
    row.update(extraction=ex.model_dump(), report=report.model_dump(), state=state.to_dict(),
               status=report.status, misconception_id=report.misconception_id,
               first_error_index=report.first_error_index,
               annotated_path=str(annotated) if annotated else None,
               history=[{"role": "tiko", "text": turn.message, "turn": turn.model_dump()}])
    db.save_session({k: row[k] for k in ("id", "student", "created", "question", "problem_type", "status",
                                         "misconception_id", "first_error_index", "demo", "language",
                                         "image_path", "annotated_path", "extraction", "report", "state",
                                         "history")})
    return _session_out(row, turn)


@app.post("/api/sessions/{sid}/language", response_model=SessionOut, tags=["tutoring"])
def set_language(sid: str, body: LanguageIn, request: Request):
    row = _load(sid, request)
    state = tutor.TutorState.from_dict(row["state"])
    state.language = body.language
    row["language"] = body.language
    report = MistakeReport(**row["report"])
    last = (row.get("history") or [{}])[-1].get("turn")
    turn = TutorTurn(**last) if last else tutor.start(report, body.language)[1]
    # re-render the current turn from English templates in the new language
    if report.status == "mistake_found":
        m = get_misconception(report.misconception_id)
        turn.hints = [hg.HintCard(**c) for c in state.cards] if state.cards else turn.hints
        if state.phase == "hinting" and len(row.get("history") or []) == 1:
            turn.message = tutor.MSG["intro"].format(step=report.first_error_index)
        if state.support == "simple":
            turn.visual = hg.visual_payload(m, report)
    turn = _localise(turn, body.language, report)
    row["state"] = state.to_dict()
    hist = row.get("history") or []
    if hist:
        hist[-1]["turn"] = turn.model_dump()
        hist[-1]["text"] = turn.message
    row["history"] = hist
    db.save_session({k: row[k] for k in ("id", "student", "created", "question", "problem_type", "status",
                                         "misconception_id", "first_error_index", "demo", "language",
                                         "image_path", "annotated_path", "extraction", "report", "state",
                                         "history")})
    return _session_out(row, turn)


@app.get("/api/sessions/{sid}/image", tags=["analysis"])
def session_image(sid: str, request: Request):
    row = _load(sid, request)
    p = db.local_file(row.get("image_path"))
    if not p:
        raise HTTPException(404, "no image")
    return FileResponse(p)


@app.get("/api/sessions/{sid}/annotated", tags=["analysis"])
def session_annotated(sid: str, request: Request):
    row = _load(sid, request)
    p = db.local_file(row.get("annotated_path"))
    if not p:
        raise HTTPException(404, "no annotated image")
    return FileResponse(p)


# ------------------------------------------------------------------ samples, practice, analytics

@app.get("/api/health", tags=["meta"])
def health():
    return {"ok": True, "ai_available": ai.available(), "ai_state": _ai_state(), "models": ai._models(),
            "database": db.engine_label()}


def _ai_state() -> str:
    """Student-safe AI status, never global numbers or secrets:
    ok | paused (allowance used up) | off (no key, a revoked key, or no budget configured)."""
    if ai.state() != "ok":
        return "off"
    r = tb.report()
    if r["weekly_used"] >= r["weekly_cap"] or (r["daily_limit"] and r["daily_used"] >= r["daily_limit"]):
        return "paused"
    return "ok"


@app.get("/api/admin/usage", tags=["admin"])
def admin_usage(user: dict = Depends(auth.current_user)):
    """Admin only (ADMIN_EMAILS): weekly budget, 3% cap, usage by model and feature, estimates vs actuals."""
    if not db.is_admin(user):
        raise HTTPException(403, "Admins only.")
    return {**tb.report(), "ai_state": ai.state(), "database": db.engine_label(), "storage": db.storage_report()}


@app.get("/api/samples", tags=["meta"])
def samples():
    return reader.list_samples()


@app.get("/api/samples/{sample_id}/image", tags=["meta"])
def sample_image(sample_id: str):
    p = reader.sample_image_path(sample_id)
    if not p:
        raise HTTPException(404, "sample not found")
    return FileResponse(p)


@app.get("/api/misconceptions", tags=["practice"])
def misconceptions():
    return [{"id": m.id, "name": m.name, "concept": m.concept, "category": m.category, "rule": m.rule,
             "micro_example": m.micro_example, "traps": len(m.traps)} for m in LIBRARY.values()
            if m.id != "invalid_step"]


@app.post("/api/questions/{qid}/attempt", response_model=SessionOut, tags=["challenges"])
def attempt_question(qid: str, body: AttemptIn, user: dict = Depends(auth.current_user)):
    """Submit typed working for a chapter question. SymPy checks every line; the first wrong one goes
    to Red Pen and the adaptive tutor, exactly like an uploaded notebook."""
    q = QUESTION_BY_ID.get(qid)
    if not q:
        raise HTTPException(404, "Question not found.")
    lines = [ln.strip()[:160] for ln in body.lines if ln.strip()]
    if not lines:
        raise HTTPException(400, "Write at least one line of working.")
    return _create_attempt(q, lines, body.language or user["language"] or "en", auth.owner_key(user))


def _create_attempt(q, lines: list[str], language: str, owner: str) -> SessionOut:
    report = pe.analyse(q, lines)
    state, turn = tutor.start(report, language)
    if report.status == "all_correct" and report.note:
        turn.message = report.note
        turn.mood = "encouraging"
    turn = _localise(turn, language, report)
    sid = uuid.uuid4().hex[:12]
    extraction = Extraction(question_text=q.prompt, question_expression=pe.given_line(q), problem_type="solve",
                            variable=q.var, source="typed",
                            steps=[ExtractedStep(text=t, confidence=1.0) for t in lines])
    row = {"id": sid, "student": owner, "created": __import__("time").time(), "question": q.prompt,
           "problem_type": "practice", "status": report.status, "misconception_id": report.misconception_id,
           "first_error_index": report.first_error_index, "demo": 0, "language": language, "image_path": None,
           "annotated_path": None, "extraction": extraction.model_dump(), "report": report.model_dump(),
           "state": state.to_dict(), "history": [{"role": "tiko", "text": turn.message, "turn": turn.model_dump()}],
           "practice_id": q.id, "chapter": q.chapter, "topic": q.topic, "difficulty": q.difficulty}
    db.save_session(row)
    db.log_event(sid, owner, "practice_attempt", {"question": q.id, "status": report.status,
                                                   "misconception": report.misconception_id})
    return _session_out(db.get_session(sid), turn)


# ------------------------------------------------------------------ evaluator-only Student A / B demo
#
# Seekho asks to see one student who understands quickly and one who stays confused.
# This sandbox is separate from real accounts: each evaluator's browser gets a random
# `tb_demo` cookie, and its two demo profiles (demo:<visitor>:a / :b) are only visible
# to that browser. Only the scripted *student inputs* are pre-written in the frontend;
# every tutor reaction runs through the real SymPy checks and adaptive tutor.

def _require_demo() -> None:
    if not _demo_enabled():
        raise HTTPException(404, "not found")


@app.post("/api/demo/{who}/start", response_model=JobStatus, tags=["evaluator demo"])
def demo_start(who: Literal["a", "b"], request: Request, response: Response, language: str = Form("en")):
    """Reset this visitor's Student A or B profile and analyse the demo notebook for them."""
    _require_demo()
    if language not in hg.LANG_NAMES:
        raise HTTPException(400, "unsupported language")
    vid = request.cookies.get(DEMO_COOKIE)
    if not vid or len(vid) > 64:
        vid = secrets.token_urlsafe(18)
        response.set_cookie(DEMO_COOKIE, vid, httponly=True, samesite="lax", secure=auth._cookie_secure(), path="/")
    owner = f"demo:{vid}:{who}"
    db.reset_student(owner)
    sid = uuid.uuid4().hex[:12]
    return _launch(owner, language, _copy_sample(DEMO_SAMPLE, sid), DEMO_SAMPLE, False, sid)


# The chapter-challenge scenario: both demo students submit the same (wrong) working for a
# CBSE Triangles question; only their later moves differ (scripted in frontend/src/lib/demo.ts).
DEMO_CHAPTER_QUESTION = "tr-b-1"
DEMO_CHAPTER_WORKING = ["AD/DB = AE/EC", "1.5/3 = 1/EC", "EC = 3"]


@app.post("/api/demo/{who}/chapter", response_model=SessionOut, tags=["evaluator demo"])
def demo_chapter(who: Literal["a", "b"], request: Request, response: Response, language: str = Form("en")):
    """Reset this visitor's Student A or B profile and submit the demo working for a chapter question."""
    _require_demo()
    if language not in hg.LANG_NAMES:
        raise HTTPException(400, "unsupported language")
    vid = request.cookies.get(DEMO_COOKIE)
    if not vid or len(vid) > 64:
        vid = secrets.token_urlsafe(18)
        response.set_cookie(DEMO_COOKIE, vid, httponly=True, samesite="lax", secure=auth._cookie_secure(), path="/")
    owner = f"demo:{vid}:{who}"
    db.reset_student(owner)
    return _create_attempt(QUESTION_BY_ID[DEMO_CHAPTER_QUESTION], DEMO_CHAPTER_WORKING, language, owner)


@app.get("/api/demo/{who}/progress", tags=["evaluator demo"])
def demo_progress(who: Literal["a", "b"], request: Request):
    _require_demo()
    owner = _demo_owner(request, who)
    data = analytics.summary(owner) if owner else analytics.summary("demo:none")
    data.pop("student", None)
    return data


# ------------------------------------------------------------------ frontend (production build)

DIST = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            raise HTTPException(404, "Not found.")
        f = DIST / path
        if path and f.is_file() and DIST in f.resolve().parents:
            return FileResponse(f)
        return FileResponse(DIST / "index.html")
