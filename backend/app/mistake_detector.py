"""
mistake_detector.py — walks the student's lines in order and finds the FIRST broken step.

Pipeline (no LLM involved):
  1. parse every line with math_validator (safe SymPy parsing)
  2. compare each line with the one before it -> equivalent / not / unknown
  3. the first 'not equivalent' line is the first mistake; later lines are
     marked 'carried' (correct given the mistake) or 'another_error'
  4. classify the mistake by *re-creating* it: we apply each known wrong move
     (from the misconception library) to the previous line and check with SymPy
     whether that wrong move produces exactly the student's line
  5. build a verified numeric counterexample

If a line can't be read or verified BEFORE a mistake is found, we stop and ask
the student to clarify instead of guessing.
"""
from __future__ import annotations

import itertools
from dataclasses import dataclass
from typing import Optional

import sympy as sp
from sympy.parsing.sympy_parser import parse_expr

from . import math_validator as mv
from .misconceptions import get as get_misconception
from .schemas import (AnalysedStep, BranchGroupOut, BranchStepOut, CounterexampleOut,
                      MathBranchOut, MistakeReport, TeacherExplanationOut, UncertainStepOut)


# ------------------------------------------------------------------ helpers

def _structural(text: str, mode: str) -> tuple[Optional[sp.Expr], Optional[sp.Expr]]:
    """Parse WITHOUT evaluation so 3(x + 2) stays a bracket (SymPy normally expands it)."""
    t = mv.normalise(text)
    if mode == "expression":
        t = t.lstrip("= ").strip()
        if "=" in t:
            t = t.split("=")[-1]
    table = mv._symbol_table(t)
    sides = t.split("=") if "=" in t else [t]
    out = []
    for s in sides:
        try:
            out.append(parse_expr(s, local_dict=table, global_dict={"__builtins__": {}, **mv._SAFE_GLOBALS},
                                  transformations=mv.TRANSFORMS, evaluate=False))
        except Exception:  # noqa: BLE001
            return None, None
    return (out[0], out[1]) if len(out) == 2 else (out[0], None)


def _scalar_multiple(e1: sp.Expr, e2: sp.Expr) -> bool:
    e1, e2 = sp.expand(e1), sp.expand(e2)
    if e1 == 0 or e2 == 0:
        return e1 == e2
    r = sp.cancel(e1 / e2)
    return r.free_symbols == set() and r != 0


def _same_value(e1: sp.Expr, e2: sp.Expr) -> bool:
    return sp.expand(e1 - e2) == 0


def _terms(e: sp.Expr) -> list:
    return list(sp.Add.make_args(sp.expand(e)))


# ------------------------------------------------- wrong-move generators
# Each returns a list of candidate "wrong next lines".
# For equations a candidate is the expression (lhs - rhs); for expressions, the value.

def _wrong_transposition(L, R):
    """Every way of moving terms across '=' where at least one term keeps its sign."""
    terms = [(t, "L") for t in _terms(L)] + [(t, "R") for t in _terms(R)]
    if len(terms) > 6:
        return []
    out = []
    for choice in itertools.product(("stay", "ok", "bad"), repeat=len(terms)):
        if "bad" not in choice:
            continue
        nl, nr = sp.Integer(0), sp.Integer(0)
        for (t, side), c in zip(terms, choice):
            if c == "stay":
                nl, nr = (nl + t, nr) if side == "L" else (nl, nr + t)
            elif c == "ok":   # correct move: sign flips
                nl, nr = (nl, nr - t) if side == "L" else (nl - t, nr)
            else:             # wrong move: sign kept
                nl, nr = (nl, nr + t) if side == "L" else (nl + t, nr)
        if nl == 0 and nr == 0:
            continue
        out.append(nl - nr)
    return out


def _coeff_split(side):
    """3x -> (3, x); returns None if the side isn't number × something."""
    side = sp.expand(side)
    c, rest = side.as_coeff_Mul()
    if c not in (0, 1, -1) and rest != 1 and rest.free_symbols:
        return c, rest
    return None


def _wrong_inverse(L, R):
    """3x = 12 -> x = 12 - 3 / x = 12 + 3 / x = 12*3 (wrong inverse) ."""
    out = []
    for A, B in ((L, R), (R, L)):
        cs = _coeff_split(A)
        if cs and not B.free_symbols:
            c, rest = cs
            out += [rest - (B - c), rest - (B + c), rest - (B * c), rest - (c / B if B != 0 else B)]
    return out


def _wrong_one_side(L, R):
    """Divide / multiply only one side."""
    out = []
    for A, B in ((L, R), (R, L)):
        cs = _coeff_split(A)
        if cs:
            c, rest = cs
            out += [rest - B]              # divided left by c, forgot right
        cs2 = _coeff_split(B)
        if cs2:
            c, rest = cs2
            out += [A / c - B]
    return out


def _replace_nodes(expr, pred, wrongs):
    """For every sub-expression matching pred, yield expr with that node replaced by each wrong form."""
    res = []
    for node in sp.preorder_traversal(expr):
        if pred(node):
            for w in wrongs(node):
                try:
                    res.append(sp.expand(expr.xreplace({node: w})))
                except Exception:  # noqa: BLE001
                    pass
    return res


def _is_mul_bracket(n):
    return isinstance(n, sp.Mul) and any(isinstance(a, sp.Add) for a in n.args)


def _dist_wrongs(n):
    """k(a + b + ...) -> k·a + b + ...  (only the first term multiplied)."""
    k = sp.Mul(*[a for a in n.args if not isinstance(a, sp.Add)])
    br = [a for a in n.args if isinstance(a, sp.Add)][0]
    terms = list(br.args)
    out = []
    for i in range(len(terms)):
        out.append(k * terms[i] + sp.Add(*(terms[:i] + terms[i + 1:])))
    return out


def _sign_wrongs(n):
    """−(a + b) -> −a + b  : the minus reached only the first term."""
    k = sp.Mul(*[a for a in n.args if not isinstance(a, sp.Add)])
    if not (k.is_number and k < 0):
        return []
    br = [a for a in n.args if isinstance(a, sp.Add)][0]
    terms = list(br.args)
    return [k * terms[0] - k * sp.Add(*terms[1:])]  # e.g. -(a + b) -> -a + b


def _is_square_of_sum(n):
    return isinstance(n, sp.Pow) and isinstance(n.base, sp.Add) and n.exp == 2


def _square_wrongs(n):
    first, rest = n.base.args[0], n.base.args[1:]
    return [sp.Add(*[t ** 2 for t in n.base.args]),            # (a + b)^2 -> a^2 + b^2
            first ** 2 - sp.Add(*[t ** 2 for t in rest])]      # (a - b)^2 -> a^2 - b^2


def _is_x_squared(n):
    return isinstance(n, sp.Pow) and n.exp == 2 and isinstance(n.base, sp.Symbol)


def _is_two_x(n):
    return isinstance(n, sp.Mul) and len(n.args) == 2 and n.args[0] == 2 and isinstance(n.args[1], sp.Symbol)


def _is_self_product(n):
    return isinstance(n, sp.Mul) and len(n.args) == 2 and n.args[0] == n.args[1] and isinstance(n.args[0], sp.Symbol)


def _is_fraction_of_sum(n):
    if not isinstance(n, sp.Mul):
        return False
    nums = [a for a in n.args if isinstance(a, sp.Add)]
    dens = [a for a in n.args if isinstance(a, sp.Pow) and a.exp == -1]
    return bool(nums and dens)


def _cancel_wrongs(n):
    num = [a for a in n.args if isinstance(a, sp.Add)][0]
    den = [a for a in n.args if isinstance(a, sp.Pow) and a.exp == -1][0].base
    terms = list(num.args)
    return [terms[i] / den + sp.Add(*(terms[:i] + terms[i + 1:])) for i in range(len(terms))]


def _like_terms_wrongs(expr):
    """3x + 2 -> 5x : a number glued onto an x-term."""
    terms = _terms(expr)
    out = []
    nums = [t for t in terms if t.is_number]
    xs = [t for t in terms if not t.is_number]
    for n in nums:
        for xt in xs:
            c, rest = xt.as_coeff_Mul()
            others = [t for t in terms if t not in (n, xt)]
            out.append((c + n) * rest + sp.Add(*others))
    return out


# ------------------------------------------------------------------ classifier

@dataclass
class Classification:
    id: str
    detail: str


def classify(prev_text: str, curr_text: str, mode: str,
             prev: mv.ParsedStep, curr: mv.ParsedStep) -> Classification:
    """Re-create the student's line with each known wrong move; first exact match wins."""
    pL, pR = _structural(prev_text, mode)
    target = curr.expr

    def eq_match(cands):
        return any(_scalar_multiple(c, target) for c in cands)

    def ex_match(cands):
        return any(_same_value(c, target) for c in cands)

    match = eq_match if (mode != "expression" and curr.kind == "equation") else ex_match

    if mode != "expression" and prev.kind == "equation" and curr.kind == "equation" and pL is not None and pR is not None:
        # structural mistakes inside a side
        whole = sp.Add(pL, sp.Mul(-1, pR, evaluate=False), evaluate=False)
        checks = [
            ("invalid_cancellation", _replace_nodes(whole, _is_fraction_of_sum, _cancel_wrongs),
             "the division reached only one term on top of the fraction"),
            ("sign_error", _replace_nodes(whole, _is_mul_bracket, _sign_wrongs),
             "the minus sign in front of the bracket reached only the first term"),
            ("distribution", _replace_nodes(whole, _is_mul_bracket, _dist_wrongs),
             "the number outside the bracket multiplied only one term inside"),
            ("binomial_square", _replace_nodes(whole, _is_square_of_sum, _square_wrongs),
             "the bracket was squared term by term, so the middle 2ab term is missing"),
        ]
        for mid, cands, detail in checks:
            if cands and match(cands):
                return Classification(mid, detail)
        L, R = prev.lhs, prev.rhs
        if match(_wrong_transposition(L, R)):
            moved = _moved_term(prev, curr)
            return Classification("transposition_sign",
                                  f"{moved} moved across the '=' sign but kept its sign" if moved
                                  else "a term moved across the '=' sign but kept its sign")
        if match(_wrong_inverse(L, R)):
            return Classification("inverse_operation", "a multiplying number was subtracted/added instead of divided")
        if match(_wrong_one_side(L, R)):
            return Classification("one_side_operation", "one side was divided but the other side was not")
        like = [c - R for c in _like_terms_wrongs(L)] + [L - c for c in _like_terms_wrongs(R)]
        if like and match(like):
            return Classification("like_terms", "a number was combined with an x-term")
        if _looks_like_arithmetic(prev, curr):
            return Classification("arithmetic", "the method is right but a number was calculated incorrectly")
        return Classification("invalid_step", "this line has different solutions from the line before")

    # expression mode
    if pL is None:
        return Classification("invalid_step", "this line has a different value from the line before")
    checks = [
        ("binomial_square", _replace_nodes(pL, _is_square_of_sum, _square_wrongs),
         "the bracket was squared term by term, so the middle 2ab term is missing"),
        ("invalid_cancellation", _replace_nodes(pL, _is_fraction_of_sum, _cancel_wrongs),
         "the division reached only one term on top of the fraction"),
        ("sign_error", _replace_nodes(pL, _is_mul_bracket, _sign_wrongs),
         "the minus sign in front of the bracket reached only the first term"),
        ("distribution", _replace_nodes(pL, _is_mul_bracket, _dist_wrongs),
         "the number outside the bracket multiplied only one term inside"),
        ("coefficient_power", _replace_nodes(pL, _is_x_squared, lambda n: [2 * n.base]) +
         _replace_nodes(pL, _is_self_product, lambda n: [2 * n.args[0]]) +
         _replace_nodes(pL, _is_two_x, lambda n: [n.args[1] ** 2]),
         "x × x and x + x were mixed up (x² vs 2x)"),
        ("like_terms", _like_terms_wrongs(prev.lhs), "a number was combined with an x-term"),
    ]
    for mid, cands, detail in checks:
        if cands and match(cands):
            return Classification(mid, detail)
    if _looks_like_factorisation(prev, curr):
        return Classification("factorisation", "these brackets don't multiply back to the line before")
    if curr.lhs.is_number and prev.lhs.is_number:
        return Classification("arithmetic", "a number was calculated incorrectly")
    if _expr_arithmetic(prev.lhs, curr.lhs):
        return Classification("arithmetic", "the method is right but a number was calculated incorrectly")
    return Classification("invalid_step", "this line has a different value from the line before")


def _moved_term(prev: mv.ParsedStep, curr: mv.ParsedStep) -> Optional[str]:
    for t in _terms(prev.lhs):
        if t.is_number and t not in _terms(curr.lhs):
            return ("+" if t > 0 else "") + mv.fmt(t)
    for t in _terms(prev.rhs):
        if not t.is_number and t not in _terms(curr.rhs):
            return mv.fmt(t)
    return None


def _looks_like_arithmetic(prev: mv.ParsedStep, curr: mv.ParsedStep) -> bool:
    """Method right, number wrong: replacing one purely-numeric side by the right value fixes the line."""
    syms = set(prev.symbols) | set(curr.symbols)
    if len(syms) != 1:
        return False
    x = next(iter(syms))
    sol = mv.solution_set(prev, x)
    if not (isinstance(sol, sp.FiniteSet) and len(sol) == 1):
        return False
    v = next(iter(sol))
    for num_side, var_side in ((curr.rhs, curr.lhs), (curr.lhs, curr.rhs)):
        if num_side.is_number and var_side.free_symbols:
            should_be = var_side.subs(x, v)
            if should_be.is_number and should_be != num_side:
                # the student's variable side is a sensible form (linear, same coefficient sign)
                return sp.Poly(var_side, x).degree() == 1
    return False


def _expr_arithmetic(a: sp.Expr, b: sp.Expr) -> bool:
    """Same shape, only numbers differ (e.g. 6x + 9 vs 6x + 8)."""
    try:
        syms = sorted(a.free_symbols | b.free_symbols, key=str)
        if not syms:
            return False
        pa, pb = sp.Poly(sp.expand(a), *syms), sp.Poly(sp.expand(b), *syms)
        return set(pa.monoms()) == set(pb.monoms())
    except Exception:  # noqa: BLE001
        return False


def _looks_like_factorisation(prev: mv.ParsedStep, curr: mv.ParsedStep) -> bool:
    return isinstance(curr.lhs, sp.Mul) and sum(isinstance(a, sp.Add) for a in curr.lhs.args) >= 2 \
        and sp.Poly(sp.expand(prev.lhs), *prev.symbols).degree() == 2 if prev.symbols else False


# ------------------------------------------------------------------ branching helpers

@dataclass
class _ActiveBranch:
    id: str
    label: str
    source_index: int
    curr: mv.ParsedStep
    curr_text: str
    ok: bool
    steps: list[BranchStepOut]


def _is_solved(step: mv.ParsedStep, var: Optional[sp.Symbol]) -> bool:
    if step.kind != "equation" or var is None:
        return False
    return (step.lhs == var and step.rhs.is_number) or (step.rhs == var and step.lhs.is_number)


def _is_zero_product(prev: mv.ParsedStep, branches: list[mv.ParsedStep], var: sp.Symbol) -> bool:
    """True when `prev` is `A·B = 0` (one side 0) and the branches set its factors to 0."""
    if prev.kind != "equation":
        return False
    if prev.rhs != 0 and prev.lhs != 0:
        return False
    if not all(b.kind == "equation" and (b.rhs == 0 or b.lhs == 0) for b in branches):
        return False
    try:
        prod = sp.expand(sp.Mul(*[b.expr for b in branches]))
        return _scalar_multiple(prod, prev.expr)
    except Exception:  # noqa: BLE001
        return False


def _match_branch_permutation(active: list[_ActiveBranch], incoming: list[mv.ParsedStep],
                              var: Optional[sp.Symbol]) -> list[int]:
    """Return incoming index for each active branch; prefers positional, allows clean swapped match."""
    n = len(active)
    direct = [mv.steps_equivalent(active[k].curr, incoming[k], var).verdict == "equivalent" for k in range(n)]
    if all(direct):
        return list(range(n))
    if n <= 4:
        for perm in itertools.permutations(range(n)):
            if all(mv.steps_equivalent(active[k].curr, incoming[perm[k]], var).verdict == "equivalent" for k in range(n)):
                return list(perm)
    return list(range(n))


def _finalise_branches(groups: list[tuple[BranchGroupOut, list[_ActiveBranch]]],
                       start: mv.ParsedStep, question_expr: str, var: Optional[sp.Symbol]) -> list[BranchGroupOut]:
    """Attach SymPy root verification against the original starting equation to every branch."""
    out: list[BranchGroupOut] = []
    q_clean = mv.normalise(question_expr)
    for grp, active in groups:
        built: list[MathBranchOut] = []
        for ab in active:
            root_str: Optional[str] = None
            root_ok: Optional[bool] = None
            root_chk: Optional[str] = None
            if var is not None and ab.curr.kind == "equation" and set(ab.curr.symbols) <= {var}:
                try:
                    sol = mv.solution_set(ab.curr, var)
                    if isinstance(sol, sp.FiniteSet) and len(sol) == 1:
                        rval = sp.nsimplify(next(iter(sol)))
                        if _is_solved(ab.curr, var):
                            root_str = f"{var} = {mv.fmt(rval)}"
                            pl = start.lhs.subs(var, rval)
                            pr = start.rhs.subs(var, rval)
                            if pl.is_finite and pr.is_finite:
                                holds = sp.simplify(pl - pr) == 0
                                root_ok = bool(holds)
                                sym = "=" if holds else "≠"
                                tick = "✓" if holds else "✗"
                                root_chk = f"{var} = {mv.fmt(rval)} in {q_clean}: {mv.fmt(pl)} {sym} {mv.fmt(pr)} {tick}"
                except Exception:  # noqa: BLE001
                    pass
            built.append(MathBranchOut(
                id=ab.id, label=ab.label, source_index=ab.source_index,
                steps=ab.steps, root=root_str, root_verified=root_ok, root_check=root_chk,
            ))
        grp.branches = built
        out.append(grp)
    return out


def _build_teacher_explanation(
    *,
    question_expr: str,
    start: mv.ParsedStep,
    var: Optional[sp.Symbol],
    correct_count: int,
    branch_groups: list[BranchGroupOut],
    first_error: int,
    student_line: str,
    prev_text: str,
    classification: Classification,
    m,
    numeric_slip: Optional[mv.NumericSlip] = None,
    check_ctx: Optional[tuple[str, sp.Expr]] = None,
    sympy_solution: Optional[list[str]] = None,
) -> TeacherExplanationOut:
    """Build a structured, SymPy-grounded CBSE Class 10 teacher explanation."""
    verified_roots = [b.root for g in branch_groups for b in g.branches if b.root and b.root_verified]
    if verified_roots and numeric_slip is not None:
        overall = (f"You were very close! Your factorisation is correct and you found the roots "
                   f"({', '.join(verified_roots)}) correctly. Only your final verification calculation slipped.")
    elif correct_count > 0:
        overall = (f"You got {correct_count} step{'s' if correct_count != 1 else ''} right before Step {first_error}. "
                   f"Your approach is on the right track — let's fix just that one slip.")
    else:
        overall = f"Let's look closely at Step {first_error} — fixing this one move will unlock the whole solution."

    # Specialised, ultra-clear teaching when a numeric verification/arithmetic chain has an exponent-as-multiply slip (e.g. 3^2 = 6).
    if numeric_slip is not None and numeric_slip.kind == "exponent_power" and numeric_slip.base is not None and numeric_slip.exp is not None:
        b_s = mv.fmt(numeric_slip.base)
        e_s = mv.fmt(numeric_slip.exp)
        w_s = mv.fmt(numeric_slip.wrong_power)
        r_s = mv.fmt(numeric_slip.right_power)
        rhs_s = mv.fmt(start.rhs) if start.kind == "equation" and start.rhs is not None else "0"
        corr_final_s = mv.fmt(numeric_slip.corrected_final)
        corr_chain = f"{numeric_slip.corrected_next} = {corr_final_s}" if numeric_slip.corrected_next else f"{numeric_slip.left_text} = {corr_final_s}"
        mult_expand = " × ".join([b_s] * min(int(numeric_slip.exp), 5))
        sub_intro = (f"You substituted {check_ctx[0]} = {mv.fmt(check_ctx[1])} correctly, "
                     if check_ctx else "Your substitution is set up correctly, ")
        root_confirmed = (
            check_ctx is not None and start.kind == "equation" and start.rhs is not None
            and sp.simplify(numeric_slip.corrected_final - start.rhs) == 0
        )
        how = [
            f"Start from your substitution: {numeric_slip.left_text}",
            f"Compute the power carefully: {b_s}^{e_s} means {mult_expand}, which equals {r_s} (not {w_s}).",
            f"Now calculate again: {corr_chain}.",
        ]
        if root_confirmed:
            how.append(f"Since {corr_final_s} = {rhs_s}, {check_ctx[0]} = {mv.fmt(check_ctx[1])} IS also a correct root! Your original answer was right.")
        why = (f"{sub_intro}but made a small calculation mistake: you evaluated {b_s}^{e_s} as {b_s} × {e_s} = {w_s}. "
               f"Remember, {b_s}^{e_s} means {mult_expand}, which equals {r_s}, not {w_s}.")
        simple = [
            f"Look only at {b_s}^{e_s} first.",
            f"The exponent {e_s} means multiply {b_s} by itself: {mult_expand} = {r_s}.",
            f"Now replace {w_s} with {r_s}: {corr_chain}.",
        ]
        if root_confirmed:
            simple.append(f"That gives {corr_final_s} = {rhs_s} ✓ — so {check_ctx[0]} = {mv.fmt(check_ctx[1])} really works!")
        return TeacherExplanationOut(
            headline="Your solution is right — only the verification arithmetic slipped!" if root_confirmed else f"Small power calculation slip in Step {first_error}",
            overall_summary=overall,
            what_student_wrote=f"{b_s}^{e_s} = {w_s} (in {student_line})",
            why_incorrect=why,
            rule_violated=m.rule,
            correct_step=corr_chain,
            how_to_arrive=how,
            how_to_avoid=f"Whenever you square a number like {b_s}², say '{b_s} times {b_s}' out loud before writing it — never multiply the base by 2.",
            concept_title=m.concept,
            concept_explanation=f"An exponent tells you how many times to multiply the base by ITSELF. For example, {b_s}² = {b_s} × {b_s} = {r_s}, whereas {b_s} × 2 = {w_s} only adds {b_s} twice.",
            concept_example="2² = 2 × 2 = 4   ·   3² = 3 × 3 = 9   ·   4² = 4 × 4 = 16   ·   5² = 5 × 5 = 25",
            mini_practice_prompt="Evaluate: 4² − 5(4) + 4",
            mini_practice_answer="0",
            harder_practice_prompt="Evaluate: (−3)² − 2(−3) − 15",
            harder_practice_answer="0",
            simple_steps=simple,
            encouragement="Your algebra and factorisation are genuinely strong! Catching this tiny squaring slip will save you easy marks in CBSE board checks.",
        )

    # Generic numeric verification arithmetic slip
    if numeric_slip is not None:
        corr_s = f"{numeric_slip.left_text} = {mv.fmt(numeric_slip.expected_value)}"
        return TeacherExplanationOut(
            headline=f"Your method is right — check the arithmetic in Step {first_error}",
            overall_summary=overall,
            what_student_wrote=f"{numeric_slip.left_text} = {numeric_slip.right_text}",
            why_incorrect=f"SymPy evaluates {numeric_slip.left_text} to {mv.fmt(numeric_slip.expected_value)}, whereas {numeric_slip.right_text} equals {mv.fmt(numeric_slip.actual_value)}.",
            rule_violated=m.rule,
            correct_step=corr_s,
            how_to_arrive=[
                f"Evaluate each term in {numeric_slip.left_text} one by one (powers first, then multiplication, then addition/subtraction).",
                f"Combine the terms carefully to get {mv.fmt(numeric_slip.expected_value)}.",
            ],
            how_to_avoid="Follow BODMAS strictly: calculate brackets and powers first, then multiply, and add/subtract last.",
            concept_title=m.concept,
            concept_explanation="Order of operations (BODMAS) keeps numeric checks accurate: Powers → Multiplication/Division → Addition/Subtraction.",
            concept_example=m.micro_example or "2² − 5(2) + 6 = 4 − 10 + 6 = 0",
            mini_practice_prompt="Evaluate: 3² − 4(3) + 3",
            mini_practice_answer="0",
            harder_practice_prompt="Evaluate: 2(4)² − 7(4) − 4",
            harder_practice_answer="0",
            simple_steps=[
                f"Break {numeric_slip.left_text} into individual terms.",
                "Calculate each term separately, keeping its + or − sign.",
                f"Add the results together to get {mv.fmt(numeric_slip.expected_value)}.",
            ],
            encouragement="Your setup is solid — double-checking one term at a time makes arithmetic errors disappear!",
        )

    # General algebraic mistake (transposition, distribution, binomial square, factorisation, etc.)
    t0 = m.traps[0] if m.traps else None
    t1 = m.traps[1] if len(m.traps) > 1 else None
    corr_hint = sympy_solution[min(first_error, len(sympy_solution) - 1)] if sympy_solution else f"A valid rewrite of {prev_text}"
    return TeacherExplanationOut(
        headline=f"Let's fix Step {first_error}: {m.name}",
        overall_summary=overall,
        what_student_wrote=student_line,
        why_incorrect=f"{m.explanation} Specifically, {classification.detail}.",
        rule_violated=m.rule,
        correct_step=corr_hint,
        how_to_arrive=[
            f"Look back at the last valid line: {prev_text}",
            f"Apply the rule: {m.rule}",
            f"Check your rewritten line by substituting a test number to confirm both lines still agree.",
        ],
        how_to_avoid=f"Pause after applying {m.concept.lower()} and quickly check signs and every term before moving to the next line.",
        concept_title=m.concept,
        concept_explanation=f"{m.rule} {m.explanation}",
        concept_example=m.micro_example or prev_text,
        mini_practice_prompt=t0.prompt if t0 else "Solve: x + 7 = 12",
        mini_practice_answer=t0.answer if t0 else "5",
        harder_practice_prompt=t1.prompt if t1 else None,
        harder_practice_answer=t1.answer if t1 else None,
        simple_steps=[h.format(step=first_error) for h in m.hints.get("simple", [])[:3]],
        encouragement="Every mistake you spot and understand now is a mark you'll keep in your Class 10 board exam!",
    )


# ------------------------------------------------------------------ main entry

def analyse(question_expr: str, steps: list[dict], problem_type: str) -> MistakeReport:
    """steps: [{"text": "...", "unclear": bool, "confidence": float}] in notebook order."""
    mode = "expression" if problem_type == "simplify" else "equation"
    chain_text = [question_expr] + [s["text"] for s in steps]

    try:
        start = mv.parse_step(question_expr, mode)
    except mv.MathParseError as exc:
        return MistakeReport(status="needs_clarification", steps=[], clarification=(
            f"TIKO couldn't read the question itself ({exc}). Could you type it in?"),
            clarify_index=0)

    analysed: list[AnalysedStep] = [AnalysedStep(index=0, text=question_expr, status="given",
                                                 note="The question")]
    prev: mv.ParsedStep = start
    prev_text: str = question_expr
    prev_index: int = 0
    prev_ok = True
    first_error: Optional[int] = None
    first_error_prev_text: Optional[str] = None
    first_error_line: Optional[str] = None
    first_error_self_contained = False
    first_error_slip: Optional[mv.NumericSlip] = None
    first_error_check_ctx: Optional[tuple[str, sp.Expr]] = None
    classification: Optional[Classification] = None
    counter: Optional[mv.Counterexample] = None
    custom_counter_out: Optional[CounterexampleOut] = None
    var = start.symbols[0] if len(start.symbols) == 1 else None

    active_branches: Optional[list[_ActiveBranch]] = None
    branch_groups_raw: list[tuple[BranchGroupOut, list[_ActiveBranch]]] = []
    uncertain_steps: list[UncertainStepOut] = []
    active_check: Optional[tuple[str, sp.Expr]] = None
    in_check_section = False

    for i, s in enumerate(steps, start=1):
        text = s["text"]
        # 0. OCR uncertainty: record it clearly, NEVER guess, and CONTINUE analysing independently readable steps!
        if s.get("unclear") or s.get("confidence", 1.0) < 0.5:
            reason = "Low handwriting confidence — TIKO isn't sure about one or more characters."
            part = mv.uncertain_symbol_hint(text)
            uncertain_steps.append(UncertainStepOut(
                index=i, text=text, reason=reason, uncertain_part=part,
                suggestion=f"Check Step {i} — TIKO read “{text}”. Confirm or edit it to verify this step.",
            ))
            analysed.append(AnalysedStep(index=i, text=text, status="unreadable",
                                         note=f"Uncertain handwriting ({part}). TIKO kept checking your other readable steps."))
            continue

        # 0b. Root conclusion line (e.g. "\therefore The roots are 3 and 2.")
        if mode != "expression":
            concl = mv.parse_conclusion(text)
            if concl is not None and var is not None:
                try:
                    expected_sol = mv.solution_set(start, var)
                    claimed_set = sp.FiniteSet(*concl.values)
                    if isinstance(expected_sol, sp.FiniteSet) and claimed_set == expected_sol:
                        st_c = "correct" if prev_ok else "carried"
                        analysed.append(AnalysedStep(
                            index=i, text=text, status=st_c,
                            note="Verified: your stated roots match all solutions of the original equation.",
                        ))
                    else:
                        if first_error is None:
                            first_error = i
                            first_error_line = text
                            first_error_prev_text = prev_text
                            classification = Classification("invalid_step", "the stated roots do not match the equation's solutions")
                            m_err = get_misconception("invalid_step")
                            analysed.append(AnalysedStep(index=i, text=text, status="first_error",
                                                         note=classification.detail, rule=m_err.rule, misconception_id=m_err.id))
                        else:
                            analysed.append(AnalysedStep(index=i, text=text, status="another_error",
                                                         note="Stated roots do not match the equation's solutions."))
                        prev_ok = False
                except Exception:  # noqa: BLE001
                    analysed.append(AnalysedStep(index=i, text=text, status="unverified", note="Summary statement"))
                continue

            # 0c. Verification header (e.g. "Check: Put x = 2 in given eqn:", "Put x = 3:")
            chk_hdr = mv.parse_check_header(text)
            if chk_hdr is not None:
                active_check = (chk_hdr.var_name, chk_hdr.value)
                in_check_section = True
                analysed.append(AnalysedStep(
                    index=i, text=text, status="correct",
                    note=f"Verification check: substituting {chk_hdr.var_name} = {mv.fmt(chk_hdr.value)} into the equation.",
                ))
                continue

            # 0d. Numeric evaluation / verification chain (e.g. "(3)^2 - 5(3) + 6 = 6 - 15 + 6 = -3 != 0")
            eval_chain = mv.parse_eval_chain(text)
            if eval_chain is not None:
                in_check_section = True
                slip = mv.diagnose_eval_chain(eval_chain)
                if slip is None:
                    # All numeric equalities/inequalities in the chain hold!
                    final_val = eval_chain.segments[-1][1]
                    who = f"for {active_check[0]} = {mv.fmt(active_check[1])} " if active_check else ""
                    analysed.append(AnalysedStep(
                        index=i, text=text, status="correct",
                        note=f"Verification {who}checks out completely ({mv.fmt(final_val)} = {mv.fmt(final_val)} ✓).",
                    ))
                else:
                    mid = "exponent_power" if slip.kind == "exponent_power" else "arithmetic"
                    m_err = get_misconception(mid)
                    if slip.kind == "exponent_power" and slip.base is not None and slip.exp is not None:
                        b_s, e_s = mv.fmt(slip.base), mv.fmt(slip.exp)
                        detail_msg = (f"{b_s}^{e_s} was calculated as {mv.fmt(slip.wrong_power)} instead of "
                                      f"{mv.fmt(slip.right_power)} ({b_s} × {b_s}). "
                                      f"With {mv.fmt(slip.right_power)}, {slip.corrected_next} = {mv.fmt(slip.corrected_final)}.")
                    else:
                        detail_msg = (f"{slip.left_text} equals {mv.fmt(slip.expected_value)}, "
                                      f"not {mv.fmt(slip.actual_value)}.")
                    if first_error is None:
                        first_error = i
                        first_error_line = text
                        first_error_prev_text = slip.left_text
                        first_error_self_contained = True
                        first_error_slip = slip
                        first_error_check_ctx = active_check
                        classification = Classification(mid, detail_msg)
                        custom_counter_out = CounterexampleOut(
                            assignment={active_check[0]: mv.fmt(active_check[1])} if active_check else {"value": mv.fmt(slip.expected_value)},
                            prev_left=mv.fmt(slip.expected_value), prev_right="", prev_holds=True,
                            curr_left=mv.fmt(slip.actual_value), curr_right="", curr_holds=False,
                            kind="value",
                            summary=f"{slip.left_text} works out to {mv.fmt(slip.expected_value)}, whereas {slip.right_text} gives {mv.fmt(slip.actual_value)}.",
                        )
                        analysed.append(AnalysedStep(
                            index=i, text=text, status="first_error",
                            note=detail_msg, rule=m_err.rule, misconception_id=m_err.id,
                        ))
                    else:
                        analysed.append(AnalysedStep(
                            index=i, text=text, status="another_error",
                            note=detail_msg, rule=m_err.rule, misconception_id=m_err.id,
                        ))
                    prev_ok = False
                continue

        try:
            parsed = mv.parse_step_or_branches(text, mode if mode == "expression" else "auto")
        except mv.MathParseError as exc:
            part = mv.uncertain_symbol_hint(text)
            if first_error is None:
                uncertain_steps.append(UncertainStepOut(
                    index=i, text=text, reason=str(exc), uncertain_part=part,
                    suggestion=f"Step {i} ({part}) needs a quick check — rewrite it so TIKO can verify it.",
                ))
                analysed.append(AnalysedStep(index=i, text=text, status="unreadable",
                                             note=f"Could not verify yet ({exc}). TIKO continued checking other readable steps."))
            else:
                analysed.append(AnalysedStep(index=i, text=text, status="unverified", note=str(exc)))
            continue

        # ---------------- CASE 1: OR-connected alternative equations on one line ----------------
        if isinstance(parsed, mv.ParsedBranches):
            branches_in = parsed.branches
            b_var = var
            if b_var is None:
                all_syms = set().union(*(set(b.symbols) for b in branches_in), set(prev.symbols))
                if len(all_syms) == 1:
                    b_var = next(iter(all_syms))
            if b_var is None:
                if first_error is None:
                    uncertain_steps.append(UncertainStepOut(
                        index=i, text=text, reason="Multiple unknowns in OR-branches",
                        uncertain_part="Multiple variables", suggestion=f"Check Step {i} so TIKO can verify each branch.",
                    ))
                    analysed.append(AnalysedStep(index=i, text=text, status="unverified",
                                                 note="Cannot verify OR-branches with multiple unknowns yet."))
                else:
                    analysed.append(AnalysedStep(index=i, text=text, status="unverified", note="Multiple unknowns"))
                continue

            # 1A. Opening a new branch split (e.g. (x - 3)(x + 1) = 0 -> x - 3 = 0 or x + 1 = 0)
            if active_branches is None:
                try:
                    prev_sol = mv.solution_set(prev, b_var)
                    b_sols = [mv.solution_set(b, b_var) for b in branches_in]
                    union_sol = sp.Union(*b_sols)
                except Exception as exc:  # noqa: BLE001
                    uncertain_steps.append(UncertainStepOut(
                        index=i, text=text, reason=str(exc), uncertain_part="Branch expression",
                        suggestion=f"Check Step {i} so TIKO can verify the branch split.",
                    ))
                    analysed.append(AnalysedStep(index=i, text=text, status="unverified", note=str(exc)))
                    continue

                is_zpp = _is_zero_product(prev, branches_in, b_var)
                prop_name = "Zero-Product Property" if is_zpp else "Alternative Cases (OR)"
                split_valid = (union_sol == prev_sol) and all(bs != sp.EmptySet for bs in b_sols)

                new_active: list[_ActiveBranch] = []
                line_status: str = "correct" if prev_ok else "carried"
                line_note: str = ""
                line_rule: Optional[str] = None
                line_mid: Optional[str] = None

                if split_valid:
                    st_val = "correct" if prev_ok else "carried"
                    for j, b in enumerate(branches_in):
                        bid = chr(ord("A") + j)
                        blabel = f"Branch {bid}"
                        bnote = (f"Valid case from {prop_name}." if prev_ok
                                 else "Valid split — carries forward the earlier mistake.")
                        new_active.append(_ActiveBranch(
                            id=bid, label=blabel, source_index=i, curr=b, curr_text=b.raw, ok=prev_ok,
                            steps=[BranchStepOut(source_index=i, text=b.raw, status=st_val, note=bnote)],
                        ))
                    if prev_ok:
                        if len(branches_in) == 2 and is_zpp:
                            summary = "Great! You split the quadratic equation into two possible cases. Let's check both branches."
                        else:
                            summary = f"Great! You split the equation into {len(branches_in)} possible cases ({prop_name}). Let's check each branch."
                        line_note = summary
                    else:
                        summary = f"Split into {len(branches_in)} branches ({prop_name}), carrying forward an earlier mistake."
                        line_note = summary
                else:
                    bad_indices = [j for j, bs in enumerate(b_sols) if bs == sp.EmptySet or not bs.is_subset(prev_sol)]
                    missing_roots = prev_sol - union_sol
                    summary = "Check your branches — at least one branch doesn't match the equation before it."
                    for j, b in enumerate(branches_in):
                        bid = chr(ord("A") + j)
                        blabel = f"Branch {bid}"
                        is_bad = j in bad_indices or (not bad_indices and j == len(branches_in) - 1)
                        if not is_bad:
                            st_b = "correct" if prev_ok else "carried"
                            b_step = BranchStepOut(source_index=i, text=b.raw, status=st_b,
                                                   note="Matches a valid root of the previous equation.")
                            new_active.append(_ActiveBranch(id=bid, label=blabel, source_index=i,
                                                            curr=b, curr_text=b.raw, ok=prev_ok, steps=[b_step]))
                        else:
                            c_err = classify(prev_text, b.raw, mode, prev, b)
                            if bad_indices:
                                detail_b = f"{blabel} ({b.raw}) doesn't match the factors of {prev_text}"
                            else:
                                detail_b = f"Missing root ({missing_roots}) when splitting {prev_text} into branches"
                            m_err = get_misconception(c_err.id)
                            if first_error is None:
                                first_error = i
                                first_error_line = text
                                first_error_prev_text = prev_text
                                classification = Classification(c_err.id, detail_b)
                                counter = mv.find_counterexample(prev, b)
                                st_b = "first_error"
                                line_status = "first_error"
                                line_note = detail_b
                                line_rule = m_err.rule
                                line_mid = m_err.id
                            else:
                                st_b = "another_error"
                                if line_status != "first_error":
                                    line_status = "another_error"
                                    line_note = detail_b
                                    line_rule = m_err.rule
                                    line_mid = m_err.id
                            b_step = BranchStepOut(source_index=i, text=b.raw, status=st_b,
                                                   note=detail_b, rule=m_err.rule, misconception_id=m_err.id)
                            new_active.append(_ActiveBranch(id=bid, label=blabel, source_index=i,
                                                            curr=b, curr_text=b.raw, ok=False, steps=[b_step]))
                    prev_ok = False

                grp = BranchGroupOut(
                    parent_index=prev_index, parent_text=prev_text, split_index=i,
                    source_text=text, property_name=prop_name, summary=summary, branches=[],
                )
                active_branches = new_active
                branch_groups_raw.append((grp, new_active))
                analysed.append(AnalysedStep(
                    index=i, text=text, status=line_status, note=line_note,
                    rule=line_rule, misconception_id=line_mid,
                    branches=[b.raw for b in branches_in],
                ))
                continue

            # 1B. Continuing parallel branches on one OR-line (e.g. x = 3 or x = -1)
            if len(branches_in) == len(active_branches):
                perm = _match_branch_permutation(active_branches, branches_in, b_var)
                line_status = "correct" if prev_ok else "carried"
                line_notes: list[str] = []
                line_rule = None
                line_mid = None
                for k, ab in enumerate(active_branches):
                    b_eq = branches_in[perm[k]]
                    eq_b = mv.steps_equivalent(ab.curr, b_eq, b_var)
                    if eq_b.verdict == "equivalent":
                        st_b = "correct" if (ab.ok and prev_ok) else "carried"
                        bnote = (f"Follows correctly from {ab.curr_text}." if st_b == "correct"
                                 else "Correct working — carries forward an earlier mistake.")
                        ab.steps.append(BranchStepOut(source_index=i, text=b_eq.raw, status=st_b, note=bnote))
                        line_notes.append(f"{ab.label}: {b_eq.raw} ✓")
                    else:
                        c_err = classify(ab.curr_text, b_eq.raw, mode, ab.curr, b_eq)
                        m_err = get_misconception(c_err.id)
                        detail_b = f"{ab.label}: {c_err.detail}"
                        if first_error is None:
                            first_error = i
                            first_error_line = text
                            first_error_prev_text = ab.curr_text
                            classification = Classification(c_err.id, detail_b)
                            counter = mv.find_counterexample(ab.curr, b_eq)
                            st_b = "first_error"
                            line_status = "first_error"
                            line_rule = m_err.rule
                            line_mid = m_err.id
                        else:
                            st_b = "another_error"
                            if line_status != "first_error":
                                line_status = "another_error"
                                line_rule = m_err.rule
                                line_mid = m_err.id
                        ab.steps.append(BranchStepOut(source_index=i, text=b_eq.raw, status=st_b,
                                                      note=c_err.detail, rule=m_err.rule, misconception_id=m_err.id))
                        ab.ok = False
                        prev_ok = False
                        line_notes.append(f"{ab.label}: {c_err.detail}")
                    ab.curr = b_eq
                    ab.curr_text = b_eq.raw
                analysed.append(AnalysedStep(
                    index=i, text=text, status=line_status,
                    note=" · ".join(line_notes), rule=line_rule, misconception_id=line_mid,
                    branches=[branches_in[perm[k]].raw for k in range(len(active_branches))],
                ))
                continue

            # 1C. Different number of branches than currently open
            try:
                cur_union = sp.Union(*[mv.solution_set(ab.curr, b_var) for ab in active_branches])
                new_union = sp.Union(*[mv.solution_set(b, b_var) for b in branches_in])
            except Exception as exc:  # noqa: BLE001
                uncertain_steps.append(UncertainStepOut(
                    index=i, text=text, reason=str(exc), uncertain_part="Branch mismatch",
                    suggestion=f"Check Step {i} so TIKO can match its branches.",
                ))
                analysed.append(AnalysedStep(index=i, text=text, status="unverified", note=str(exc)))
                continue
            if new_union == cur_union:
                st_l = "correct" if prev_ok else "carried"
                analysed.append(AnalysedStep(index=i, text=text, status=st_l,
                                             note="Alternative cases match the same solution set.",
                                             branches=[b.raw for b in branches_in]))
            else:
                if first_error is None:
                    first_error = i
                    first_error_line = text
                    first_error_prev_text = " or ".join(ab.curr_text for ab in active_branches)
                    classification = Classification("invalid_step", "the combined solutions of these branches changed")
                    counter = mv.find_counterexample(prev, branches_in[0])
                    m_err = get_misconception("invalid_step")
                    analysed.append(AnalysedStep(index=i, text=text, status="first_error",
                                                 note=classification.detail, rule=m_err.rule, misconception_id=m_err.id,
                                                 branches=[b.raw for b in branches_in]))
                else:
                    analysed.append(AnalysedStep(index=i, text=text, status="another_error",
                                                 note="the combined solutions of these branches changed",
                                                 branches=[b.raw for b in branches_in]))
                prev_ok = False
            continue

        # ---------------- CASE 2: Single equation while branches are open ----------------
        curr = parsed
        if active_branches is not None and not in_check_section:
            b_var = var or (curr.symbols[0] if len(curr.symbols) == 1 else None)
            matched: Optional[_ActiveBranch] = None
            unsolved = [ab for ab in active_branches if not _is_solved(ab.curr, b_var)]
            for pool in (unsolved, active_branches):
                for ab in pool:
                    if mv.steps_equivalent(ab.curr, curr, b_var).verdict == "equivalent":
                        matched = ab
                        break
                if matched is not None:
                    break

            if matched is not None:
                st_b = "correct" if (matched.ok and prev_ok) else "carried"
                bnote = (f"Follows correctly from {matched.curr_text}." if st_b == "correct"
                         else "Correct working — carries forward an earlier mistake.")
                matched.steps.append(BranchStepOut(source_index=i, text=text, status=st_b, note=bnote))
                matched.curr = curr
                matched.curr_text = text
                analysed.append(AnalysedStep(
                    index=i, text=text, status=st_b, note=f"{matched.label}: {bnote}",
                    branch_id=matched.id, branch_label=matched.label,
                ))
                continue

            target_b = unsolved[0] if unsolved else active_branches[-1]
            c_err = classify(target_b.curr_text, text, mode, target_b.curr, curr)
            m_err = get_misconception(c_err.id)
            detail_b = f"{target_b.label}: {c_err.detail}"
            if first_error is None:
                first_error = i
                first_error_line = text
                first_error_prev_text = target_b.curr_text
                classification = Classification(c_err.id, detail_b)
                counter = mv.find_counterexample(target_b.curr, curr)
                st_b = "first_error"
            else:
                st_b = "another_error"
            target_b.steps.append(BranchStepOut(source_index=i, text=text, status=st_b,
                                                note=c_err.detail, rule=m_err.rule, misconception_id=m_err.id))
            target_b.curr = curr
            target_b.curr_text = text
            target_b.ok = False
            prev_ok = False
            analysed.append(AnalysedStep(
                index=i, text=text, status=st_b, note=detail_b,
                rule=m_err.rule, misconception_id=m_err.id,
                branch_id=target_b.id, branch_label=target_b.label,
            ))
            continue

        # ---------------- CASE 3: Standard sequential step (existing behaviour preserved) ----------------
        eq = mv.steps_equivalent(prev, curr, var)
        if eq.verdict == "unknown":
            if first_error is None:
                uncertain_steps.append(UncertainStepOut(
                    index=i, text=text, reason=eq.reason, uncertain_part="Unverified transformation",
                    suggestion=f"Check Step {i} — TIKO couldn't verify it with certainty ({eq.reason}).",
                ))
                analysed.append(AnalysedStep(index=i, text=text, status="unverified", note=eq.reason))
            else:
                analysed.append(AnalysedStep(index=i, text=text, status="unverified", note=eq.reason))
        elif eq.verdict == "equivalent":
            status = "correct" if prev_ok else "carried"
            note = "Follows correctly from the line before." if prev_ok else \
                "Correct working — but it carries forward the earlier mistake."
            analysed.append(AnalysedStep(index=i, text=text, status=status, note=note))
            prev = curr
            prev_text = text
            prev_index = i
        else:
            if first_error is None:
                first_error = i
                first_error_line = text
                first_error_prev_text = prev_text
                classification = classify(prev_text, text, mode, prev, curr)
                counter = mv.find_counterexample(prev, curr)
                m = get_misconception(classification.id)
                analysed.append(AnalysedStep(index=i, text=text, status="first_error",
                                             note=classification.detail, rule=m.rule,
                                             misconception_id=m.id))
            else:
                c2 = classify(prev_text, text, mode, prev, curr)
                analysed.append(AnalysedStep(index=i, text=text, status="another_error", note=c2.detail,
                                             rule=get_misconception(c2.id).rule, misconception_id=c2.id))
            prev_ok = False
            prev = curr
            prev_text = text
            prev_index = i

    final_groups = _finalise_branches(branch_groups_raw, start, question_expr, var)
    sol_lines = mv.build_solution(start, var)
    correct_count = sum(1 for a in analysed if a.status == "correct")

    # Non-blocking uncertainty: if an uncertain step occurred and NO mistake was confirmed (or the uncertain step
    # came before an algebraic mistake that depended on it), request clarification while preserving ALL verified steps & insights!
    uncertain_before_err = bool(uncertain_steps and first_error is not None and uncertain_steps[0].index < first_error)

    if first_error is None:
        if uncertain_steps:
            u0 = uncertain_steps[0]
            msg = (f"I couldn't read step {u0.index} clearly ({u0.uncertain_part}). "
                   f"Is it “{u0.text}”? Please confirm or edit it — TIKO already verified {correct_count} other readable step(s).")
            return MistakeReport(
                status="needs_clarification", steps=analysed, clarification=msg, clarify_index=u0.index,
                solution=sol_lines, branch_groups=final_groups, uncertain_steps=uncertain_steps,
            )
        final_note = None
        if active_branches is not None:
            all_solved = all(_is_solved(ab.curr, var) for ab in active_branches)
            if not all_solved:
                final_note = "Great! You split the equation into valid branches — now solve each branch to find the final values."
        else:
            last = prev
            if last.kind == "equation" and var is not None:
                solved = _is_solved(last, var)
                if not solved:
                    final_note = "Every step is correct so far — you just haven't reached the final answer yet."
        return MistakeReport(status="all_correct", steps=analysed, note=final_note,
                             solution=sol_lines, branch_groups=final_groups)

    m = get_misconception(classification.id)
    teacher = _build_teacher_explanation(
        question_expr=question_expr, start=start, var=var, correct_count=correct_count,
        branch_groups=final_groups, first_error=first_error,
        student_line=first_error_line or chain_text[first_error],
        prev_text=first_error_prev_text or chain_text[first_error - 1],
        classification=classification, m=m,
        numeric_slip=first_error_slip, check_ctx=first_error_check_ctx,
        sympy_solution=sol_lines,
    )
    ce = custom_counter_out
    if ce is None and counter:
        ce = CounterexampleOut(assignment={k: mv.fmt(sp.nsimplify(v)) for k, v in counter.assignment.items()},
                               prev_left=counter.prev_left, prev_right=counter.prev_right,
                               prev_holds=counter.prev_holds, curr_left=counter.curr_left,
                               curr_right=counter.curr_right, curr_holds=counter.curr_holds,
                               kind=counter.kind, summary=counter.summary)

    # If an unclear step came before an algebraic error that wasn't self-contained, ask for clarification first
    # while STILL returning the branch tree & teacher explanation so nothing useful is blocked.
    if uncertain_before_err and not first_error_self_contained:
        u0 = uncertain_steps[0]
        msg = (f"Step {u0.index} (“{u0.text}”) looks uncertain ({u0.uncertain_part}). "
               f"Please confirm it first so TIKO can be 100% sure about Step {first_error}.")
        return MistakeReport(
            status="needs_clarification", steps=analysed, clarification=msg, clarify_index=u0.index,
            solution=sol_lines, branch_groups=final_groups, uncertain_steps=uncertain_steps,
            teacher_explanation=teacher,
        )

    return MistakeReport(
        status="mistake_found", steps=analysed, first_error_index=first_error,
        misconception_id=m.id, misconception_name=m.name, concept=m.concept,
        category=m.category, rule=m.rule, detail=classification.detail,
        counterexample=ce, solution=sol_lines,
        previous_text=first_error_prev_text or chain_text[first_error - 1],
        clarify_index=uncertain_steps[0].index if uncertain_steps else None,
        branch_groups=final_groups, uncertain_steps=uncertain_steps,
        teacher_explanation=teacher,
    )


def _pending(steps: list[dict], i: int) -> list[AnalysedStep]:
    return [AnalysedStep(index=j, text=s["text"], status="pending", note="Not checked yet")
            for j, s in enumerate(steps[i:], start=i + 1)]
