"""
practice_engine.py — checks a student's working for a CBSE chapter question.

The existing mistake_detector verifies one-variable algebra chains. Chapter
questions (HCF, BPT ratios, trigonometry, statistics, probability, two
variables…) need a broader rule, so every curated question carries the FACTS
of the problem (e.g. AD = 2, DB = 3) and its answer — computed by SymPy from
those facts, never typed in by hand. Then:

    every line the student writes must be a TRUE statement given the facts;
    the first line that is not true is the first mistake.

* value / system questions: known names are replaced by their values and each
  '=' in a line is checked (exactly, or within 0.2 % when the student uses decimals).
* solve questions (one unknown): a line must have the same solution set as the
  question (inside the allowed domain, e.g. positive lengths).
* angles are in degrees, so sin 30 = 1/2.

Lines TraceBack can't check (words, a restated question) are marked "not
verified" instead of being guessed at.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Optional

import sympy as sp
from sympy.parsing.sympy_parser import parse_expr

from . import math_validator as mv
from .misconceptions import get as get_misconception
from .schemas import AnalysedStep, CounterexampleOut, MistakeReport


# ------------------------------------------------------------------ question model

@dataclass(frozen=True)
class Question:
    id: str
    chapter: str
    topic: str
    difficulty: str                    # foundation | board | advanced
    prompt: str
    kind: str                          # value | system | solve | factorise | poly
    misconception: str                 # default chapter misconception for a concept error
    solution: tuple                    # a worked, verified solution (shown only at the end)
    knowns: tuple = ()                 # (("AD", "3/2"), ("EC", "AE*DB/AD"), ...) evaluated in order; "A|area" = aliases
    answers: tuple = ()                # value kind: expressions in known names that the student must reach
    var: str = "x"                     # solve kind
    equation: str = ""                 # solve kind (sympy syntax) / poly kind target polynomial
    equations: tuple = ()              # system kind
    vars: tuple = ("x", "y")           # system kind
    domain: str = "real"               # real | positive | gt:<number>
    number: int = 0                    # factorise kind
    pi: str = ""                       # "22/7" or "3.14" when the question fixes π
    wrong: tuple = ()                  # ((name, wrong value expression, misconception id), ...)
    claims: tuple = ()                 # ((("no real",), True, None), (("distinct", "equal"), False, "qe_discriminant"))
    names: tuple = ()                  # symbols shown to the student as "you can use"
    table: Optional[dict] = None       # {"headers": [...], "rows": [[...]]} for statistics
    given: str = ""                    # the "line 0" shown on the Thinking Map


TRIG = ("cosec", "csc", "sin", "cos", "tan", "cot", "sec")
UNITS = ("cm", "mm", "km", "m", "units", "unit", "kg", "litres", "litre", "rs", "s", "h", "degrees", "km/h", "m/s")
WORD_ALLOWED = {"sqrt", "pi", *TRIG}


def _pi(q: Question) -> sp.Expr:
    return sp.nsimplify(q.pi) if q.pi else sp.pi


def _deg(fn):
    return lambda a: fn(sp.pi * sp.nsimplify(a) / 180)


FUNCS = {"sin": _deg(sp.sin), "cos": _deg(sp.cos), "tan": _deg(sp.tan), "cot": _deg(sp.cot),
         "sec": _deg(sp.sec), "cosec": _deg(sp.csc), "csc": _deg(sp.csc), "sqrt": sp.sqrt}


# ------------------------------------------------------------------ facts (knowns) evaluated with SymPy

_FACT_CACHE: dict[str, dict] = {}


def facts(q: Question) -> dict[str, sp.Expr]:
    """name -> exact value, for every alias. Derived values are computed from earlier ones."""
    if q.id in _FACT_CACHE:
        return _FACT_CACHE[q.id]
    env: dict[str, sp.Expr] = {}
    loc = {"pi": _pi(q), "sqrt": sp.sqrt, "gcd": sp.gcd, "lcm": sp.lcm, "Rational": sp.Rational, **FUNCS}
    if q.kind == "system":
        syms = [sp.Symbol(v) for v in q.vars]
        eqs = [sp.Eq(*[sp.sympify(side, locals={**loc, **dict(zip(q.vars, syms))}) for side in e.split("=")])
               for e in q.equations]
        sol = sp.solve(eqs, syms, dict=True)
        assert len(sol) == 1, f"{q.id}: system must have a unique solution"
        for v, s in zip(q.vars, syms):
            env[v] = sp.nsimplify(sol[0][s])
    for spec, expr in q.knowns:
        names = spec.split("|")
        val = sp.nsimplify(sp.sympify(expr, locals={**loc, **{k: v for k, v in env.items() if k.isidentifier()}}))
        for n in names:
            env[n] = val
    _FACT_CACHE[q.id] = env
    return env


def answer_values(q: Question) -> list[sp.Expr]:
    env = facts(q)
    loc = {"pi": _pi(q), "sqrt": sp.sqrt, **FUNCS, **{k: v for k, v in env.items() if k.isidentifier()}}
    if q.kind == "system":
        return [env[v] for v in q.vars]
    if q.kind == "factorise":
        return [sp.Integer(q.number)]
    return [sp.nsimplify(sp.sympify(a, locals=loc)) for a in q.answers]


def truth_set(q: Question) -> sp.Set:
    env = facts(q)
    x = sp.Symbol(q.var, real=True)
    loc = {"pi": _pi(q), "sqrt": sp.sqrt, q.var: x, **{k: v for k, v in env.items() if k.isidentifier() and k != q.var}}
    lhs, rhs = (sp.sympify(s, locals=loc) for s in q.equation.split("="))
    return sp.solveset(sp.Eq(lhs, rhs), x, domain=_domain(q))


def _domain(q: Question) -> sp.Set:
    if q.domain == "positive":
        return sp.Interval.open(0, sp.oo)
    if q.domain.startswith("gt:"):
        return sp.Interval.open(sp.nsimplify(q.domain[3:]), sp.oo)
    return sp.S.Reals


# ------------------------------------------------------------------ text preparation

_UNI = {"−": "-", "–": "-", "—": "-", "×": "*", "·": "*", "÷": "/", "²": "^2", "³": "^3", "＝": "=",
        "∠": "", "°": "", "₹": "", "Rs.": "", "θ": "θ", "∴": "", "→": "⇒", "=>": "⇒", "⟹": "⇒",
        "₀": "0", "₁": "1", "₂": "2", "ₙ": "n", "x̄": "xbar", "Σ": "Σ"}


def _basic(text: str) -> str:
    t = text.strip()
    for k, v in _UNI.items():
        t = t.replace(k, v)
    t = t.replace("π", " pi ")
    t = re.sub(r"√\s*\(", "sqrt(", t)
    t = re.sub(r"√\s*([0-9.]+|[A-Za-zα-ω]\w*)", r"sqrt(\1)", t)
    t = re.sub(r"^\s*(therefore|thus|hence|so|now)\b[\s,:]*", "", t, flags=re.I)
    t = re.sub(r"\(\s*(?:since|as|because|rejecting|reject|ignoring|not possible|taking)[^()]*\)\s*$", "", t, flags=re.I)
    t = t.rstrip(". ")
    return t


def _split_top(t: str, seps: list[str]) -> list[str]:
    """Split on separators that are not inside brackets."""
    out, depth, cur, i = [], 0, "", 0
    while i < len(t):
        ch = t[i]
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth -= 1
        hit = next((s for s in seps if depth == 0 and t[i:i + len(s)].lower() == s), None)
        if hit:
            out.append(cur)
            cur = ""
            i += len(hit)
            continue
        cur += ch
        i += 1
    out.append(cur)
    return [p.strip() for p in out if p.strip()]


def _expand_pm(t: str) -> list[str]:
    if "±" not in t:
        return [t]
    i = t.index("±")
    return _expand_pm(t[:i] + "+" + t[i + 1:]) + _expand_pm(t[:i] + "-" + t[i + 1:])


@dataclass
class Part:
    raw: str
    value: Optional[sp.Expr] = None          # parsed expression (may contain the unknown variable)
    unknown: list = field(default_factory=list)
    names: set = field(default_factory=set)  # known names used in this part
    literal: bool = False                    # only numbers / √ / π (a final-answer form)


class Prep:
    """One alternative ('a = b = c') of one clause, parsed into parts."""

    def __init__(self, parts: list[Part], decimal: bool):
        self.parts = parts
        self.decimal = decimal


def _label_target(q: Question, label: str) -> Optional[str]:
    words = {w.lower() for w in re.findall(r"[A-Za-z]{3,}", label)}
    for spec, _ in q.knowns:
        for alias in spec.split("|"):
            if len(alias) >= 3 and alias.isalpha() and alias.lower() in words:
                return spec.split("|")[0]
    return None


def _subst(q: Question, s: str, allowed: set[str]) -> Part:
    """Replace known names by placeholders, evaluate trig of numbers, parse with SymPy."""
    env = facts(q)
    holders: list[sp.Expr] = []
    names: set = set()
    raw = s

    def hold(v: sp.Expr) -> str:
        holders.append(v)
        return f"@{len(holders) - 1}@"

    # units at the end ("6 cm", "20√3 m", "154 cm^2")
    unit_re = r"(?<=[0-9)])\s*(?:sq\.?\s*)?(" + "|".join(re.escape(u) for u in UNITS if u not in env and u not in allowed) + r")\s*(?:\^?\s*[23])?\s*$"
    s = re.sub(unit_re, "", s, flags=re.I) if any(u not in env for u in UNITS) else s
    s = re.sub(r"(?<![A-Za-z])pi(?![A-Za-z])", lambda m: hold(_pi(q)), s)

    # trigonometry: "sin 30", "sin^2 45", "cos A", "tan(A + B)" (degrees)
    def trig(m):
        fn, pw, arg = m.group(1).lower(), m.group(2), m.group(3)
        pw = re.sub(r"\D", "", pw or "") or "1"
        if re.fullmatch(r"\d+(\.\d+)?", arg):
            v = FUNCS[fn](sp.nsimplify(arg))
        elif fn + arg in env:
            v = env[fn + arg]
            names.add(fn + arg)
        elif arg in env:
            v = FUNCS[fn](env[arg])
            names.add(arg)
        else:
            return m.group(0)
        return hold(sp.simplify(v ** int(pw)))
    s = re.sub(r"(?<![A-Za-z])(cosec|csc|sin|cos|tan|cot|sec)\s*(\^\s*\d)?\s*(\d+(?:\.\d+)?|[A-Za-zθα-ω](?![A-Za-z]))",
               trig, s, flags=re.I)
    s = re.sub(r"(?<![A-Za-z])(cosec|csc|sin|cos|tan|cot|sec)\s*\^\s*(\d)\s*\(", lambda m: f"{m.group(1)}{m.group(2)}(", s)

    s = re.sub(r"\s+", "", s)
    # P(not E) style names: compare without spaces
    for name in sorted((n for n in env if not n.isidentifier() or len(n) > 1), key=len, reverse=True):
        key = re.sub(r"\s+", "", name)
        pat = (r"(?<![A-Za-z_])" if key[0].isalnum() else "") + re.escape(key) + (r"(?![A-Za-z0-9_])" if key[-1].isalnum() else "")
        if re.search(pat, s):
            names.add(name)
            s = re.sub(pat, lambda m, v=env[name]: hold(v), s)

    unknown: list[str] = []

    def word(m):
        w = m.group(0)
        if w.lower() in WORD_ALLOWED or w in allowed:
            return w
        if re.fullmatch(r"(sin|cos|tan|sec|cot|cosec|csc)\d", w):
            return w
        if all(c in env or c in allowed for c in w):
            out = []
            for c in w:
                if c in env:
                    names.add(c)
                    out.append(hold(env[c]))
                else:
                    out.append(c)
            return "*".join(out)
        unknown.append(w)
        return w
    s = re.sub(r"[A-Za-zα-ωΣ]+", word, s)
    if unknown:
        return Part(raw, None, unknown, names)
    literal = not names and not re.search(r"(sin|cos|tan|sec|cot|csc)", s)
    s = re.sub(r"@(\d+)@", lambda m: f"({sp.sstr(holders[int(m.group(1))])})", s)
    if not re.fullmatch(r"[0-9a-zA-Z+\-*/^().\s]*", s) or not s:
        return Part(raw, None, [s or "?"], names)
    loc = {**FUNCS, "pi": sp.pi, **{v: sp.Symbol(v, real=True) for v in allowed}}
    for fn in ("sin", "cos", "tan", "sec", "cot", "cosec", "csc"):
        for k in (2, 3):
            loc[f"{fn}{k}"] = (lambda f, k: lambda a: f(a) ** k)(FUNCS[fn], k)
    try:
        e = parse_expr(s, local_dict=loc, global_dict={"__builtins__": {}, **mv._SAFE_GLOBALS},
                       transformations=mv.TRANSFORMS, evaluate=True)
    except Exception:  # noqa: BLE001
        return Part(raw, None, [raw], names)
    if not isinstance(e, sp.Expr):
        return Part(raw, None, [raw], names)
    return Part(raw, e, [], names, literal)


def _equal(a: sp.Expr, b: sp.Expr, decimal: bool) -> Optional[bool]:
    try:
        d = sp.simplify(a - b)
        if d == 0:
            return True
        av, bv = complex(sp.N(a, 30)), complex(sp.N(b, 30))
        tol = (2e-3 * max(1.0, abs(bv))) if decimal else 1e-9 * max(1.0, abs(bv))
        return abs(av - bv) <= tol
    except Exception:  # noqa: BLE001
        return None


# ------------------------------------------------------------------ line checking

@dataclass
class LineResult:
    status: str                         # ok | wrong | unverifiable | claim_ok | claim_wrong
    note: str = ""
    claims: list = field(default_factory=list)      # [(name, value)] the line asserts for known names
    numbers: list = field(default_factory=list)     # literal numbers in last parts (for final answers)
    roots: Optional[sp.Set] = None                  # solve kind: solution set asserted by a root statement
    pure_numeric: bool = False                      # contains no known names (arithmetic only)
    misconception: Optional[str] = None
    sides: Optional[tuple] = None                   # (left value, right value) of a false numeric '='
    parsed: list = field(default_factory=list)


def _allowed(q: Question) -> set[str]:
    return {q.var} if q.kind in ("solve", "poly") else set()


def check_line(q: Question, text: str, prev_last: str = "") -> LineResult:
    if re.search(r"\bclass(es)?\b|interval", text, re.I) and re.search(r"\d\s*[–—-]\s*\d", text):
        return LineResult("unverifiable", "Class interval noted.")
    t = _basic(text)
    if t.startswith("=") and prev_last:
        t = prev_last + " " + t
    low = t.lower()
    # worded conclusions ("no real roots", "infinitely many solutions")
    for phrases, truthy, mid in q.claims:
        if any(p in low for p in phrases):
            return LineResult("claim_ok" if truthy else "claim_wrong",
                              "Correct conclusion." if truthy else "This conclusion doesn't match the working.",
                              misconception=mid)
    if not t:
        return LineResult("unverifiable", "Empty line.")

    clauses = _split_top(t, [",", ";", " and ", "⇒"])
    results = []
    for clause in clauses:
        alts = [a for alt in _split_top(clause, [" or "]) for a in _expand_pm(alt)]
        results.append(_check_clause(q, alts, any(c.isdigit() and "." in clause for c in clause)))
    # combine clauses: all must hold
    worst = next((r for r in results if r.status == "wrong"), None)
    if worst:
        return worst
    oks = [r for r in results if r.status == "ok"]
    if not oks:
        return results[0]
    out = LineResult("ok", "Checks out.")
    roots = [r.roots for r in oks if r.roots is not None]
    if roots:
        out.roots = sp.Union(*roots)
    for r in oks:
        out.claims += r.claims
        out.numbers += r.numbers
    out.pure_numeric = all(r.pure_numeric for r in oks)
    return out


def _decimal(s: str) -> bool:
    return bool(re.search(r"\d\.\d", s))


def _check_clause(q: Question, alts: list[str], decimal_hint: bool) -> LineResult:
    """A clause holds if ANY alternative holds ('x = 2 or x = 3' / '±')."""
    if q.kind == "solve" and len(alts) > 1:
        return _solve_alternatives(q, alts)
    res = [_check_alt(q, a) for a in alts]
    if len(res) == 1:
        return res[0]
    ok = [r for r in res if r.status == "ok"]
    if ok:
        merged = LineResult("ok", "One of the alternatives is the true value.")
        for r in ok:
            merged.claims += r.claims
            merged.numbers += r.numbers
        return merged
    return next((r for r in res if r.status == "wrong"), res[0])


def _parts(q: Question, alt: str) -> tuple[list[Part], bool]:
    raw_parts = [p for p in alt.split("=")]
    decimal = _decimal(alt)
    if len(raw_parts) >= 2 and re.search(r"[A-Za-z]{3,}", raw_parts[0]) and \
            not re.fullmatch(r"\s*(sqrt|sin|cos|tan|sec|cot|cosec|pi)\b.*", raw_parts[0].strip(), flags=re.I):
        label = raw_parts[0]
        probe = _subst(q, label, _allowed(q))
        if probe.unknown:
            tgt = _label_target(q, label)
            raw_parts = ([tgt] if tgt else []) + raw_parts[1:]
    return [_subst(q, p, _allowed(q)) for p in raw_parts if p.strip()], decimal


def _check_alt(q: Question, alt: str) -> LineResult:
    if q.kind == "solve":
        return _solve_alternatives(q, [alt])
    if q.kind == "poly":
        return _check_poly(q, alt)
    parts, decimal = _parts(q, alt)
    good = [p for p in parts if p.value is not None and not p.value.free_symbols]
    if len(parts) == 1 and good and q.kind == "factorise":
        return LineResult("unverifiable", "Write it as an equation, e.g. 156 = 2² × 3 × 13.")
    if len(good) < 2:
        if len(parts) == 1 and good and len(answer_values(q)) == 1:
            ok = _equal(good[0].value, answer_values(q)[0], decimal)
            return LineResult("ok" if ok else "unverifiable", "Matches the answer." if ok else "TIKO can't tell what this number stands for — write it as name = value.",
                              numbers=[good[0].value] if ok and good[0].literal else [])
        unk = sorted({u for p in parts for u in p.unknown})
        return LineResult("unverifiable", f"TIKO doesn't know what {', '.join(unk[:3])} means here — use the names shown with the question."
                          if unk else "Nothing to check in this line.")
    base = good[0]
    for p in good[1:]:
        eq = _equal(base.value, p.value, decimal)
        if eq is None:
            return LineResult("unverifiable", "SymPy couldn't compare these values.")
        if not eq:
            pure = not base.names and not p.names
            return LineResult("wrong", "These two sides are not equal.", pure_numeric=pure,
                              sides=(base.value, p.value) if pure else None,
                              claims=_claims(parts, good), parsed=parts)
    out = LineResult("ok", "Checks out.", pure_numeric=all(not p.names for p in good), parsed=parts)
    out.claims = _claims(parts, good)
    if good[-1].literal:
        out.numbers.append(good[-1].value)
    if q.kind == "factorise":
        last = alt.split("=")[-1]
        if _is_prime_product(last) and _equal(good[-1].value, sp.Integer(q.number), False):
            out.numbers.append(sp.Integer(q.number))
        elif good[-1].value == q.number and not _is_prime_product(last):
            out.numbers = [n for n in out.numbers if n != q.number]
    return out


def _claims(parts: list[Part], good: list[Part]) -> list:
    """If a line starts with a single known name, what value does the rest assert for it?"""
    first = parts[0]
    if len(first.names) == 1 and re.fullmatch(r"\s*[A-Za-zα-ωΣθ()\s]+[0-9]*\s*", first.raw) and len(parts) > 1:
        name = next(iter(first.names))
        vals = [p.value for p in parts[1:] if p.value is not None and not p.value.free_symbols]
        return [(name, v) for v in vals]
    return []


def _is_prime_product(s: str) -> bool:
    t = _basic(s).replace(" ", "").replace("×", "*").replace("x", "*")
    factors = [f for f in t.split("*") if f]
    if not factors:
        return False
    for f in factors:
        m = re.fullmatch(r"(\d+)(?:\^(\d+))?", f)
        if not m or not sp.isprime(int(m.group(1))):
            return False
    return True


def _solve_alternatives(q: Question, alts: list[str]) -> LineResult:
    """Solve questions: each alternative is an equation in the unknown, or a numeric statement."""
    x = sp.Symbol(q.var, real=True)
    dom = _domain(q)
    truth = truth_set(q)
    sets, numeric_checked, root_form = [], False, True
    for alt in alts:
        parts, decimal = _parts(q, alt)
        if any(p.value is None for p in parts) or len(parts) < 2:
            unk = sorted({u for p in parts for u in p.unknown})
            return LineResult("unverifiable", f"TIKO doesn't know what {', '.join(unk[:3])} means here." if unk
                              else "Write this step as an equation.")
        if all(not p.value.free_symbols for p in parts):
            for p in parts[1:]:
                if not _equal(parts[0].value, p.value, decimal):
                    pure = not parts[0].names and not p.names
                    return LineResult("wrong", "These two sides are not equal.", pure_numeric=pure,
                                      sides=(parts[0].value, p.value) if pure else None)
            numeric_checked = True
            continue
        if not (len(parts) >= 2 and parts[0].raw.strip() == q.var and all(p.literal for p in parts[1:])):
            root_form = False
        line_set = sp.EmptySet
        for a, b in zip(parts, parts[1:]):
            if not (a.value.free_symbols or b.value.free_symbols):
                if not _equal(a.value, b.value, decimal):
                    return LineResult("wrong", "These two sides are not equal.")
                continue
            try:
                s = sp.solveset(sp.Eq(a.value, b.value), x, domain=dom)
            except Exception:  # noqa: BLE001
                return LineResult("unverifiable", "SymPy couldn't solve this line.")
            if not isinstance(s, sp.FiniteSet):
                return LineResult("unverifiable", "TIKO can't verify this line on its own.")
            line_set = s if line_set == sp.EmptySet else line_set
            if not _same_set(s, line_set, decimal):
                return LineResult("wrong", "The parts of this line don't agree.")
        sets.append((line_set, decimal))
    if not sets:
        return LineResult("ok" if numeric_checked else "unverifiable", "Checks out.", pure_numeric=True)
    union = sp.Union(*[s for s, _ in sets])
    dec = any(d for _, d in sets)
    if _same_set(union, truth, dec):
        return LineResult("ok", "Same solutions as the question.", roots=union if root_form else None,
                          numbers=list(union) if root_form else [])
    if root_form and _subset(union, truth, dec):
        return LineResult("ok", "A correct root.", roots=union, numbers=list(union))
    return LineResult("wrong", "This line doesn't have the same solutions as the question.",
                      roots=union if root_form else None)


def _vals(s: sp.Set) -> list[complex]:
    return sorted((complex(sp.N(v)) for v in s), key=lambda c: (c.real, c.imag))


def _same_set(a: sp.Set, b: sp.Set, decimal: bool) -> bool:
    if not (isinstance(a, sp.FiniteSet) and isinstance(b, sp.FiniteSet)):
        return a == b
    va, vb = _vals(a), _vals(b)
    tol = 2e-3 if decimal else 1e-9
    return len(va) == len(vb) and all(abs(p - r) <= tol * max(1, abs(r)) for p, r in zip(va, vb))


def _subset(a: sp.Set, b: sp.Set, decimal: bool) -> bool:
    tol = 2e-3 if decimal else 1e-9
    vb = _vals(b)
    return bool(len(a)) and all(any(abs(p - r) <= tol * max(1, abs(r)) for r in vb) for p in _vals(a))


def _check_poly(q: Question, alt: str) -> LineResult:
    alt = re.sub(r"^\s*[a-zA-Z]\s*\(\s*x\s*\)\s*=", "", alt)
    parts, _ = _parts(q, alt)
    x = sp.Symbol("x", real=True)
    target = sp.sympify(q.equation, locals={"x": x})
    if any(p.value is None for p in parts):
        return LineResult("unverifiable", "Write the polynomial in x.")
    for p in parts:
        if not p.value.free_symbols:
            return LineResult("unverifiable", "Write the polynomial in x.")
        r = sp.cancel(sp.expand(p.value) / sp.expand(target))
        if r.free_symbols or r == 0:
            return LineResult("wrong", "This polynomial doesn't have the required zeroes.")
    return LineResult("ok", "Has exactly the required zeroes.", numbers=[sp.Integer(0)])


# ------------------------------------------------------------------ classification

def classify(q: Question, res: LineResult, text: str, prev_text: str) -> tuple[str, str]:
    env = facts(q)
    loc = {"pi": _pi(q), "sqrt": sp.sqrt, **FUNCS, **{k: v for k, v in env.items() if k.isidentifier()}}
    if res.status == "claim_wrong" and res.misconception:
        return res.misconception, res.note
    for name, wv, mid in q.wrong:
        w = sp.nsimplify(sp.sympify(wv, locals=loc))
        if q.kind == "solve" and res.roots is not None and any(_equal(r, w, True) for r in res.roots):
            return mid, get_misconception(mid).explanation
        names = {name, *next((s.split("|") for s, _ in q.knowns if name in s.split("|")), [name])}
        if any(n in names and _equal(v, w, True) for n, v in res.claims):
            return mid, get_misconception(mid).explanation
    if res.pure_numeric and prev_text:
        return "arithmetic", "The method is right, but a calculation in this line is off."
    if q.kind == "solve":
        try:   # plain algebra lines: reuse the algebra misconception detector
            from .mistake_detector import classify as algebra_classify
            prev, curr = mv.parse_step(prev_text, "auto"), mv.parse_step(text, "auto")
            c = algebra_classify(prev_text, text, "equation", prev, curr)
            if c.id not in ("invalid_step",):
                return c.id, c.detail
        except Exception:  # noqa: BLE001
            pass
    m = get_misconception(q.misconception)
    return m.id, m.explanation


# ------------------------------------------------------------------ whole attempt

def given_line(q: Question) -> str:
    if q.given:
        return q.given
    if q.kind == "solve" and q.equation:
        return q.equation.replace("**", "^").replace("*", "")
    return "Question"


def finished(q: Question, results: list[LineResult]) -> bool:
    oks = [r for r in results if r.status in ("ok", "claim_ok")]
    need_claim = any(t for _, t, _ in q.claims)
    if need_claim and not any(r.status == "claim_ok" for r in results):
        return False
    if q.kind == "solve":
        roots = [r.roots for r in oks if r.roots is not None]
        return bool(roots) and _subset(truth_set(q), sp.Union(*roots), True) if roots else False
    if q.kind == "poly":
        return any(r.numbers for r in oks)
    nums = [n for r in oks for n in r.numbers] + [v for r in oks for _, v in r.claims]
    return all(any(_equal(n, a, True) for n in nums) for a in answer_values(q))


def analyse(q: Question, lines: list[str]) -> MistakeReport:
    lines = [ln for ln in (s.strip() for s in lines) if ln]
    steps = [AnalysedStep(index=0, text=given_line(q), status="given", note="The question")]
    results: list[LineResult] = []
    first_error, mid, detail, ce, prev_text, prev_last = None, None, None, None, given_line(q), ""
    checked = 0
    for i, text in enumerate(lines, start=1):
        r = check_line(q, text, prev_last)
        results.append(r)
        if r.status in ("ok", "claim_ok"):
            checked += 1
            steps.append(AnalysedStep(index=i, text=text, status="correct", note=r.note))
            if first_error is None:
                prev_text = text
        elif r.status in ("wrong", "claim_wrong"):
            checked += 1
            if first_error is None:
                first_error = i
                mid, detail = classify(q, r, text, prev_text)
                m = get_misconception(mid)
                steps.append(AnalysedStep(index=i, text=text, status="first_error", note=detail,
                                          rule=m.rule, misconception_id=m.id))
                ce = _counterexample(r)
            else:
                steps.append(AnalysedStep(index=i, text=text, status="carried" if r.pure_numeric is False else
                                          "another_error", note="Depends on the earlier mistake."))
        else:
            steps.append(AnalysedStep(index=i, text=text, status="unverified", note=r.note))
        last = _basic(text).split("=")[-1].strip()
        prev_last = last if last else prev_last
    solution = list(q.solution)
    if checked == 0:
        return MistakeReport(status="needs_clarification", steps=steps, clarify_index=1 if lines else None,
                             clarification="TIKO couldn't check any of these lines. Write one step per line, "
                                           "using the names shown with the question (for example EC = 6).",
                             solution=solution)
    if first_error is None:
        done = finished(q, results)
        return MistakeReport(status="all_correct", steps=steps, solution=solution,
                             note=None if done else "Every line you wrote checks out — but you haven't reached "
                                                    "the final answer yet. Keep going!")
    m = get_misconception(mid)
    return MistakeReport(status="mistake_found", steps=steps, first_error_index=first_error,
                         misconception_id=m.id, misconception_name=m.name, concept=m.concept,
                         category=m.category, rule=m.rule, detail=detail, counterexample=ce,
                         solution=solution, previous_text=prev_text)


def _counterexample(r: LineResult) -> Optional[CounterexampleOut]:
    """Only for pure arithmetic lines, so a known answer is never shown."""
    if not r.sides:
        return None
    left, right = (mv.fmt(sp.nsimplify(v)) for v in r.sides)
    return CounterexampleOut(assignment={}, prev_left=left, prev_right="", prev_holds=True,
                             curr_left=right, curr_right="", curr_holds=False, kind="value",
                             summary=f"Work each side out on its own: the left side is {left}, "
                                     f"but the right side is {right}.")


def check_correction(q: Question, report: MistakeReport, text: str) -> tuple[str, str]:
    """For the tutor: verdict on a rewritten step + a short explanation."""
    if mv.normalise(text).replace(" ", "") == mv.normalise(report.previous_text or "").replace(" ", ""):
        return "no_change", ""
    r = check_line(q, text)
    if r.status in ("ok", "claim_ok"):
        return "correct", ""
    if r.status == "unverifiable":
        return "unreadable", r.note
    mid, _ = classify(q, r, text, report.previous_text or "")
    ce = _counterexample(r)
    return ("same_mistake" if mid == report.misconception_id else "different_mistake"), (ce.summary if ce else "")


# ------------------------------------------------------------------ single answers (trap questions)

_PLAIN = Question(id="__plain__", chapter="", topic="", difficulty="", prompt="", kind="value",
                  misconception="invalid_step", solution=())


def value_of(text: str) -> Optional[sp.Expr]:
    """'x = 6', 'EC = 6 cm', '5/13', '18π', '2√41' -> exact value; None if not a single number."""
    t = _basic(text)
    if "=" in t:
        t = t.split("=")[-1]
    p = _subst(_PLAIN, t, set())
    if p.value is None or p.value.free_symbols:
        return None
    return sp.nsimplify(p.value)
