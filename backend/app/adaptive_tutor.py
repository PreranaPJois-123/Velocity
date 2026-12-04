"""
adaptive_tutor.py — the tutoring state machine.

                 ┌──────── hint / "I'm confused" ────────┐
                 ▼                                       │
  DIAGNOSED → HINTING ──answer──► verify with SymPy ─────┤ wrong: same misconception?
                                     │ correct             │   → support drops to "simple",
                                     ▼                     │     visual aid unlocks, next hint
                                   TRAP ──answer──► check  │
                                     │  pass     │ fell into the same trap
                                     ▼           └──► simpler worked example + a NEW trap
                                  MASTERED ──► full solution unlocked

The two demo students (quick vs. confused) are NOT two scripts: both go through
this same machine. What differs is only what the student types, and the machine
reacts to that evidence.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Optional

import sympy as sp

from . import ai, hint_generator as hg
from . import math_validator as mv
from .mistake_detector import classify
from .misconceptions import Misconception, Trap, get as get_misconception
from .schemas import HintCard, MistakeReport, TrapOut, TutorTurn


@dataclass
class TutorState:
    phase: str = "hinting"
    hint_level: int = 1
    support: str = "standard"
    wrong_attempts: int = 0
    same_mistake: int = 0
    confused: int = 0
    trap_index: int = 0
    traps_failed: int = 0
    trap_first_try: Optional[bool] = None
    corrected: bool = False
    mastered: bool = False
    revealed: bool = False
    hints_seen: int = 1
    xp: int = 0
    badges: list = field(default_factory=list)
    cards: list = field(default_factory=list)   # HintCard dicts unlocked so far
    language: str = "en"

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, d: dict) -> "TutorState":
        return cls(**d)


# --------------------------------------------------------------- messages

MSG = {
    "intro": "Oops! TIKO found a tiny mistake in step {step}. No worries — let's test your idea together!",
    "hint": "Here's another clue. Take your time.",
    "confused": "That's okay! Let's break it into smaller steps.",
    "same_mistake": "Hmm, that's the same move as before. Let's look at it a different way.",
    "different_mistake": "Good try! That fixed one thing, but something else changed. Let's check it with numbers.",
    "unreadable": "TIKO couldn't read that. Try writing it like: 2x = 15 - 5",
    "no_change": "That's the line before, copied. Now do the next move yourself!",
    "correct_fast": "Brilliant! You discovered the mistake yourself! 🎉 Now, one quick challenge to make sure it sticks.",
    "correct": "You did it! That step is correct now. Let's lock it in with one quick challenge.",
    "trap_passed_fast": "Perfect! You didn't fall for the trap. Concept mastered!",
    "trap_passed": "YES! You spotted the trap this time. That's real understanding — concept mastered!",
    "trap_fell": "Careful — that's the same trap again! Let's look at a tiny example first, then try a new one.",
    "trap_other": "Close! Your method looks different from the trap — re-check the arithmetic and try again.",
    "revealed": "Here's the full solution. Compare it with your notebook line by line.",
    "all_correct": "Wow — every step checks out! TIKO couldn't find a single mistake. 🌟",
}


def _ensure_card(state: TutorState, m: Misconception, level: int, step_no: int) -> None:
    card = hg.hint_card(m, level, state.support, step_no).model_dump()
    # replace an earlier card of the same level if the student now needs the simpler version
    state.cards = [c for c in state.cards if c["level"] != level] + [card]
    state.cards.sort(key=lambda c: c["level"])


def _turn(state: TutorState, mood: str, msg_key_or_text: str, report: MistakeReport, m: Misconception,
          verdict=None, xp=0, badges=None, trap: Optional[Trap] = None, solution=None, **fmt) -> TutorTurn:
    message = MSG.get(msg_key_or_text, msg_key_or_text).format(step=report.first_error_index, **fmt)
    show_visual = state.support == "simple"
    return TutorTurn(
        phase=state.phase, mood=mood, message=message, verdict=verdict,
        hints=[HintCard(**c) for c in state.cards],
        trap=TrapOut(prompt=trap.prompt, number=state.trap_index + 1) if trap else None,
        visual=hg.visual_payload(m, report) if show_visual else None,
        xp_gained=xp, badges=badges or [], solution=solution, support_level=state.support,
    )


def _current_trap(m: Misconception, state: TutorState) -> Trap:
    return m.traps[state.trap_index % len(m.traps)] if m.traps else Trap("Solve: x + 4 = 9", "5", "13", "solve")


# --------------------------------------------------------------- entry points

def start(report: MistakeReport, language: str = "en") -> tuple[TutorState, TutorTurn]:
    if report.status == "all_correct":
        st = TutorState(phase="all_correct", corrected=True, mastered=False, xp=25, language=language)
        st.badges = ["clean_sheet"]
        msg = report.note or (
            "Great! You split the equation into alternative cases and every branch checks out! 🌟"
            if report.branch_groups else MSG["all_correct"]
        )
        return st, TutorTurn(phase="all_correct", mood="celebrating", message=msg,
                             xp_gained=25, badges=["clean_sheet"], solution=report.solution)
    if report.status == "needs_clarification":
        st = TutorState(phase="clarify", language=language)
        return st, TutorTurn(phase="clarify", mood="confused", message=report.clarification or "")
    m = get_misconception(report.misconception_id)
    st = TutorState(language=language)
    _ensure_card(st, m, 1, report.first_error_index)
    return st, _turn(st, "mistake", "intro", report, m)


def action(state: TutorState, report: MistakeReport, kind: str) -> TutorTurn:
    m = get_misconception(report.misconception_id)
    if kind == "reveal":
        state.revealed = True
        state.phase = "revealed"
        return _turn(state, "explaining", "revealed", report, m, solution=report.solution)
    if kind == "confused":
        state.confused += 1
        state.support = "simple"
        # re-issue the current level in simple form, then unlock the next one
        _ensure_card(state, m, state.hint_level, report.first_error_index)
        state.hint_level = min(4, state.hint_level + 1)
        _ensure_card(state, m, state.hint_level, report.first_error_index)
        state.hints_seen = max(state.hints_seen, state.hint_level)
        return _turn(state, "encouraging", "confused", report, m,
                     trap=_current_trap(m, state) if state.phase == "trap" else None)
    # "hint"
    state.hint_level = min(4, state.hint_level + 1)
    state.hints_seen = max(state.hints_seen, state.hint_level)
    _ensure_card(state, m, state.hint_level, report.first_error_index)
    return _turn(state, "explaining", "hint", report, m,
                 trap=_current_trap(m, state) if state.phase == "trap" else None)


def answer(state: TutorState, report: MistakeReport, text: str, problem_type: str,
           checker=None) -> TutorTurn:
    """`checker(text) -> (verdict, note)` replaces the algebra check for chapter questions."""
    m = get_misconception(report.misconception_id)
    if state.phase == "trap":
        return _answer_trap(state, report, m, text)
    if state.phase in ("mastered", "revealed"):
        return _turn(state, "celebrating", "You've already cracked this one! Try a new question.", report, m)
    if checker is not None:
        return _answer_checked(state, report, m, text, *checker(text))

    # Numeric verification / evaluation chain errors (e.g. "(3)^2 - 5(3) + 6 = 6 - 15 + 6 = -3 != 0")
    wrong_step_text = next(
        (st.text for st in report.steps if st.index == report.first_error_index),
        None,
    )
    if wrong_step_text and mv.parse_eval_chain(wrong_step_text) is not None:
        return _answer_eval_chain(state, report, m, text, wrong_step_text)

    mode = "expression" if problem_type == "simplify" else "equation"
    try:
        prev = mv.parse_step(report.previous_text, mode)
        attempt = mv.parse_step(text, mode if mode == "expression" else "auto")
    except mv.MathParseError:
        return _turn(state, "confused", "unreadable", report, m, verdict="unreadable")

    if mv.normalise(text).replace(" ", "") == mv.normalise(report.previous_text).replace(" ", ""):
        return _turn(state, "try_again", "no_change", report, m, verdict="no_change")

    var = prev.symbols[0] if len(prev.symbols) == 1 else None
    eq = mv.steps_equivalent(prev, attempt, var)
    if eq.verdict == "equivalent":
        state.corrected = True
        fast = state.wrong_attempts == 0 and state.confused == 0 and state.hints_seen <= 2
        xp = 30 if fast else 20
        badges = ["perfect_correction"] if fast else (["never_give_up"] if state.wrong_attempts >= 2 else [])
        state.xp += xp
        state.badges += badges
        state.phase = "trap"
        return _turn(state, "celebrating", "correct_fast" if fast else "correct", report, m,
                     verdict="correct", xp=xp, badges=badges, trap=_current_trap(m, state))

    # wrong again — which kind of wrong?
    state.wrong_attempts += 1
    again = classify(report.previous_text, text, mode, prev, attempt)
    same = again.id == m.id
    state.support = "simple"                       # evidence of confusion → simpler language + visuals
    state.hint_level = min(4, state.hint_level + 1)
    state.hints_seen = max(state.hints_seen, state.hint_level)
    _ensure_card(state, m, state.hint_level, report.first_error_index)
    if same:
        state.same_mistake += 1
        return _turn(state, "try_again", "same_mistake", report, m, verdict="same_mistake")
    ce = mv.find_counterexample(prev, attempt)
    msg = MSG["different_mistake"] + (f" {ce.summary}" if ce else "")
    return _turn(state, "try_again", msg, report, m, verdict="different_mistake")


def _answer_checked(state: TutorState, report: MistakeReport, m: Misconception, text: str,
                    verdict: str, note: str) -> TutorTurn:
    if verdict == "unreadable":
        return _turn(state, "confused", "unreadable", report, m, verdict="unreadable")
    if verdict == "no_change":
        return _turn(state, "try_again", "no_change", report, m, verdict="no_change")
    if verdict == "correct":
        state.corrected = True
        fast = state.wrong_attempts == 0 and state.confused == 0 and state.hints_seen <= 2
        xp = 30 if fast else 20
        badges = ["perfect_correction"] if fast else (["never_give_up"] if state.wrong_attempts >= 2 else [])
        state.xp += xp
        state.badges += badges
        state.phase = "trap"
        return _turn(state, "celebrating", "correct_fast" if fast else "correct", report, m,
                     verdict="correct", xp=xp, badges=badges, trap=_current_trap(m, state))
    state.wrong_attempts += 1
    state.support = "simple"
    state.hint_level = min(4, state.hint_level + 1)
    state.hints_seen = max(state.hints_seen, state.hint_level)
    _ensure_card(state, m, state.hint_level, report.first_error_index)
    if verdict == "same_mistake":
        state.same_mistake += 1
        return _turn(state, "try_again", "same_mistake", report, m, verdict="same_mistake")
    msg = MSG["different_mistake"] + (f" {note}" if note else "")
    return _turn(state, "try_again", msg, report, m, verdict="different_mistake")


def _answer_eval_chain(
    state: TutorState, report: MistakeReport, m: Misconception, text: str, wrong_step_text: str
) -> TutorTurn:
    """SymPy verification when the student corrects a numeric evaluation/verification chain."""
    try:
        expected_val = sp.simplify(mv.parse_step(report.previous_text, "expression").lhs)
    except mv.MathParseError:
        return _turn(state, "confused", "unreadable", report, m, verdict="unreadable")

    if mv.normalise(text).replace(" ", "") == mv.normalise(report.previous_text).replace(" ", ""):
        return _turn(state, "try_again", "no_change", report, m, verdict="no_change")

    chain = mv.parse_eval_chain(text)
    if chain is not None:
        slip = mv.diagnose_eval_chain(chain)
        final_val = sp.simplify(chain.segments[-1][1])
        if slip is None and sp.simplify(final_val - expected_val) == 0:
            return _answer_checked(state, report, m, text, "correct", "")
        if slip is not None:
            same = slip.kind == m.id
            detail = (
                f"{slip.left_text} equals {slip.expected_value}, not {slip.actual_value}."
            )
            return _answer_checked(
                state, report, m, text,
                "same_mistake" if same else "different_mistake",
                detail,
            )
        return _answer_checked(
            state, report, m, text, "different_mistake",
            f"That chain works out to {final_val}, whereas {report.previous_text} equals {expected_val}.",
        )

    try:
        got_expr = sp.simplify(mv.parse_step(text, "expression").lhs)
    except mv.MathParseError:
        return _turn(state, "confused", "unreadable", report, m, verdict="unreadable")

    if sp.simplify(got_expr - expected_val) == 0:
        return _answer_checked(state, report, m, text, "correct", "")

    # Check whether the student repeated the same wrong value from the original chain
    orig_chain = mv.parse_eval_chain(wrong_step_text)
    same = False
    if orig_chain is not None:
        orig_slip = mv.diagnose_eval_chain(orig_chain)
        if orig_slip and sp.simplify(orig_slip.actual_value - got_expr) == 0:
            same = True
    return _answer_checked(
        state, report, m, text,
        "same_mistake" if same else "different_mistake",
        f"Your expression gives {got_expr}, whereas {report.previous_text} gives {expected_val}.",
    )


def _value(text: str, kind: str, var: str):
    t = mv.normalise(text)
    if kind == "solve":
        if "=" in t:
            lhs, rhs = t.split("=", 1)
            if lhs.strip() == var:
                t = rhs
            elif rhs.strip() == var:
                t = lhs
        return mv.parse_step(t, "expression").lhs
    return mv.parse_step(t, "expression").lhs


def check_trap_answer(trap: Trap, text: str) -> str:
    """'passed' | 'fell' (gave the misconception's answer) | 'other' | 'unreadable'."""
    if trap.answer_kind == "value":          # chapter traps: a number / surd / multiple of π
        from .practice_engine import value_of
        got, want, bad = value_of(text), value_of(trap.answer), value_of(trap.trap_answer)
        if got is None:
            return "unreadable"
        if want is not None and sp.simplify(got - want) == 0:
            return "passed"
        if bad is not None and sp.simplify(got - bad) == 0:
            return "fell"
        return "other"
    try:
        got = _value(text, trap.answer_kind, trap.var)
        want = _value(trap.answer, trap.answer_kind, trap.var)
        trap_v = _value(trap.trap_answer, trap.answer_kind, trap.var)
    except mv.MathParseError:
        return "unreadable"
    if sp.simplify(sp.expand(got - want)) == 0:
        return "passed"
    if sp.simplify(sp.expand(got - trap_v)) == 0:
        return "fell"
    return "other"


def _answer_trap(state: TutorState, report: MistakeReport, m: Misconception, text: str) -> TutorTurn:
    trap = _current_trap(m, state)
    res = check_trap_answer(trap, text)
    if res == "unreadable":
        return _turn(state, "confused", "unreadable", report, m, verdict="unreadable", trap=trap)
    if res == "passed":
        first = state.traps_failed == 0
        if state.trap_first_try is None:
            state.trap_first_try = first
        state.mastered = True
        state.phase = "mastered"
        xp = 40
        badges = ["trap_dodger"] if first else ["comeback"]
        state.xp += xp
        state.badges += badges
        return _turn(state, "mastered", "trap_passed_fast" if first else "trap_passed", report, m,
                     verdict="trap_passed", xp=xp, badges=badges, solution=report.solution)
    if res == "fell":
        state.traps_failed += 1
        if state.trap_first_try is None:
            state.trap_first_try = False
        state.support = "simple"
        state.hint_level = max(state.hint_level, 3)
        _ensure_card(state, m, 3, report.first_error_index)   # worked example on different numbers
        state.trap_index += 1                                  # a NEW trap, not the same one again
        return _turn(state, "explaining", "trap_fell", report, m, verdict="trap_fell",
                     trap=_current_trap(m, state))
    return _turn(state, "try_again", "trap_other", report, m, verdict="trap_other", trap=trap)


# --------------------------------------------------------------- Ask TIKO

ASK_SYSTEM = """You are TIKO, a friendly maths tutor robot for Indian Class 10 students.
You ONLY help with the student's current question and the concept behind their mistake.
If asked about anything else, kindly say you can only help with this maths problem.
Rules: never give the final answer or the corrected line; guide with a question or a tiny example on
different numbers; at most 4 short sentences; warm, never shaming. Reply in {language}."""


def ask(question: str, context: dict, state: TutorState) -> tuple[str, bool]:
    m = get_misconception(context.get("misconception_id"))
    forbidden = [s for s in (context.get("solution") or [])[-1:]]
    fallback = (f"Great question! The idea here is: {m.rule} "
                f"Here's a tiny example: {m.micro_example}. Can you use the same idea on step "
                f"{context.get('first_error_index')}?")
    if not ai.available():
        return fallback, False
    prompt = (
        f"Question: {context.get('question')}\n"
        f"Student's lines: {context.get('steps')}\n"
        f"First wrong line: step {context.get('first_error_index')} ({context.get('wrong_text')})\n"
        f"Misconception: {m.name} — {m.rule}\n"
        f"Hints already shown: {[c['text'] for c in state.cards]}\n"
        f"Student is currently {'struggling' if state.support == 'simple' else 'doing fine'}.\n"
        f"Student asks: {question}"
    )
    try:
        reply = ai.generate_text(prompt, ASK_SYSTEM.format(language=hg.LANG_NAMES.get(state.language, "English")),
                                 feature="tiko_ask", max_output=800)
    except ai.AIError:
        return fallback, False
    if not reply or hg.reveals_answer(reply, forbidden):
        return fallback, False
    return reply, True
