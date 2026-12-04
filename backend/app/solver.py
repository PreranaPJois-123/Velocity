"""
solver.py — AI Solver: a student gives a question (typed, photo, screenshot or PDF worksheet);
Velocity explains a full solution in three modes:

  guide   one hint at a time, adapting to the student's replies (never the whole answer)
  steps   the complete worked solution: rule, reason, substitution, result
  answer  the final answer with a short verification

Reliability: Gemini writes the explanation, but it is never trusted for the maths.
SymPy independently solves the equations Gemini extracted and checks each answer by
substitution. If the two disagree, SymPy's result is shown and the disagreement is flagged.
Questions SymPy cannot check (proofs, constructions, word-only reasoning) are labelled
"not machine-verified" — never presented as verified.
"""
from __future__ import annotations

import io
import json
import logging
import re
import time
import uuid
from typing import Literal, Optional

import sympy as sp
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from . import ai, auth, db
from . import hint_generator as hg
from . import math_validator as mv

log = logging.getLogger("velocity.solver")
router = APIRouter(prefix="/api/solver", tags=["ai solver"])

MAX_IMAGE = 8 * 1024 * 1024
MAX_PDF = 10 * 1024 * 1024
IMAGE_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}


# ------------------------------------------------------------------ AI schemas

class _ReadQ(BaseModel):
    text: str
    unclear: bool = False


class _Read(BaseModel):
    readable: bool
    questions: list[_ReadQ] = Field(default_factory=list)
    note: str = ""


class SolveStep(BaseModel):
    title: str
    work: str
    rule: str = ""
    why: str


class SolverOut(BaseModel):
    question: str
    topic: str = ""
    supported: bool = True
    unsupported_reason: str = ""
    needs_clarification: bool = False
    clarification: str = ""
    steps: list[SolveStep] = Field(default_factory=list)
    final_answer: str = ""
    answers: list[str] = Field(default_factory=list)
    check_kind: str = "none"        # equation | system | expression | none
    equations: list[str] = Field(default_factory=list)
    expression: str = ""
    expected_value: str = ""


class _Guide(BaseModel):
    message: str
    mood: str = "explaining"
    student_on_track: bool = False
    finished: bool = False


READ_SYSTEM = """You read maths questions for CBSE Class 10 students from photos, screenshots or worksheets.
Return every distinct question you can read, exactly as written (keep numbers and symbols; write powers with ^).
Set readable=false if no maths question is legible. Mark a question unclear=true if any symbol is uncertain.
Do not solve anything."""

SOLVE_SYSTEM = """You are TIKO, a patient maths teacher for CBSE Class 10 students in India.
Solve the question and explain it so a 15-year-old can follow.

RULES
- If the question is ambiguous or a symbol is uncertain, set needs_clarification=true and ask ONE short question in clarification. Do not guess.
- If it is not a Class 10 style maths question you can solve, set supported=false and say why in unsupported_reason.
- steps: every important step. title (short), work (the maths line, plain text, ^ for powers, sqrt()),
  rule (formula/property used, e.g. "Distributive property"), why (one or two simple sentences: why this step is needed).
- Show substitutions and intermediate results explicitly. Handle all valid roots.
- final_answer: one clear sentence. answers: each answer as "x = value" (one per root/variable), or the final value.
- For machine checking, also give:
  check_kind = "equation" (one equation in one unknown), "system" (simultaneous equations),
  "expression" (simplify/evaluate: put the original in expression and the result in expected_value), or "none" (proofs, constructions, word reasoning).
  equations: the equation(s) that the question reduces to, in plain form like 2*(x+3)=14 or x^2-5*x+6=0.
- Never invent data that is not in the question.
- {detail}
- Write the explanations (titles, why, final_answer) in {language}; keep maths in standard notation."""

GUIDE_SYSTEM = """You are TIKO, a Socratic maths tutor for a CBSE Class 10 student. You know the full solution (below),
but you must NOT reveal the final answer or do the whole solution for the student.
- Give exactly ONE hint or one guiding question per turn. {hint_size}
- Look at the student's latest reply. If it is right, say so briefly and move to the next idea, and make the next step a little more demanding.
  If it is wrong, explain the specific mistake kindly, then give a smaller hint, using simpler numbers or a tiny example if useful.
- If the student repeats the same mistake, name the misconception (e.g. "sign change when moving a term") and explain why it happens.
- VERIFIED CHECK tells you whether the student's proposed final answer is mathematically correct (checked by SymPy). Trust it over your own judgement.
- When the student has reached the correct final answer, congratulate them and set finished=true.
- mood: one of thinking, explaining, encouraging, celebrating, try_again.
- Keep it under 90 words. Write in {language}."""

DETAIL = {"brief": "Keep explanations very short: one sentence per step.",
          "standard": "Use short, clear explanations.",
          "detailed": "Explain each step thoroughly, with the reason behind every operation."}


# ------------------------------------------------------------------ SymPy verification

_ANS = re.compile(r"([a-zA-Z])\s*=\s*([^,;=]+)")


def _parse_value(text: str) -> Optional[sp.Expr]:
    try:
        return mv.parse_step(text.strip().rstrip("."), "expression").lhs
    except Exception:  # noqa: BLE001
        return None


def _same(a: sp.Expr, b: sp.Expr) -> bool:
    try:
        return sp.simplify(a - b) == 0
    except Exception:  # noqa: BLE001
        return False


def verify(sol: SolverOut) -> dict:
    """Independent SymPy check. Never raises; returns status verified | corrected | unverified."""
    out = {"status": "unverified", "method": None, "sympy_answers": [], "checks": [], "note": ""}
    try:
        if sol.check_kind in ("equation", "system") and sol.equations:
            eqs = [mv.parse_step(e, "equation") for e in sol.equations[:3]]
            syms = sorted({s for e in eqs for s in e.symbols}, key=str)
            if not syms:
                out["note"] = "No unknown to solve for."
                return out
            if len(eqs) == 1 and len(syms) == 1:
                x = syms[0]
                roots = sp.solveset(sp.Eq(eqs[0].lhs, eqs[0].rhs), x, domain=sp.S.Reals)
                if not isinstance(roots, sp.FiniteSet):
                    out["note"] = "SymPy found infinitely many or non-listable solutions."
                    return out
                sols = [{x: r} for r in sorted(roots, key=lambda r: float(sp.N(r)))]
            else:
                found = sp.solve([sp.Eq(e.lhs, e.rhs) for e in eqs], syms, dict=True)
                sols = [s for s in found if all(v.is_real is not False for v in s.values())]
            out["method"] = "SymPy solved the equation" + ("s" if len(eqs) > 1 else "")
            out["sympy_answers"] = [", ".join(f"{k} = {mv.fmt(v)}" for k, v in s.items()) for s in sols] or ["no real solution"]
            # substitution check of every SymPy root in every original equation
            for s in sols:
                for e in eqs:
                    l, r = sp.simplify(e.lhs.subs(s)), sp.simplify(e.rhs.subs(s))
                    out["checks"].append({"assignment": ", ".join(f"{k} = {mv.fmt(v)}" for k, v in s.items()),
                                          "equation": e.pretty(), "left": mv.fmt(l), "right": mv.fmt(r),
                                          "holds": bool(_same(l, r))})
            # compare with the AI's answers
            ai_vals: dict[str, list[sp.Expr]] = {}
            for a in sol.answers:
                for name, val in _ANS.findall(a):
                    v = _parse_value(val)
                    if v is not None:
                        ai_vals.setdefault(name, []).append(v)
            sym_vals: dict[str, list[sp.Expr]] = {}
            for s in sols:
                for k, v in s.items():
                    sym_vals.setdefault(str(k), []).append(v)
            agree = bool(ai_vals) and set(ai_vals) == set(sym_vals) and all(
                len(ai_vals[k]) == len(sym_vals[k]) and all(any(_same(a, b) for b in sym_vals[k]) for a in ai_vals[k])
                for k in ai_vals)
            if not sols and not ai_vals:
                agree = True
            out["status"] = "verified" if agree else "corrected"
            if not agree:
                out["note"] = ("TIKO's written answer did not match SymPy's exact result, so SymPy's answer is shown. "
                               "Read the steps with care.")
            return out
        if sol.check_kind == "expression" and sol.expression and sol.expected_value:
            a, b = _parse_value(sol.expression), _parse_value(sol.expected_value)
            if a is None or b is None:
                out["note"] = "SymPy could not read the expression."
                return out
            ok = _same(a, b)
            out.update(method="SymPy compared the original and the final expression",
                       sympy_answers=[mv.fmt(sp.simplify(a))],
                       checks=[{"assignment": "", "equation": f"{mv.fmt(a)} = {mv.fmt(b)}", "left": mv.fmt(sp.simplify(a)),
                                "right": mv.fmt(sp.simplify(b)), "holds": ok}],
                       status="verified" if ok else "corrected",
                       note="" if ok else "TIKO's result did not simplify to the original, so SymPy's simplification is shown.")
            return out
        out["note"] = "This kind of question (proof, construction or word reasoning) can't be machine-checked."
    except Exception as exc:  # noqa: BLE001
        log.info("verification skipped: %s", exc)
        out["note"] = "SymPy could not check this question automatically."
    return out


def check_student_answer(text: str, verification: dict) -> Optional[bool]:
    """Is the student's proposed final answer correct? None if it isn't an answer we can check."""
    if verification.get("status") not in ("verified", "corrected") or not verification.get("sympy_answers"):
        return None
    pairs = _ANS.findall(text)
    if not pairs:
        return None
    truth: dict[str, list[sp.Expr]] = {}
    for line in verification["sympy_answers"]:
        for name, val in _ANS.findall(line):
            v = _parse_value(val)
            if v is not None:
                truth.setdefault(name, []).append(v)
    if not truth:
        return None
    for name, val in pairs:
        v = _parse_value(val)
        if v is None or name not in truth or not any(_same(v, t) for t in truth[name]):
            return False
    return True


# ------------------------------------------------------------------ storage

def _save(sid: str, **f) -> None:
    f["updated"] = time.time()
    for k in ("solution", "verification", "guide"):
        if k in f and not isinstance(f[k], str):
            f[k] = json.dumps(f[k])
    with db.connect() as con:
        con.execute(f"UPDATE solver_sessions SET {', '.join(f'{k}=?' for k in f)} WHERE id=?", [*f.values(), sid])


def _get(sid: str, user: dict) -> dict:
    with db.connect() as con:
        r = con.execute("SELECT * FROM solver_sessions WHERE id=?", (sid,)).fetchone()
    if not r or r["owner"] != auth.owner_key(user):
        raise HTTPException(404, "Solver session not found.")
    d = dict(r)
    for k in ("solution", "verification", "guide"):
        d[k] = json.loads(d[k]) if d[k] else None
    d["guide"] = d["guide"] or []
    return d


def _out(d: dict) -> dict:
    st = d["solution"] or {}
    return {"id": d["id"], "source": d["source"], "question": d["question"], "stage": st.get("stage", "new"),
            "choices": st.get("choices", []), "error": st.get("error"), "result": st.get("result"),
            "verification": d["verification"], "guide": d["guide"], "created": d["created"]}


def _ai_http(exc: Exception) -> HTTPException:
    if isinstance(exc, ai.BudgetError):
        return HTTPException(429, str(exc))
    return HTTPException(503, "TIKO's AI is busy right now. Please try again in a minute.")


# ------------------------------------------------------------------ pipeline

def _read_questions(source: str, data: bytes, mime: str) -> list[_ReadQ]:
    from google.genai import types
    if source == "pdf":
        from pypdf import PdfReader
        try:
            reader = PdfReader(io.BytesIO(data))
            if reader.is_encrypted and not reader.decrypt(""):
                raise HTTPException(400, "This PDF is password-protected.")
            text = "\n".join((p.extract_text() or "") for p in reader.pages[:6]).strip()
        except HTTPException:
            raise
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(400, "That PDF couldn't be opened.") from exc
        parts = [f"WORKSHEET TEXT:\n{text[:12000]}"] if len(text) > 30 else \
            [types.Part.from_bytes(data=data, mime_type="application/pdf"), "List the maths questions in this worksheet."]
    else:
        from .handwriting_reader import prepare_image
        try:
            jpeg, _, _ = prepare_image(data)
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(400, "That image couldn't be opened. Try a JPG or PNG photo.") from exc
        parts = [types.Part.from_bytes(data=jpeg, mime_type="image/jpeg"), "List the maths questions in this image."]
    read: _Read = ai.generate_json(parts, _Read, READ_SYSTEM, feature="solver_read", max_output=2000)
    qs = [q for q in read.questions if q.text.strip()][:12]
    if not read.readable or not qs:
        raise HTTPException(422, "TIKO couldn't find a readable maths question there. Try a clearer, closer photo, or type it.")
    return qs


def _solve(d: dict, user: dict) -> dict:
    prefs = db.user_prefs(user)
    system = SOLVE_SYSTEM.format(detail=DETAIL[prefs["detail"]], language=hg.LANG_NAMES.get(user["language"], "English"))
    sol: SolverOut = ai.generate_json([f"QUESTION:\n{d['question']}"], SolverOut, system, temperature=0.1,
                                      feature="solver_solve", max_output=6000)
    result = sol.model_dump()
    ver = verify(sol) if sol.supported and not sol.needs_clarification else {"status": "unverified", "checks": [], "sympy_answers": [], "method": None, "note": ""}
    _save(d["id"], solution={"stage": "solved", "result": result}, verification=ver)
    d.update(solution={"stage": "solved", "result": result}, verification=ver)
    return d


def _new(owner: str, source: str, question: str, stage: dict) -> dict:
    sid, now = uuid.uuid4().hex[:14], time.time()
    with db.connect() as con:
        con.execute("INSERT INTO solver_sessions (id, owner, source, question, solution, guide, created, updated) "
                    "VALUES (?,?,?,?,?,?,?,?)", (sid, owner, source, question, json.dumps(stage), "[]", now, now))
    return {"id": sid, "owner": owner, "source": source, "question": question, "solution": stage,
            "verification": None, "guide": [], "created": now}


# ------------------------------------------------------------------ routes

class ChooseIn(BaseModel):
    index: int = Field(ge=0, le=20)
    edited: Optional[str] = Field(None, max_length=1500)


class GuideIn(BaseModel):
    message: str = Field("", max_length=600)


@router.get("")
def history(user: dict = Depends(auth.current_user)):
    with db.connect() as con:
        rows = con.execute("SELECT id, source, question, solution, verification, created FROM solver_sessions "
                           "WHERE owner=? ORDER BY created DESC LIMIT 30", (auth.owner_key(user),)).fetchall()
    out = []
    for r in rows:
        st = json.loads(r["solution"] or "{}")
        ver = json.loads(r["verification"] or "null")
        out.append({"id": r["id"], "source": r["source"], "question": r["question"], "stage": st.get("stage"),
                    "verified": (ver or {}).get("status"), "created": r["created"]})
    return {"sessions": out, "ai_available": ai.available()}


@router.post("", status_code=201)
async def create(text: Optional[str] = Form(None), file: Optional[UploadFile] = File(None),
                 user: dict = Depends(auth.current_user)):
    """Start from typed text, or a photo / screenshot / PDF worksheet. Solves straight away when there's one question."""
    owner = auth.owner_key(user)
    if not ai.available():
        raise HTTPException(503, "The AI Solver needs Velocity's AI, which isn't available on this server right now.")
    if file is not None and file.filename:
        mime = (file.content_type or "").lower()
        is_pdf = mime == "application/pdf" or file.filename.lower().endswith(".pdf")
        if not is_pdf and mime not in IMAGE_TYPES:
            raise HTTPException(415, "Upload a photo (JPG, PNG, WEBP) or a PDF worksheet.")
        data = await file.read((MAX_PDF if is_pdf else MAX_IMAGE) + 1)
        if len(data) > (MAX_PDF if is_pdf else MAX_IMAGE):
            raise HTTPException(413, "That file is too large (photos up to 8 MB, PDFs up to 10 MB).")
        if not data:
            raise HTTPException(400, "That file is empty.")
        if is_pdf and not data.lstrip()[:5].startswith(b"%PDF-"):
            raise HTTPException(400, "That file isn't a valid PDF.")
        source = "pdf" if is_pdf else "image"
        try:
            qs = _read_questions(source, data, mime)
        except ai.AIError as exc:
            raise _ai_http(exc) from exc
        if len(qs) > 1 or qs[0].unclear:
            d = _new(owner, source, qs[0].text, {"stage": "choose", "choices": [{"text": q.text, "unclear": q.unclear} for q in qs]})
            return _out(d)
        question = qs[0].text.strip()
    else:
        question = (text or "").strip()
        if len(question) < 3:
            raise HTTPException(400, "Type a maths question, or upload a photo or PDF.")
        if len(question) > 1500:
            raise HTTPException(400, "That question is too long (1500 characters max).")
        source = "text"
    d = _new(owner, source, question, {"stage": "reading"})
    try:
        d = _solve(d, user)
    except ai.AIError as exc:
        _save(d["id"], solution={"stage": "failed", "error": str(exc) if isinstance(exc, ai.BudgetError) else
                                 "TIKO's AI was busy, so the solution couldn't be written. Try again."})
        raise _ai_http(exc) from exc
    return _out(d)


@router.get("/{sid}")
def get(sid: str, user: dict = Depends(auth.current_user)):
    return _out(_get(sid, user))


@router.post("/{sid}/choose")
def choose(sid: str, body: ChooseIn, user: dict = Depends(auth.current_user)):
    """Pick one of the questions found on the page (optionally correcting how it was read), then solve it."""
    d = _get(sid, user)
    choices = (d["solution"] or {}).get("choices", [])
    if not choices or body.index >= len(choices):
        raise HTTPException(400, "Pick one of the questions TIKO found.")
    q = (body.edited or choices[body.index]["text"]).strip()
    if len(q) < 3:
        raise HTTPException(400, "The question is empty.")
    with db.connect() as con:
        con.execute("UPDATE solver_sessions SET question=?, guide='[]' WHERE id=?", (q, sid))
    d["question"], d["guide"] = q, []
    try:
        d = _solve(d, user)
    except ai.AIError as exc:
        raise _ai_http(exc) from exc
    return _out(d)


@router.post("/{sid}/retry")
def retry(sid: str, user: dict = Depends(auth.current_user)):
    d = _get(sid, user)
    try:
        d = _solve(d, user)
    except ai.AIError as exc:
        raise _ai_http(exc) from exc
    return _out(d)


@router.post("/{sid}/guide")
def guide(sid: str, body: GuideIn, user: dict = Depends(auth.current_user)):
    """Guide Me: one adaptive hint per turn. The student's proposed answers are checked by SymPy."""
    d = _get(sid, user)
    res = (d["solution"] or {}).get("result")
    if not res:
        raise HTTPException(409, "This question hasn't been solved yet.")
    msg = body.message.strip()
    verdict = check_student_answer(msg, d["verification"] or {}) if msg else None
    history = d["guide"][-10:]
    prefs = db.user_prefs(user)
    system = GUIDE_SYSTEM.format(
        hint_size="Make hints very small: one tiny idea at a time." if prefs["hint_size"] == "small" else "Hints can cover one full step.",
        language=hg.LANG_NAMES.get(user["language"], "English"))
    steps = "\n".join(f"{i + 1}. {s['work']}  ({s['rule']})" for i, s in enumerate(res["steps"]))
    convo = "\n".join(f"{'Student' if t['role'] == 'student' else 'TIKO'}: {t['text']}" for t in history)
    prompt = (f"QUESTION: {d['question']}\nFULL SOLUTION (secret):\n{steps}\nFINAL ANSWER (secret): {res['final_answer']}\n\n"
              f"CONVERSATION SO FAR:\n{convo or '(none yet — give the first hint)'}\n\n"
              f"STUDENT NOW SAYS: {msg or '(starting — ask what they would do first)'}\n"
              f"VERIFIED CHECK: {'the proposed final answer is CORRECT' if verdict else 'the proposed final answer is WRONG' if verdict is False else 'no final answer proposed'}")
    try:
        g: _Guide = ai.generate_json([prompt], _Guide, system, temperature=0.3, feature="solver_guide",
                                     max_output=700, cache=False)
    except ai.AIError as exc:
        raise _ai_http(exc) from exc
    finished = bool(verdict) or (g.finished and verdict is not False)
    turns = d["guide"] + ([{"role": "student", "text": msg, "verdict": verdict}] if msg else []) + \
        [{"role": "tiko", "text": g.message, "mood": "celebrating" if verdict else g.mood, "finished": finished}]
    _save(sid, guide=turns[-40:])
    d["guide"] = turns[-40:]
    return _out(d)


@router.delete("/{sid}")
def delete(sid: str, user: dict = Depends(auth.current_user)):
    _get(sid, user)
    with db.connect() as con:
        con.execute("DELETE FROM solver_sessions WHERE id=?", (sid,))
    return {"ok": True}


Mode = Literal["guide", "steps", "answer"]
