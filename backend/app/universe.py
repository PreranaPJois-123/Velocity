"""
universe.py — Alternate Universe: a branching lab for one equation. Fully deterministic (SymPy, no AI).

From one equation (e.g. 2(x + 3) = 14) it builds the correct path and every common-mistake path
that applies — wrong distribution, keeping the sign when transposing, inverted division,
(a+b)^2 = a^2 + b^2, dividing both sides by x — solves each universe with SymPy, and checks the
answer it reaches by substituting it into the ORIGINAL equation.

The experiment endpoint lets a student apply an operation to both sides (or, deliberately, to
one side only) and see whether the solution set survives.
"""
from __future__ import annotations

import re
from typing import Literal, Optional

import sympy as sp
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from . import math_validator as mv

router = APIRouter(prefix="/api/universe", tags=["alternate universe"])

PRESETS = [
    {"equation": "2(x + 3) = 14", "label": "Distribution"},
    {"equation": "3x + 5 = 20", "label": "Transposing"},
    {"equation": "4(2x - 1) = 3(x + 2)", "label": "Both sides"},
    {"equation": "(x + 2)^2 = 25", "label": "Squaring"},
    {"equation": "x^2 = 5x", "label": "Lost root"},
]


class UniverseIn(BaseModel):
    equation: str = Field(..., min_length=3, max_length=80)


class ExperimentIn(BaseModel):
    equation: str = Field(..., min_length=3, max_length=80)
    operation: Literal["add", "subtract", "multiply", "divide", "expand", "square"]
    value: str = Field("", max_length=20)
    where: Literal["both", "left"] = "both"


# ------------------------------------------------------------------ parsing (same safety rules as math_validator)

def _side(text: str, table: dict, evaluate: bool) -> sp.Expr:
    text = text.strip()
    text = re.sub(r"(?<![a-zA-Z])([a-zA-Z]{2,})(?![a-zA-Z(])", lambda m: "*".join(m.group(1)) if m.group(1) != "sqrt" else m.group(1), text)
    try:
        return mv.parse_expr(text, local_dict=table, global_dict={"__builtins__": {}, **mv._SAFE_GLOBALS},
                             transformations=mv.TRANSFORMS, evaluate=evaluate)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(400, f"Velocity couldn't read “{text}”. Use numbers, one letter like x, + − × ÷, ^ and brackets.") from exc


def parse(equation: str, evaluate: bool = False) -> tuple[sp.Expr, sp.Expr, sp.Symbol]:
    t = mv.normalise(equation)
    if not mv._ALLOWED.match(t) or len(t) > mv._MAX_LEN:
        raise HTTPException(400, "Use only numbers, one letter, + − × ÷, ^ and brackets.")
    if t.count("=") != 1:
        raise HTTPException(400, "Write one equation with exactly one “=”.")
    table = mv._symbol_table(t)
    l, r = t.split("=")
    lhs, rhs = _side(l, table, evaluate), _side(r, table, evaluate)
    syms = sorted((sp.sympify(lhs).free_symbols | sp.sympify(rhs).free_symbols), key=str)
    if len(syms) != 1:
        raise HTTPException(400, "Alternate Universe works with one unknown (like x).")
    return lhs, rhs, syms[0]


def _ev(e: sp.Expr) -> sp.Expr:
    return sp.sympify(e).doit()


def _eq(l: sp.Expr, r: sp.Expr) -> str:
    return f"{mv.fmt(sp.expand(_ev(l)))} = {mv.fmt(sp.expand(_ev(r)))}"


def _roots(l: sp.Expr, r: sp.Expr, x: sp.Symbol) -> Optional[list]:
    s = sp.solveset(sp.Eq(_ev(l), _ev(r)), x, domain=sp.S.Reals)
    return sorted(s, key=lambda v: float(sp.N(v))) if isinstance(s, sp.FiniteSet) else None


def _check(roots, ol, orr, x) -> list[dict]:
    out = []
    for v in roots or []:
        L, R = sp.simplify(_ev(ol).subs(x, v)), sp.simplify(_ev(orr).subs(x, v))
        out.append({"value": f"{x} = {mv.fmt(v)}", "left": mv.fmt(L), "right": mv.fmt(R), "holds": bool(sp.simplify(L - R) == 0)})
    return out


def _path(l, r, x) -> list[str]:
    """A clean SymPy solving path for an already-evaluated equation."""
    start = mv.ParsedStep(_eq(l, r), "equation", sp.expand(_ev(l)), sp.expand(_ev(r)), [x])
    return mv.build_solution(start, x)


# ------------------------------------------------------------------ mistakes (each returns a wrong (lhs, rhs) or None)

def _bad_distribution(e: sp.Expr):
    """c(a + b) -> c·a + b : multiply only the first term."""
    hit = [False]

    def rule(m):
        if isinstance(m, sp.Mul):
            nums = [a for a in m.args if a.is_number]
            adds = [a for a in m.args if isinstance(a, sp.Add)]
            if nums and len(adds) == 1 and len(m.args) == 2:
                hit[0] = True
                first, *rest = sp.Add.make_args(adds[0])
                return sp.Add(nums[0] * first, *rest, evaluate=False)
        return m
    new = e.replace(lambda m: isinstance(m, sp.Mul), rule)
    return new if hit[0] else None


def _bad_square(e: sp.Expr):
    """(a + b)^2 -> a^2 + b^2"""
    hit = [False]

    def rule(m):
        if isinstance(m, sp.Pow) and m.exp == 2 and isinstance(m.base, sp.Add):
            hit[0] = True
            return sp.Add(*[t ** 2 for t in sp.Add.make_args(m.base)], evaluate=False)
        return m
    new = e.replace(lambda m: isinstance(m, sp.Pow), rule)
    return new if hit[0] else None


def build(equation: str) -> dict:
    ul, ur, x = parse(equation, evaluate=False)
    el, er = sp.expand(_ev(ul)), sp.expand(_ev(ur))
    original = mv.normalise(equation).replace("*", "×")
    true_roots = _roots(ul, ur, x)
    if true_roots is None:
        raise HTTPException(400, "That equation has no finite list of real solutions to explore.")
    branches = []

    def add(kind, title, decision, misconception, explanation, wrong_l, wrong_r, first_line):
        roots = _roots(wrong_l, wrong_r, x)
        steps = [first_line] + [s for s in _path(wrong_l, wrong_r, x)[1:]]
        branches.append({
            "id": f"b{len(branches)}", "kind": kind, "title": title, "decision": decision,
            "misconception": misconception, "explanation": explanation,
            "steps": [s for i, s in enumerate(steps) if i == 0 or s.replace(' ', '') != steps[i - 1].replace(' ', '')],
            "answers": [f"{x} = {mv.fmt(v)}" for v in roots] if roots is not None else [],
            "checks": _check(roots, ul, ur, x),
        })
        _verdict(branches[-1], roots)

    def _verdict(b, roots):
        missing = [v for v in true_roots if not any(sp.simplify(v - w) == 0 for w in (roots or []))]
        extra = [c for c in b["checks"] if not c["holds"]]
        b["missing"] = [f"{x} = {mv.fmt(v)}" for v in missing]
        b["verdict"] = "wrong" if extra or roots is None else "incomplete" if missing else "valid"

    # the correct universe
    exp_line = f"{mv.fmt(el)} = {mv.fmt(er)}"
    add("correct", "Correct path", "Apply every rule to every term, on both sides", None,
        "Each step keeps exactly the same solutions as the original equation.", el, er, exp_line)
    if branches[0]["steps"][0].replace(" ", "") != original.replace(" ", ""):
        branches[0]["steps"].insert(0, original)

    # wrong distribution
    for side in ("l", "r"):
        src = ul if side == "l" else ur
        bad = _bad_distribution(src)
        if bad is not None:
            wl, wr = (bad, ur) if side == "l" else (ul, bad)
            add("mistake", "Partial distribution", "Multiply the bracket by only its first term",
                "Distribution error", "The number outside a bracket must multiply EVERY term inside it.",
                sp.expand(_ev(wl)), sp.expand(_ev(wr)), f"{mv.fmt(_ev(wl))} = {mv.fmt(_ev(wr))}")
            break

    # (a+b)^2 = a^2 + b^2
    for side in ("l", "r"):
        src = ul if side == "l" else ur
        bad = _bad_square(src)
        if bad is not None:
            wl, wr = (bad, ur) if side == "l" else (ul, bad)
            add("mistake", "Squaring term by term", "Write (a + b)² as a² + b²",
                "Binomial square error", "(a + b)² = a² + 2ab + b². The middle term 2ab is easy to forget.",
                sp.expand(_ev(wl)), sp.expand(_ev(wr)), f"{mv.fmt(_ev(wl))} = {mv.fmt(_ev(wr))}")
            break

    poly = sp.Poly(el - er, x)
    if poly.degree() == 1:
        # move constants: keep the sign (wrong) vs change it
        const = el.as_independent(x)[0]
        var_part = el - const
        if const != 0:
            add("mistake", "Kept the sign when moving", f"Move {mv.fmt(const)} across “=” without changing its sign",
                "Transposition sign error", "A term that moves to the other side of “=” changes its sign (+ becomes −).",
                var_part, er + const, f"{mv.fmt(var_part)} = {mv.fmt(er)} + {mv.fmt(const)}".replace("+ -", "− "))
        a = sp.expand(var_part).coeff(x)
        rhs_c = sp.expand(er - const)
        if a not in (0, 1, -1) and not rhs_c.has(x):
            wrong = sp.Rational(1, 1) * a / rhs_c if rhs_c != 0 else None
            if wrong is not None:
                branches.append({
                    "id": f"b{len(branches)}", "kind": "mistake", "title": "Upside-down division",
                    "decision": f"Divide {mv.fmt(a)} by {mv.fmt(rhs_c)} instead of {mv.fmt(rhs_c)} by {mv.fmt(a)}",
                    "misconception": "Inverse operation error",
                    "explanation": f"From {mv.fmt(a * x)} = {mv.fmt(rhs_c)}, divide the right side BY {mv.fmt(a)}: {x} = {mv.fmt(rhs_c)}/{mv.fmt(a)}.",
                    "steps": [f"{mv.fmt(a * x)} = {mv.fmt(rhs_c)}", f"{x} = {mv.fmt(a)}/{mv.fmt(rhs_c)}", f"{x} = {mv.fmt(sp.nsimplify(wrong))}"],
                    "answers": [f"{x} = {mv.fmt(sp.nsimplify(wrong))}"],
                    "checks": _check([sp.nsimplify(wrong)], ul, ur, x),
                })
                _verdict(branches[-1], [sp.nsimplify(wrong)])
    elif poly.degree() == 2 and poly.all_coeffs()[-1] == 0 and len(poly.all_coeffs()) == 3:
        q = sp.cancel((el - er) / x)
        add("mistake", "Divided both sides by x", f"Cancel {x} from both sides",
            "Lost root", f"Dividing by {x} assumes {x} ≠ 0, so the solution {x} = 0 silently disappears. Factorise instead.",
            q, sp.Integer(0), f"{mv.fmt(q)} = 0")

    return {"equation": original, "input": equation, "variable": str(x),
            "solutions": [f"{x} = {mv.fmt(v)}" for v in true_roots], "branches": branches}


# ------------------------------------------------------------------ routes

@router.get("/presets")
def presets():
    return {"presets": PRESETS}


@router.post("")
def explore(body: UniverseIn):
    """Build the correct universe and every mistake universe for one equation."""
    return build(body.equation)


@router.post("/experiment")
def experiment(body: ExperimentIn):
    """Apply one operation and report whether the equation still has the same solutions."""
    l, r, x = parse(body.equation, evaluate=True)
    before = _roots(l, r, x)
    v = None
    if body.operation in ("add", "subtract", "multiply", "divide"):
        if not body.value.strip():
            raise HTTPException(400, "Enter a value to use.")
        v = _side(mv.normalise(body.value), mv._symbol_table(mv.normalise(body.value)) | {str(x): x}, True)
        if body.operation == "divide" and sp.simplify(v) == 0:
            raise HTTPException(400, "Dividing by zero is not allowed — in any universe.")

    def op(e):
        if body.operation == "add":
            return e + v
        if body.operation == "subtract":
            return e - v
        if body.operation == "multiply":
            return e * v
        if body.operation == "divide":
            return e / v
        if body.operation == "square":
            return e ** 2
        return sp.expand(e)
    nl = op(l)
    nr = op(r) if body.where == "both" else r
    after = _roots(nl, nr, x)
    same = before is not None and after is not None and len(before) == len(after) and \
        all(any(sp.simplify(a - b) == 0 for b in after) for a in before)
    gained = [f"{x} = {mv.fmt(a)}" for a in (after or []) if not any(sp.simplify(a - b) == 0 for b in (before or []))]
    lost = [f"{x} = {mv.fmt(b)}" for b in (before or []) if not any(sp.simplify(a - b) == 0 for a in (after or []))]
    why = ("Both sides changed in the same way, so the balance holds." if same else
           "Only one side changed, so the two sides are no longer balanced." if body.where == "left" else
           "Squaring can add extra (false) solutions." if body.operation == "square" else
           "Multiplying or dividing by an expression containing the unknown can add or remove solutions." if v is not None and v.has(x)
           else "This operation changed the solutions.")
    return {"before": f"{mv.fmt(sp.expand(l))} = {mv.fmt(sp.expand(r))}",
            "after": f"{mv.fmt(sp.simplify(nl))} = {mv.fmt(sp.simplify(nr))}",
            "solutions_before": [f"{x} = {mv.fmt(b)}" for b in before or []],
            "solutions_after": [f"{x} = {mv.fmt(a)}" for a in after or []],
            "equivalent": same, "gained": gained, "lost": lost, "why": why}
