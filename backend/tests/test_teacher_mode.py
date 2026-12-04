"""Tests for Velocity's TIKO Mathematics Teacher mode:
- Leading implication arrows (=>, ->, ⇒, \\implies)
- Conclusion statements (\\therefore The roots are ...)
- Substitution verification headers & multi-chain numeric evaluation
- Detecting base * exponent slips (3^2 = 6 instead of 9) with SymPy (generalised)
- Non-blocking OCR uncertainty (continue checking independently readable steps)
- Structured TeacherExplanation generation & interactive tutor verification
"""
from __future__ import annotations

from app import adaptive_tutor as tutor
from app import math_validator as mv
from app.mistake_detector import analyse


UPLOADED_NOTEBOOK_STEPS = [
    {"text": "x^2 - 5x + 6 = 0", "confidence": 0.95},
    {"text": "=> x^2 - 3x - 2x + 6 = 0", "confidence": 0.92},
    {"text": "=> x(x - 3) - 2(x - 3) = 0", "confidence": 0.95},
    {"text": "=> (x - 3)(x - 2) = 0", "confidence": 0.95},
    {"text": "=> x - 3 = 0 or x - 2 = 0", "confidence": 0.95},
    {"text": "=> x = 3 or x = 2", "confidence": 0.95},
    {"text": "\\therefore The roots are 3 and 2.", "confidence": 0.92},
    {"text": "Check: Put x = 2 in given eqn:", "confidence": 0.90},
    {"text": "(2)^2 - 5(2) + 6 = 4 - 10 + 6 = 0", "confidence": 0.95},
    {"text": "Put x = 3:", "confidence": 0.95},
    {"text": "(3)^2 - 5(3) + 6 = 6 - 15 + 6 = -3 != 0", "confidence": 0.95},
]


def test_leading_connectors_are_normalised():
    assert mv.strip_leading_connector("=> x^2 - 3x - 2x + 6 = 0") == "x^2 - 3x - 2x + 6 = 0"
    assert mv.strip_leading_connector("⇒ (x - 3)(x - 2) = 0") == "(x - 3)(x - 2) = 0"
    assert mv.strip_leading_connector("\\implies x - 3 = 0 or x - 2 = 0") == "x - 3 = 0 or x - 2 = 0"
    assert mv.strip_leading_connector("Hence, x = 3") == "x = 3"
    parsed = mv.parse_step("=> x^2 - 3x - 2x + 6 = 0", "equation")
    assert parsed.kind == "equation"


def test_conclusion_and_check_headers_parse():
    conc = mv.parse_conclusion("\\therefore The roots are 3 and 2.")
    assert conc is not None
    assert sorted(str(v) for v in conc.values) == ["2", "3"]

    hdr1 = mv.parse_check_header("Check: Put x = 2 in given eqn:")
    assert hdr1 is not None and hdr1.var_name == "x" and str(hdr1.value) == "2"

    hdr2 = mv.parse_check_header("Put x = -1:")
    assert hdr2 is not None and hdr2.var_name == "x" and str(hdr2.value) == "-1"


def test_uploaded_quadratic_notebook_full_teacher_diagnosis():
    rep = analyse("x^2 - 5x + 6 = 0", UPLOADED_NOTEBOOK_STEPS, "solve")
    assert rep.status == "mistake_found"
    assert rep.first_error_index == 11
    assert rep.misconception_id == "exponent_power"

    # Steps 1..10 all verified correct
    for idx in range(1, 11):
        st = next(s for s in rep.steps if s.index == idx)
        assert st.status == "correct", f"Step {idx} should be correct, got {st.status}: {st.note}"

    # Branching from Zero-Product Property is preserved & verified
    assert len(rep.branch_groups) == 1
    grp = rep.branch_groups[0]
    assert len(grp.branches) == 2
    assert all(b.root_verified is True for b in grp.branches)

    # Structured teacher explanation covers the exact mathematical teaching points
    te = rep.teacher_explanation
    assert te is not None
    assert "3^2" in te.what_student_wrote or "3²" in te.what_student_wrote
    assert "9" in te.why_incorrect and "6" in te.why_incorrect
    assert "9 - 15 + 6 = 0" in te.correct_step
    assert len(te.how_to_arrive) >= 3
    assert len(te.simple_steps) >= 3
    assert te.concept_title and te.concept_explanation and te.concept_example
    assert te.mini_practice_prompt and te.mini_practice_answer
    assert te.harder_practice_prompt and te.harder_practice_answer
    assert te.encouragement


def test_generalises_to_other_squaring_slips():
    steps = [
        {"text": "x^2 - 5x + 4 = 0"},
        {"text": "=> (x - 4)(x - 1) = 0"},
        {"text": "=> x - 4 = 0 or x - 1 = 0"},
        {"text": "=> x = 4 or x = 1"},
        {"text": "Put x = 4:"},
        {"text": "(4)^2 - 5(4) + 4 = 8 - 20 + 4 = -8 != 0"},
    ]
    rep = analyse("x^2 - 5x + 4 = 0", steps, "solve")
    assert rep.status == "mistake_found"
    assert rep.first_error_index == 6
    assert rep.misconception_id == "exponent_power"
    assert rep.teacher_explanation is not None
    assert "16" in rep.teacher_explanation.why_incorrect
    assert "16 - 20 + 4 = 0" in rep.teacher_explanation.correct_step


def test_all_correct_when_both_verification_checks_pass():
    steps = list(UPLOADED_NOTEBOOK_STEPS[:-1]) + [
        {"text": "(3)^2 - 5(3) + 6 = 9 - 15 + 6 = 0", "confidence": 0.95},
    ]
    rep = analyse("x^2 - 5x + 6 = 0", steps, "solve")
    assert rep.status == "all_correct"
    assert rep.first_error_index is None
    assert len(rep.branch_groups) == 1
    assert all(s.status in ("given", "correct") for s in rep.steps)


def test_generic_arithmetic_slip_in_verification_chain():
    steps = [
        {"text": "x^2 - 5x + 6 = 0"},
        {"text": "=> (x - 3)(x - 2) = 0"},
        {"text": "=> x = 3 or x = 2"},
        {"text": "Check: Put x = 2 in given eqn:"},
        {"text": "(2)^2 - 5(2) + 6 = 4 - 12 + 6 = -2 != 0"},
    ]
    rep = analyse("x^2 - 5x + 6 = 0", steps, "solve")
    assert rep.status == "mistake_found"
    assert rep.first_error_index == 5
    assert rep.misconception_id == "arithmetic"
    assert rep.teacher_explanation is not None
    assert "0" in rep.teacher_explanation.correct_step


def test_non_blocking_uncertain_step_2_still_analyses_readable_steps():
    steps = list(UPLOADED_NOTEBOOK_STEPS)
    steps[1] = {"text": "=> x^2 - 3x - 2x + 6 = 0", "confidence": 0.35, "unclear": True}
    rep = analyse("x^2 - 5x + 6 = 0", steps, "solve")

    # Step 2 must NEVER be guessed or falsely marked correct/incorrect
    step2 = next(s for s in rep.steps if s.index == 2)
    assert step2.status == "unreadable"
    assert len(rep.uncertain_steps) == 1
    assert rep.uncertain_steps[0].index == 2
    assert rep.uncertain_steps[0].text == "=> x^2 - 3x - 2x + 6 = 0"
    assert rep.uncertain_steps[0].uncertain_part

    # Other independently readable steps MUST still be analysed
    for idx in (1, 3, 4, 5, 6, 7, 8, 9, 10):
        st = next(s for s in rep.steps if s.index == idx)
        assert st.status == "correct", f"Step {idx} should still be checked, got {st.status}"

    # Branches and independent verification slip still surfaced
    assert len(rep.branch_groups) == 1
    assert rep.first_error_index == 11
    assert rep.misconception_id == "exponent_power"
    assert rep.teacher_explanation is not None


def test_standard_algebra_mistake_generates_teacher_explanation():
    steps = [
        {"text": "2x + 5 = 15"},
        {"text": "2x = 15 + 5"},
        {"text": "x = 10"},
    ]
    rep = analyse("2x + 5 = 15", steps, "solve")
    assert rep.status == "mistake_found"
    assert rep.misconception_id == "transposition_sign"
    te = rep.teacher_explanation
    assert te is not None
    assert te.what_student_wrote == "2x = 15 + 5"
    assert te.rule_violated
    assert len(te.how_to_arrive) >= 2
    assert len(te.simple_steps) >= 2
    assert te.mini_practice_prompt and te.mini_practice_answer
    assert te.encouragement


def test_adaptive_tutor_verifies_eval_chain_corrections():
    rep = analyse("x^2 - 5x + 6 = 0", UPLOADED_NOTEBOOK_STEPS, "solve")
    state, _ = tutor.start(rep)

    # Repeating the same 3^2 = 6 mistake triggers same_mistake + simple support
    wrong_turn = tutor.answer(state, rep, "(3)^2 - 5(3) + 6 = 6 - 15 + 6 = -3", "solve")
    assert wrong_turn.verdict == "same_mistake"
    assert state.support == "simple"

    # Writing the corrected verification chain passes via SymPy
    good_turn = tutor.answer(state, rep, "(3)^2 - 5(3) + 6 = 9 - 15 + 6 = 0", "solve")
    assert good_turn.verdict == "correct"
    assert state.phase == "trap"
