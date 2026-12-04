"""Engine tests: math verification, first-mistake detection, misconception classification."""
import pytest

from app import math_validator as mv
from app.mistake_detector import analyse
from app.misconceptions import LIBRARY
from app.adaptive_tutor import check_trap_answer


def run(q, steps, t="solve", flags=None):
    flags = flags or {}
    return analyse(q, [{"text": s, **flags.get(i, {})} for i, s in enumerate(steps, 1)], t)


# ---- the 5 required analysis scenarios ------------------------------------------

def test_correct_solution_is_not_flagged():
    r = run("5x - 3 = 12", ["5x = 12 + 3", "5x = 15", "x = 3"])
    assert r.status == "all_correct"
    assert all(s.status in ("given", "correct") for s in r.steps)
    assert r.solution[-1] == "x = 3"


def test_arithmetic_mistake():
    r = run("x + 8 = 21", ["x = 21 - 8", "x = 12"])
    assert r.status == "mistake_found"
    assert r.first_error_index == 2          # step 1 is right, step 2 is the slip
    assert r.misconception_id == "arithmetic"
    assert r.category == "calculation"


def test_algebraic_transformation_mistake():
    r = run("2x + 5 = 15", ["2x = 15 + 5", "2x = 20", "x = 10"])
    assert r.first_error_index == 1
    assert r.misconception_id == "transposition_sign"
    # later lines follow correctly from the wrong one -> "carried", not "wrong"
    assert [s.status for s in r.steps[2:]] == ["carried", "carried"]


def test_multiple_mistakes_reports_the_first():
    r = run("4x - 7 = 2x + 5", ["4x - 2x = 5 - 7", "2x = -2", "x = 1"])
    assert r.first_error_index == 1
    assert r.misconception_id == "transposition_sign"
    assert r.steps[3].status == "another_error"   # the second slip is still marked


def test_first_mistake_not_final_answer():
    # final answer is wrong only because of step 1 — must point at step 1, not step 3
    r = run("3(x + 2) = 21", ["3x + 2 = 21", "3x = 19", "x = 19/3"])
    assert r.first_error_index == 1
    assert r.misconception_id == "distribution"


def test_unreadable_handwriting_asks_instead_of_guessing():
    r = run("6x + 4 = 28", ["6x = 28 - 4", "6x = 2?", "x = 4"], flags={2: {"unclear": True, "confidence": 0.3}})
    assert r.status == "needs_clarification"
    assert r.clarify_index == 2
    assert r.first_error_index is None


def test_unparseable_line_asks_for_clarification():
    r = run("2x + 5 = 15", ["2x = 15 - 5", "2x = 10 @@"])
    assert r.status == "needs_clarification"
    assert r.clarify_index == 2


# ---- misconception classification -----------------------------------------------

@pytest.mark.parametrize("q,steps,t,expected", [
    ("3x = 12", ["x = 12 - 3"], "solve", "inverse_operation"),
    ("4x = 20", ["x = 20"], "solve", "one_side_operation"),
    ("3x + 2 = 20", ["5x = 20"], "solve", "like_terms"),
    ("(x + 3)^2 - x^2", ["x^2 + 9 - x^2"], "simplify", "binomial_square"),
    ("10 - (x - 4)", ["10 - x - 4"], "simplify", "sign_error"),
    ("(6x + 3)/3", ["2x + 3"], "simplify", "invalid_cancellation"),
    ("x^2 + 5x + 6", ["(x + 1)(x + 6)"], "simplify", "factorisation"),
    ("x * x + x", ["2x + x"], "simplify", "coefficient_power"),
])
def test_classification(q, steps, t, expected):
    r = run(q, steps, t)
    assert r.status == "mistake_found"
    assert r.misconception_id == expected


# ---- counterexamples are real ------------------------------------------------------

def test_counterexample_is_verified_by_substitution():
    prev, curr = mv.parse_step("2x + 5 = 15"), mv.parse_step("2x = 15 + 5")
    ce = mv.find_counterexample(prev, curr)
    assert ce.prev_holds != ce.curr_holds
    x = list(prev.symbols)[0]
    v = int(ce.assignment["x"])
    assert (prev.lhs - prev.rhs).subs(x, v) != 0 and (curr.lhs - curr.rhs).subs(x, v) == 0
    assert "x = 5" not in ce.summary   # never leaks the true answer


def test_expression_counterexample():
    ce = mv.find_counterexample(mv.parse_step("(a + b)^2", "expression"), mv.parse_step("a^2 + b^2", "expression"))
    assert ce and ce.prev_left != ce.curr_left


# ---- safety of parsing ----------------------------------------------------------------

@pytest.mark.parametrize("bad", ["__import__('os')", "x == 2", "open('f')", "2x +", "x" * 200])
def test_parser_rejects_unsafe_or_bad_input(bad):
    with pytest.raises(mv.MathParseError):
        mv.parse_step(bad)


def test_single_letters_are_symbols_not_constants():
    s = mv.parse_step("E + I = 2")
    assert {str(v) for v in s.symbols} == {"E", "I"}


# ---- trap questions in the library are self-consistent ---------------------------------

def test_every_trap_answer_and_trap_answer_differ_and_check():
    for m in LIBRARY.values():
        for t in m.traps:
            assert check_trap_answer(t, t.answer) == "passed", (m.id, t.prompt)
            assert check_trap_answer(t, t.trap_answer) == "fell", (m.id, t.prompt)


def test_every_misconception_has_four_hint_levels_in_both_styles():
    for m in LIBRARY.values():
        assert len(m.hints["standard"]) == 4 and len(m.hints["simple"]) == 4, m.id


def test_every_misconception_has_a_second_trap_for_students_who_fall_for_the_first():
    for m in LIBRARY.values():
        assert len(m.traps) >= 2, m.id
        assert len({t.prompt for t in m.traps}) == len(m.traps), m.id
