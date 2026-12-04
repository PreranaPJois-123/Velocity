"""
analytics.py — learning progress computed from real session data.

Everything rewards effort and improvement. There are no leaderboards, and no
student is ever labelled 'weak': concepts are 'Mastered', 'Improving' or
'Needs practice'.
"""
from __future__ import annotations

import datetime as dt
import json
from collections import defaultdict

from . import db
from .curriculum import BY_SLUG, CHAPTERS, practice_link
from .misconceptions import LIBRARY

BADGES = {
    "first_case": ("First Detective Case", "Analysed your first notebook", "search"),
    "perfect_correction": ("Perfect Correction", "Fixed a mistake after just one clue", "sparkles"),
    "never_give_up": ("Never Give Up", "Kept trying after two wrong attempts — and got it", "heart"),
    "trap_dodger": ("Trap Dodger", "Passed a misconception trap on the first go", "shield"),
    "comeback": ("Comeback Kid", "Fell for a trap, then beat the next one", "rotate"),
    "mistake_master": ("Mistake Master", "Corrected 3 mistakes", "award"),
    "algebra_explorer": ("Algebra Explorer", "Met 3 different kinds of mistakes", "compass"),
    "concept_champion": ("Concept Champion", "Mastered 3 different concepts", "trophy"),
    "clean_sheet": ("Clean Sheet", "Submitted a fully correct solution", "check"),
    "polyglot": ("Language Explorer", "Learned in a language other than English", "languages"),
}


def _day(ts: float) -> dt.date:
    return dt.datetime.fromtimestamp(ts).date()


def summary(student: str) -> dict:
    sessions = db.list_sessions(student)
    found = [s for s in sessions if s["status"] == "mistake_found"]
    corrected = [s for s in found if s["state"].get("corrected")]
    mastered = [s for s in found if s["state"].get("mastered")]
    xp = sum(s["state"].get("xp", 0) for s in sessions)

    # misconception profile
    prof: dict[str, dict] = defaultdict(lambda: {"seen": 0, "corrected": 0, "mastered": 0, "struggled": 0})
    for s in found:
        p = prof[s["misconception_id"]]
        st = s["state"]
        p["seen"] += 1
        p["corrected"] += int(bool(st.get("corrected")))
        p["mastered"] += int(bool(st.get("mastered")))
        p["struggled"] += int(st.get("wrong_attempts", 0) > 0 or st.get("traps_failed", 0) > 0)
    profile = []
    for mid, p in prof.items():
        m = LIBRARY.get(mid)
        if p["mastered"] and p["mastered"] == p["seen"]:
            label = "Mastered"
        elif p["corrected"]:
            label = "Improving"
        else:
            label = "Needs practice"
        profile.append({"id": mid, "name": m.name if m else mid, "concept": m.concept if m else "",
                        "label": label, **p, "practice": practice_link(mid),
                        "progress": round(100 * (p["corrected"] + p["mastered"]) / (2 * p["seen"]))})
    profile.sort(key=lambda r: ({"Needs practice": 0, "Improving": 1, "Mastered": 2}[r["label"]], r["name"]))

    # streak + weekly activity
    days = {_day(s["created"]) for s in sessions}
    today = dt.date.today()
    streak = 0
    d = today if today in days else today - dt.timedelta(days=1)
    while d in days:
        streak += 1
        d -= dt.timedelta(days=1)
    weekly = []
    for i in range(6, -1, -1):
        day = today - dt.timedelta(days=i)
        ss = [s for s in sessions if _day(s["created"]) == day]
        weekly.append({"day": day.strftime("%a"), "date": day.isoformat(), "questions": len(ss),
                       "corrected": sum(1 for s in ss if s["state"].get("corrected"))})

    # badges (earned from state + aggregate milestones)
    earned = set()
    for s in sessions:
        earned |= set(s["state"].get("badges", []))
        if s.get("language") and s["language"] != "en":
            earned.add("polyglot")
    if sessions:
        earned.add("first_case")
    if len(corrected) >= 3:
        earned.add("mistake_master")
    if len(prof) >= 3:
        earned.add("algebra_explorer")
    if len({s["misconception_id"] for s in mastered}) >= 3:
        earned.add("concept_champion")
    badges = [{"id": k, "name": v[0], "description": v[1], "icon": v[2], "earned": k in earned}
              for k, v in BADGES.items()]

    recommended = next((p for p in profile if p["label"] != "Mastered"), None)
    # chapters practised in Challenges (CBSE Class 10), from this student's own attempts
    from .practice_api import stats as chapter_stats
    practice = [s for s in sessions if s.get("practice_id")]
    for s in practice:
        s["report"] = json.loads(s["report"]) if isinstance(s.get("report"), str) else (s.get("report") or {})
    chapters = [{"slug": c.slug, "number": c.number, "name": c.name,
                 **chapter_stats([s for s in practice if s["chapter"] == c.slug])}
                for c in CHAPTERS if any(s["chapter"] == c.slug for s in practice)]

    recent = [{"id": s["id"], "question": s["question"], "status": s["status"],
               "chapter": BY_SLUG[s["chapter"]].name if s.get("chapter") in BY_SLUG else None,
               "misconception": LIBRARY[s["misconception_id"]].name if s["misconception_id"] in LIBRARY else None,
               "corrected": bool(s["state"].get("corrected")), "mastered": bool(s["state"].get("mastered")),
               "demo": bool(s["demo"]), "created": s["created"]} for s in sessions[:8]]

    return {
        "student": student,
        "questions_attempted": len(sessions),
        "mistakes_found": len(found),
        "mistakes_corrected": len(corrected),
        "concepts_mastered": len({s["misconception_id"] for s in mastered}),
        "concepts_practising": len([p for p in profile if p["label"] != "Mastered"]),
        "chapters_practised": len(chapters),
        "chapters": chapters,
        "xp": xp,
        "level": xp // 100 + 1,
        "level_progress": xp % 100,
        "streak": streak,
        "weekly": weekly,
        "profile": profile,
        "badges": badges,
        "recent": recent,
        "recommended": ({"id": recommended["id"], "name": recommended["name"], "concept": recommended["concept"],
                         "practice": recommended["practice"]} if recommended else None),
    }


# ------------------------------------------------------------------ Misconception DNA

STRANDS = [
    ("signs", "Signs & negatives", {"sign_error"}),
    ("transposition", "Moving terms (transposition)", {"transposition_sign", "one_side_operation", "inverse_operation"}),
    ("distribution", "Brackets & identities", {"distribution", "binomial_square"}),
    ("factorisation", "Factorisation", {"factorisation", "poly_zeroes_factor", "qe_forming"}),
    ("formula", "Formula & method choice", None),     # every chapter-specific misconception not listed elsewhere
    ("arithmetic", "Arithmetic", {"arithmetic", "rn_prime_factorisation", "rn_hcf_lcm_mixup", "rn_hcf_lcm_product"}),
    ("simplification", "Simplification", {"like_terms", "coefficient_power", "invalid_cancellation", "invalid_step"}),
]


def strand_of(mid: str) -> str:
    for sid, _, members in STRANDS:
        if members and mid in members:
            return sid
    return "formula"


def dna(student: str) -> dict:
    """A learning fingerprint from real sessions only. States describe *right now*, never the student."""
    sessions = db.list_sessions(student)
    found = sorted((s for s in sessions if s["status"] == "mistake_found" and s.get("misconception_id")),
                   key=lambda s: s["created"])
    per: dict[str, dict] = {}
    for s in found:
        mid = s["misconception_id"]
        st = s["state"] or {}
        p = per.setdefault(mid, {"seen": 0, "corrected": 0, "mastered": 0, "first": s["created"], "last": s["created"],
                                 "history": []})
        p["seen"] += 1
        p["corrected"] += int(bool(st.get("corrected")))
        p["mastered"] += int(bool(st.get("mastered")))
        p["last"] = s["created"]
        p["history"].append(1 if st.get("corrected") else 0)

    def state(seen, corrected, mastered, history):
        if not seen:
            return "not_seen"
        if mastered and history[-1] == 1:
            return "mastered"
        if corrected:
            return "improving"
        return "needs_practice"

    strands = []
    for sid, name, _ in STRANDS:
        items = []
        for mid, p in per.items():
            if strand_of(mid) != sid:
                continue
            m = LIBRARY.get(mid)
            items.append({"id": mid, "name": m.name if m else mid, "concept": m.concept if m else "",
                          "seen": p["seen"], "corrected": p["corrected"], "mastered": p["mastered"],
                          "first_seen": p["first"], "last_seen": p["last"], "recent": p["history"][-6:],
                          "state": state(p["seen"], p["corrected"], p["mastered"], p["history"]),
                          "practice": practice_link(mid)})
        seen = sum(i["seen"] for i in items)
        corr = sum(i["corrected"] for i in items)
        mast = sum(1 for i in items if i["state"] == "mastered")
        hist = [h for mid, p in per.items() if strand_of(mid) == sid for h in p["history"]]
        strands.append({"id": sid, "name": name, "occurrences": seen, "corrected": corr,
                        "fix_rate": round(corr / seen * 100) if seen else None,
                        "state": "not_seen" if not seen else "mastered" if mast and mast == len(items) else
                                 "improving" if corr else "needs_practice",
                        "misconceptions": sorted(items, key=lambda i: -i["seen"])})

    # weekly timeline (last 8 ISO weeks): mistakes found vs corrected
    today = dt.date.today()
    monday = today - dt.timedelta(days=today.weekday())
    weeks = []
    for k in range(7, -1, -1):
        start = monday - dt.timedelta(weeks=k)
        wk = [s for s in found if start <= _day(s["created"]) < start + dt.timedelta(days=7)]
        weeks.append({"week": start.isoformat(), "found": len(wk),
                      "corrected": sum(1 for s in wk if (s["state"] or {}).get("corrected"))})

    recurring = sorted(({"id": mid, "name": (LIBRARY[mid].name if mid in LIBRARY else mid), "seen": p["seen"],
                         "strand": strand_of(mid)} for mid, p in per.items() if p["seen"] >= 2), key=lambda r: -r["seen"])
    insights = []
    active = [s for s in strands if s["occurrences"]]
    if active:
        top = max(active, key=lambda s: s["occurrences"])
        insights.append(f"Most of your slips so far are in “{top['name']}” ({top['occurrences']} of {len(found)}).")
        total_corr = sum(s["corrected"] for s in active)
        if total_corr:
            insights.append(f"You corrected {total_corr} of {len(found)} mistakes yourself.")
        improving = [i for s in strands for i in s["misconceptions"] if i["seen"] >= 2 and i["recent"][-1] == 1 and i["recent"][0] == 0]
        if improving:
            insights.append(f"“{improving[0]['name']}” went from a slip to a fix: real progress.")
    return {"sessions": len(sessions), "mistakes": len(found), "strands": strands, "weeks": weeks,
            "recurring": recurring, "insights": insights, "recommended": summary(student).get("recommended")}
