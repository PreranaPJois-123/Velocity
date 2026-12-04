"""
practice_api.py — Challenges: CBSE Class 10 chapters → topics → questions, with real progress.

GET /api/curriculum                      units + 14 chapters + this student's progress in each
GET /api/curriculum/{chapter}            topics, question counts per difficulty, chapter progress
GET /api/curriculum/{chapter}/questions  ?topic=&difficulty=  questions (no answers) + the student's status
GET /api/questions/{qid}                 one question (no answer)
(POST /api/questions/{qid}/attempt lives in main.py — it creates a tutoring session.)

Progress is computed only from this student's own attempts; a new student sees zeros.
"""
from __future__ import annotations

import json
from collections import defaultdict
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from . import auth, db
from . import chapter_misconceptions  # noqa: F401  (registers chapter misconceptions in LIBRARY)
from .curriculum import BY_SLUG, CHAPTERS, DIFFICULTIES, UNITS, topic_name
from .misconceptions import LIBRARY
from .practice_engine import Question
from .question_bank import BY_ID, QUESTIONS, for_chapter

router = APIRouter(prefix="/api", tags=["challenges"])


def is_complete(s: dict) -> bool:
    """A question attempt counts as completed when the final answer was reached with every line
    correct, or when the student corrected the first mistake with TIKO."""
    rep = s.get("report") or {}
    return bool((s["status"] == "all_correct" and not rep.get("note")) or (s.get("state") or {}).get("corrected"))


def _attempts(owner: str) -> list[dict]:
    out = []
    for s in db.list_sessions(owner):
        if s.get("practice_id"):
            s["report"] = json.loads(s["report"]) if isinstance(s.get("report"), str) else (s.get("report") or {})
            out.append(s)
    return out


def stats(sessions: list[dict]) -> dict:
    qids = {s["practice_id"] for s in sessions}
    done = {s["practice_id"] for s in sessions if is_complete(s)}
    found = [s for s in sessions if s["status"] == "mistake_found"]
    clean = [s for s in sessions if s["status"] == "all_correct" and not (s.get("report") or {}).get("note")]
    judged = [s for s in sessions if s["status"] == "mistake_found" or s in clean]
    return {
        "questions_attempted": len(qids),
        "questions_completed": len(done),
        "topics_practised": len({s["topic"] for s in sessions}),
        "mistakes_identified": len(found),
        "mistakes_corrected": sum(1 for s in found if (s.get("state") or {}).get("corrected")),
        "concepts_mastered": len({s["misconception_id"] for s in found if (s.get("state") or {}).get("mastered")}),
        "accuracy": round(100 * len(clean) / len(judged)) if judged else None,
        "last_practised": max((s["updated"] for s in sessions), default=None),
    }


def question_out(q: Question, sessions: Optional[list[dict]] = None) -> dict:
    mine = [s for s in (sessions or []) if s["practice_id"] == q.id]
    status = "completed" if any(is_complete(s) for s in mine) else ("attempted" if mine else "new")
    last = max(mine, key=lambda s: s["updated"]) if mine else None
    return {"id": q.id, "chapter": q.chapter, "topic": q.topic, "topic_name": topic_name(q.chapter, q.topic),
            "difficulty": q.difficulty, "difficulty_name": DIFFICULTIES[q.difficulty], "prompt": q.prompt,
            "names": list(q.names), "table": q.table, "kind": q.kind, "var": q.var if q.kind == "solve" else None,
            "steps_expected": len(q.solution), "status": status, "attempts": len(mine),
            "last_session": last["id"] if last else None,
            "misconception": LIBRARY[q.misconception].name if q.misconception in LIBRARY else None}


def _chapter_card(c, by_chapter: dict) -> dict:
    qs = for_chapter(c.slug)
    return {"number": c.number, "slug": c.slug, "name": c.name, "unit": c.unit, "description": c.description,
            "topics": [{"id": t.id, "name": t.name} for t in c.topics], "question_count": len(qs),
            "progress": stats(by_chapter.get(c.slug, []))}


@router.get("/curriculum")
def curriculum(user: dict = Depends(auth.current_user)):
    by_chapter = defaultdict(list)
    for s in _attempts(auth.owner_key(user)):
        by_chapter[s["chapter"]].append(s)
    units = [{"number": n, "name": name, "chapters": [_chapter_card(c, by_chapter) for c in CHAPTERS if c.unit == n]}
             for n, name in UNITS.items()]
    allsess = [s for v in by_chapter.values() for s in v]
    return {"board": "CBSE", "class": 10, "subject": "Mathematics", "syllabus": "2026–27",
            "units": units, "difficulties": DIFFICULTIES, "total_questions": len(QUESTIONS),
            "overall": {**stats(allsess), "chapters_attempted": len(by_chapter)}}


def _chapter(slug: str):
    c = BY_SLUG.get(slug)
    if not c:
        raise HTTPException(404, "Chapter not found.")
    return c


@router.get("/curriculum/{slug}")
def chapter(slug: str, user: dict = Depends(auth.current_user)):
    c = _chapter(slug)
    sessions = [s for s in _attempts(auth.owner_key(user)) if s["chapter"] == slug]
    topics = []
    for t in c.topics:
        qs = for_chapter(slug, t.id)
        ts = [s for s in sessions if s["topic"] == t.id]
        topics.append({"id": t.id, "name": t.name, "summary": t.summary, "question_count": len(qs),
                       "by_difficulty": {d: sum(1 for q in qs if q.difficulty == d) for d in DIFFICULTIES},
                       "progress": stats(ts)})
    mis = [{"id": m.id, "name": m.name, "topic": m.topic, "topic_name": topic_name(slug, m.topic), "rule": m.rule}
           for m in LIBRARY.values() if m.chapter == slug]
    return {"number": c.number, "slug": c.slug, "name": c.name, "unit": c.unit, "unit_name": UNITS[c.unit],
            "description": c.description, "topics": topics, "misconceptions": mis,
            "proof_only": list(c.proof_only), "not_in_syllabus": list(c.not_in_syllabus),
            "difficulties": DIFFICULTIES, "progress": stats(sessions),
            "recent": [{"session_id": s["id"], "question_id": s["practice_id"], "status": s["status"],
                        "completed": is_complete(s), "updated": s["updated"],
                        "misconception": LIBRARY[s["misconception_id"]].name if s["misconception_id"] in LIBRARY else None}
                       for s in sorted(sessions, key=lambda s: -s["updated"])[:5]]}


@router.get("/curriculum/{slug}/questions")
def chapter_questions(slug: str, topic: Optional[str] = None, difficulty: Optional[str] = None,
                      user: dict = Depends(auth.current_user)):
    c = _chapter(slug)
    if topic and topic not in {t.id for t in c.topics}:
        raise HTTPException(404, "That topic isn't part of this chapter.")
    if difficulty and difficulty not in DIFFICULTIES:
        raise HTTPException(400, "Unknown difficulty.")
    sessions = [s for s in _attempts(auth.owner_key(user)) if s["chapter"] == slug]
    order = list(DIFFICULTIES)
    qs = sorted(for_chapter(slug, topic, difficulty), key=lambda q: (order.index(q.difficulty), q.id))
    return {"chapter": slug, "topic": topic, "difficulty": difficulty, "source": "curated",
            "questions": [question_out(q, sessions) for q in qs]}


@router.get("/questions/{qid}")
def question(qid: str, user: dict = Depends(auth.current_user)):
    q = BY_ID.get(qid)
    if not q:
        raise HTTPException(404, "Question not found.")
    c = BY_SLUG[q.chapter]
    sessions = [s for s in _attempts(auth.owner_key(user)) if s["practice_id"] == qid]
    return {**question_out(q, sessions), "chapter_name": c.name, "chapter_number": c.number,
            "unit_name": UNITS[c.unit], "source": "curated"}
