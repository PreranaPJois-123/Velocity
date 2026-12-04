"""Intelligent mathematical branch detection tests (OR-splitting, SymPy verification, source-line mapping)."""
import pytest

from app import math_validator as mv
from app.mistake_detector import analyse


# ------------------------------------------------------------------ 1-4. OR representations & safe splitting

@pytest.mark.parametrize("line, expected", [
    ("x - 3 = 0 or x + 1 = 0", ["x - 3 = 0", "x + 1 = 0"]),
    ("x - 3 = 0 OR x + 1 = 0", ["x - 3 = 0", "x + 1 = 0"]),
    ("x - 3 = 0 Or x + 1 = 0", ["x - 3 = 0", "x + 1 = 0"]),
    ("x - 3 = 0 ∨ x + 1 = 0", ["x - 3 = 0", "x + 1 = 0"]),
    (r"x - 3 = 0 \lor x + 1 = 0", ["x - 3 = 0", "x + 1 = 0"]),
    (r"x - 3 = 0 \vee x + 1 = 0", ["x - 3 = 0", "x + 1 = 0"]),
    ("x = 2 or x = -5", ["x = 2", "x = -5"]),
    ("2x = 10 OR 2x = -10", ["2x = 10", "2x = -10"]),
    ("x - 4 = 0 or x + 2 = 0", ["x - 4 = 0", "x + 2 = 0"]),
    ("x = 0 or x - 2 = 0 or x + 3 = 0", ["x = 0", "x - 2 = 0", "x + 3 = 0"]),
])
def test_split_or_equations_valid_forms(line, expected):
    assert mv.split_or_equations(line) == expected
    parsed = mv.parse_step_or_branches(line, "equation")
    assert isinstance(parsed, mv.ParsedBranches)
    assert len(parsed.branches) == len(expected)


def test_split_does_not_blindly_split_prose_or_substrings():
    # Non-equation text with 'or' must not be split into equation branches
    assert mv.split_or_equations("factor or expand") is None
    assert mv.split_or_equations("2 or 3") is None
    # Single equation without standalone 'or' returns None
    assert mv.split_or_equations("2x + 5 = 15") is None
    # Trailing parenthetical prose containing 'or' is inside parens, not a branch split
    assert mv.split_or_equations("x^2 - 2x - 3 = 0 (dividing by 2)") is None
    parsed = mv.parse_step_or_branches("x^2 - 2x - 3 = 0 (dividing by 2)", "equation")
    assert isinstance(parsed, mv.ParsedStep)


# ------------------------------------------------------------------ 5-6. Malformed & ambiguous OR lines

@pytest.mark.parametrize("bad_line", [
    "x - 3 = 0 or x +",
    "x - 3 = 0 or ",
    "x - 3 = 0 or x + 1 = = 0",
    "x - 3 = 0 or something",
])
def test_malformed_branch_asks_for_clarification_instead_of_guessing(bad_line):
    rep = analyse("x^2 - 2x - 3 = 0", [
        {"text": "(x - 3)(x + 1) = 0"},
        {"text": bad_line},
    ], "solve")
    assert rep.status == "needs_clarification"
    assert rep.clarify_index == 2


# ------------------------------------------------------------------ 7-9. Full verification, source-line mapping & root checks

def test_quadratic_parallel_or_lines_verified_end_to_end():
    rep = analyse("2x^2 - 4x - 6 = 0", [
        {"text": "x^2 - 2x - 3 = 0 (dividing by 2)"},
        {"text": "(x - 3)(x + 1) = 0"},
        {"text": "x - 3 = 0 or x + 1 = 0"},
        {"text": "x = 3 or x = -1"},
    ], "solve")
    assert rep.status == "all_correct"
    assert rep.note is None
    assert len(rep.branch_groups) == 1
    grp = rep.branch_groups[0]
    assert grp.property_name == "Zero-Product Property"
    assert grp.parent_index == 2
    assert grp.split_index == 3
    assert grp.source_text == "x - 3 = 0 or x + 1 = 0"
    assert [b.label for b in grp.branches] == ["Branch A", "Branch B"]
    # Both branches share source_index=3 for the split and source_index=4 for the parallel roots
    assert [s.source_index for s in grp.branches[0].steps] == [3, 4]
    assert [s.source_index for s in grp.branches[1].steps] == [3, 4]
    assert grp.branches[0].root == "x = 3" and grp.branches[0].root_verified is True
    assert grp.branches[1].root == "x = -1" and grp.branches[1].root_verified is True
    # Original source text and step numbering preserved on AnalysedStep
    assert rep.steps[3].index == 3 and rep.steps[3].text == "x - 3 = 0 or x + 1 = 0"
    assert rep.steps[3].branches == ["x - 3 = 0", "x + 1 = 0"]


def test_quadratic_or_split_then_separate_lines_maps_branches_independently():
    """Matches the real uploaded handwritten quadratic-equations photo where x = 3 and x = -1 are on separate lines."""
    rep = analyse("2x^2 - 4x - 6 = 0", [
        {"text": "2x^2 - 4x - 6 = 0"},
        {"text": "x^2 - 2x - 3 = 0 (dividing by 2)"},
        {"text": "x^2 - 3x + x - 3 = 0"},
        {"text": "x(x - 3) + 1(x - 3) = 0"},
        {"text": "(x - 3)(x + 1) = 0"},
        {"text": "x - 3 = 0 or x + 1 = 0"},
        {"text": "x = 3"},
        {"text": "x = -1"},
    ], "solve")
    assert rep.status == "all_correct"
    assert rep.note is None
    assert len(rep.branch_groups) == 1
    grp = rep.branch_groups[0]
    # Branch A: Step 6 -> Step 7; Branch B: Step 6 -> Step 8 (NOT a continuation of Branch A)
    assert [(s.source_index, s.text, s.status) for s in grp.branches[0].steps] == [
        (6, "x - 3 = 0", "correct"), (7, "x = 3", "correct"),
    ]
    assert [(s.source_index, s.text, s.status) for s in grp.branches[1].steps] == [
        (6, "x + 1 = 0", "correct"), (8, "x = -1", "correct"),
    ]
    assert rep.steps[7].branch_id == "A" and rep.steps[8].branch_id == "B"
    assert grp.branches[0].root_verified is True and grp.branches[1].root_verified is True


@pytest.mark.parametrize("q, split_line, roots_line, expected_roots", [
    ("x^2 + 3x - 10 = 0", "x - 2 = 0 or x + 5 = 0", "x = 2 or x = -5", {"x = 2", "x = -5"}),
    ("4x^2 - 100 = 0", "2x = 10 OR 2x = -10", "x = 5 OR x = -5", {"x = 5", "x = -5"}),
    ("x^2 - 2x - 8 = 0", r"x - 4 = 0 \lor x + 2 = 0", "x = -2 ∨ x = 4", {"x = 4", "x = -2"}),
])
def test_additional_branch_cases_including_swapped_order(q, split_line, roots_line, expected_roots):
    rep = analyse(q, [{"text": split_line}, {"text": roots_line}], "solve")
    assert rep.status == "all_correct"
    grp = rep.branch_groups[0]
    assert {b.root for b in grp.branches} == expected_roots
    assert all(b.root_verified is True for b in grp.branches)


# ------------------------------------------------------------------ 7 & 10. Invalid branches & first-error before/after branch

def test_invalid_branch_during_split_is_detected_by_sympy():
    rep = analyse("2x^2 - 4x - 6 = 0", [
        {"text": "(x - 3)(x + 1) = 0"},
        {"text": "x + 3 = 0 or x + 1 = 0"},  # Branch A has wrong sign!
        {"text": "x = -3 or x = -1"},
    ], "solve")
    assert rep.status == "mistake_found"
    assert rep.first_error_index == 2
    grp = rep.branch_groups[0]
    assert grp.branches[0].steps[0].status == "first_error"
    assert grp.branches[1].steps[0].status == "correct"
    assert grp.branches[0].root_verified is False
    assert grp.branches[1].root_verified is True


def test_first_error_before_branch_marks_branch_steps_carried():
    rep = analyse("2x^2 - 4x - 6 = 0", [
        {"text": "x^2 - 2x - 3 = 0"},
        {"text": "(x + 3)(x - 1) = 0"},      # Step 2: FIRST ERROR (signs flipped in factorisation)
        {"text": "x + 3 = 0 or x - 1 = 0"},  # Step 3: valid consequence of Step 2 -> carried
        {"text": "x = -3 or x = 1"},         # Step 4: valid consequence of Step 3 -> carried
    ], "solve")
    assert rep.status == "mistake_found"
    assert rep.first_error_index == 2
    assert rep.steps[2].status == "first_error"
    assert rep.steps[3].status == "carried"
    assert rep.steps[4].status == "carried"
    grp = rep.branch_groups[0]
    assert all(s.status == "carried" for b in grp.branches for s in b.steps)


def test_first_error_after_branch_pinpoints_exact_broken_branch():
    rep = analyse("2x^2 - 4x - 6 = 0", [
        {"text": "(x - 3)(x + 1) = 0"},
        {"text": "x - 3 = 0 or x + 1 = 0"},
        {"text": "x = 3 or x = 1"},          # Step 3: Branch A right, Branch B wrong (transposition sign)
    ], "solve")
    assert rep.status == "mistake_found"
    assert rep.first_error_index == 3
    assert rep.misconception_id == "transposition_sign"
    assert rep.counterexample is not None
    grp = rep.branch_groups[0]
    assert grp.branches[0].steps[1].status == "correct"
    assert grp.branches[1].steps[1].status == "first_error"
    assert grp.branches[0].root_verified is True
    assert grp.branches[1].root_verified is False


def test_first_error_on_separate_line_after_branch_split():
    rep = analyse("2x^2 - 4x - 6 = 0", [
        {"text": "(x - 3)(x + 1) = 0"},
        {"text": "x - 3 = 0 or x + 1 = 0"},
        {"text": "x = 3"},
        {"text": "x = 1"},                   # Step 4: mistake in Branch B
    ], "solve")
    assert rep.status == "mistake_found"
    assert rep.first_error_index == 4
    assert rep.misconception_id == "transposition_sign"
    assert rep.steps[3].status == "correct" and rep.steps[3].branch_id == "A"
    assert rep.steps[4].status == "first_error" and rep.steps[4].branch_id == "B"
