"""
hint_generator.py — builds hint cards, visual aids and (optionally) AI-polished,
translated wording.

Content comes from the misconception library (deterministic, reviewable).
Gemini may reword or translate it, but a guard rejects any rewrite that
  * changes or drops a maths expression, or
  * reveals the final answer before the student has earned it.
If the guard rejects the rewrite, the original template is used.
"""
from __future__ import annotations

import re
from typing import Optional

from . import ai
from .misconceptions import Misconception
from .schemas import HintCard, MistakeReport

LEVEL_TITLES = {1: "A small clue", 2: "The big idea", 3: "Try it on different numbers", 4: "Your turn"}

LANG_NAMES = {"en": "English", "hi": "Hindi (Devanagari script)",
              "hinglish": "Hinglish (Hindi in Roman script mixed with English, as Indian teens text)",
              "kn": "Kannada (Kannada script)"}


def hint_card(m: Misconception, level: int, style: str, step_no: int) -> HintCard:
    text = m.hints[style][level - 1].format(step=step_no)
    return HintCard(level=level, title=LEVEL_TITLES[level], text=text, style=style,
                    visual=m.visual if (style == "simple" and level in (2, 3)) else None)


def visual_payload(m: Misconception, report: MistakeReport) -> Optional[dict]:
    """Data for the frontend's visual-learning widgets (balance scale, area model, value table)."""
    ce = report.counterexample
    if m.visual == "balance" and ce and ce.kind == "equation":
        var, val = next(iter(ce.assignment.items()))
        return {"type": "balance", "var": var, "value": val,
                "line": report.previous_text, "left": ce.prev_left, "right": ce.prev_right,
                "balanced": ce.prev_holds,
                "caption": f"Put {var} = {val} into the line before. If the student's step were right, "
                           f"this scale would balance."}
    if m.visual == "area":
        if m.id == "binomial_square":
            return {"type": "area_square", "a": "a", "b": "b",
                    "caption": "A square of side (a + b) is made of a², b² and TWO a×b rectangles."}
        return {"type": "area_rect", "outside": "3", "inside": ["x", "2"],
                "caption": "3 × (x + 2): the outside number covers EVERY part inside."}
    if ce:
        return {"type": "table", "assignment": ce.assignment,
                "rows": [["Line before", ce.prev_left + (f" vs {ce.prev_right}" if ce.prev_right else ""),
                          ce.prev_holds],
                         ["Your line", ce.curr_left + (f" vs {ce.curr_right}" if ce.curr_right else ""),
                          ce.curr_holds]],
                "caption": "Same numbers in, different results out — so the two lines can't both be right."}
    return None


# ------------------------------------------------------------------ AI polish

_MATH_TOKEN = re.compile(r"[0-9a-zA-Z()²³√^+\-−×÷*/=.]*[0-9=²][0-9a-zA-Z()²³√^+\-−×÷*/=.]*")


def _math_tokens(text: str) -> set[str]:
    return {t.strip(".") for t in _MATH_TOKEN.findall(text) if any(c.isdigit() for c in t)}


def reveals_answer(text: str, forbidden: list[str]) -> bool:
    flat = text.replace(" ", "").lower()
    return any(f and f.replace(" ", "").lower() in flat for f in forbidden)


def polish(texts: list[str], language: str, mood_hint: str, forbidden: list[str]) -> tuple[list[str], bool]:
    """Reword/translate tutor text with Gemini. Returns (texts, used_ai)."""
    if not ai.available() or not texts:
        return texts, False
    from pydantic import BaseModel

    class Out(BaseModel):
        items: list[str]

    system = (
        "You are TIKO, a warm, encouraging maths tutor for Indian Class 10 students (age 15-16). "
        f"Rewrite each message in {LANG_NAMES.get(language, 'English')}. Keep it short, friendly and never "
        "shaming. Do NOT add new maths, do NOT solve the problem, and copy every number, variable and "
        "expression EXACTLY as given, using the digits 0-9. Return the same number of items in the same order."
    )
    try:
        out = ai.generate_json([f"Tone: {mood_hint}\nMessages:\n" +
                                "\n".join(f"{i+1}. {t}" for i, t in enumerate(texts))], Out, system, 0.4,
                               feature="tutor_wording", max_output=1500)
    except ai.AIError:
        return texts, False
    if len(out.items) != len(texts):
        return texts, False
    result = []
    for orig, new in zip(texts, out.items):
        if not new.strip():
            result.append(orig)
            continue
        missing = _math_tokens(orig) - _math_tokens(new)
        leaked = reveals_answer(new, forbidden) and not reveals_answer(orig, forbidden)
        result.append(orig if (missing or leaked) else new.strip())
    return result, True
