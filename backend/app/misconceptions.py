"""
misconceptions.py — a structured library of common Class 10 algebra mistakes.

Each entry defines:
  concept      the maths idea involved
  rule         the exact rule the student broke (shown on the Thinking Map)
  explanation  a friendly one-line explanation
  hints        4 levels  x  2 styles ("standard" for most students,
               "simple" for a student who is still confused)
  micro_example a worked example on DIFFERENT numbers (hint level 3)
  visual       which visual aid helps ("balance", "area", "numbers")
  traps        fresh mini-questions that the same misconception gets wrong.
               trap_answer is what the misconception produces, so we can tell
               "fell into the same trap" apart from "made some other slip".

Detection rules live in mistake_detector.py; this file is the teaching content.
"""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Trap:
    prompt: str
    answer: str          # correct answer, checked with SymPy
    trap_answer: str     # what this misconception would produce
    answer_kind: str     # "solve" (value of x) | "expression" | "value" (chapter traps: a number)
    var: str = "x"


@dataclass(frozen=True)
class Misconception:
    id: str
    name: str
    concept: str
    category: str        # "conceptual" | "calculation"
    rule: str
    explanation: str
    hints: dict = field(default_factory=dict)   # {"standard": [4], "simple": [4]}
    micro_example: str = ""
    visual: str = "numbers"
    traps: tuple = ()
    chapter: str = ""    # CBSE chapter slug for chapter-specific misconceptions ("" = general algebra)
    topic: str = ""


LIBRARY: dict[str, Misconception] = {}


def _add(m: Misconception) -> None:
    LIBRARY[m.id] = m


_add(Misconception(
    id="transposition_sign",
    name="Moving a term without changing its sign",
    concept="Transposition (inverse operations)",
    category="conceptual",
    rule="When a term crosses the '=' sign it changes to the opposite operation: +a becomes −a, −a becomes +a.",
    explanation="A term moved to the other side, but it kept its old sign.",
    hints={
        "standard": [
            "Look at the term that jumped across the '=' sign in step {step}. Did it keep its sign?",
            "An equation is a balance. To move '+a' away from one side, you must subtract a from BOTH sides — so it appears as '−a' on the other side.",
            "Example with different numbers: x + 3 = 10. Subtract 3 from both sides → x = 10 − 3 → x = 7. Check: 7 + 3 = 10 ✓",
            "Now rewrite step {step} yourself. Which sign should the moved term have?",
        ],
        "simple": [
            "Let's go slowly. Point at the number that moved from the left side to the right side in step {step}.",
            "Think of a see-saw. If you take 5 kg off the left, you must take 5 kg off the right too, or it tips. 'Taking off' means subtracting.",
            "Tiny example: x + 2 = 6. What number plus 2 makes 6? It's 4 — and 6 − 2 = 4. So '+2' became '−2' on the other side.",
            "Your turn. Write only step {step} again, and say the sign of the moved number out loud first.",
        ],
    },
    micro_example="x + 3 = 10  →  x = 10 − 3  →  x = 7",
    visual="balance",
    traps=(
        Trap("Solve: x + 7 = 12", "5", "19", "solve"),
        Trap("Solve: 3x + 4 = 19", "5", "23/3", "solve"),
        Trap("Solve: x − 6 = 9", "15", "3", "solve"),
    ),
))

_add(Misconception(
    id="sign_error",
    name="Losing a minus sign",
    concept="Signs and negative numbers",
    category="calculation",
    rule="A minus sign in front of a bracket multiplies EVERY term inside: −(a + b) = −a − b.",
    explanation="A minus sign was applied to only part of the expression.",
    hints={
        "standard": [
            "Check the minus signs in step {step}. Did every term get the minus?",
            "A '−' in front of brackets means multiply each term inside by −1.",
            "Example: −(x − 4) = −x + 4, because (−1)×(−4) = +4.",
            "Rewrite step {step}, multiplying every term in the bracket by the minus sign.",
        ],
        "simple": [
            "Circle every minus sign in step {step}. How many did you find?",
            "−(2 + 3) is −5. And −2 − 3 is also −5. But −2 + 3 is +1. So the minus must reach both numbers.",
            "Try it with numbers: −(5 − 1) = −4. Now −5 + 1 = −4 ✓. The '−1' became '+1'.",
            "Your turn: rewrite step {step} one term at a time.",
        ],
    },
    micro_example="−(x − 4)  =  −x + 4",
    visual="numbers",
    traps=(
        Trap("Simplify: 10 − (x + 3)", "7 - x", "13 - x", "expression"),
        Trap("Simplify: 8 − (2x − 5)", "13 - 2x", "3 - 2x", "expression"),
    ),
))

_add(Misconception(
    id="distribution",
    name="Multiplying only the first term of a bracket",
    concept="Distributive law",
    category="conceptual",
    rule="a(b + c) = ab + ac — the number outside multiplies EVERY term inside the bracket.",
    explanation="The number outside the bracket multiplied only part of what's inside.",
    hints={
        "standard": [
            "In step {step}, how many terms inside the bracket got multiplied?",
            "The distributive law: a(b + c) = ab + ac. The outside number visits every term inside.",
            "Example: 4(x + 5) = 4x + 20, not 4x + 5. Check with x = 1: 4(6) = 24 and 4 + 20 = 24 ✓",
            "Now rewrite step {step} so every term inside the bracket is multiplied.",
        ],
        "simple": [
            "Look at the bracket in step {step}. Count the terms inside it.",
            "3(x + 2) means 3 groups of (x + 2): (x + 2) + (x + 2) + (x + 2). How many 2s is that?",
            "Picture a rectangle 3 wide and (x + 2) long. Its area is 3·x plus 3·2 = 3x + 6.",
            "Your turn — rewrite step {step}. Multiply the outside number with each term, one at a time.",
        ],
    },
    micro_example="4(x + 5) = 4x + 20",
    visual="area",
    traps=(
        Trap("Solve: 2(x + 4) = 14", "3", "5", "solve"),
        Trap("Solve: 5(x + 1) = 30", "5", "29/5", "solve"),
    ),
))

_add(Misconception(
    id="binomial_square",
    name="Squaring a bracket term by term",
    concept="Algebraic identities: (a + b)² = a² + 2ab + b²",
    category="conceptual",
    rule="(a + b)² = a² + 2ab + b² — squaring a sum is not the same as adding the squares.",
    explanation="(a + b)² was written as a² + b², missing the middle term 2ab.",
    hints={
        "standard": [
            "Let's test your idea in step {step} with real numbers — do both sides match?",
            "(a + b)² means (a + b)(a + b). Multiply it out: every term meets every term. Something appears twice.",
            "Example: (x + 1)² = (x + 1)(x + 1) = x² + x + x + 1 = x² + 2x + 1.",
            "Rewrite step {step}. What is the middle term?",
        ],
        "simple": [
            "Try numbers: (1 + 2)² = 3² = 9. But 1² + 2² = 5. Which part is missing?",
            "Draw a square with side (a + b). It splits into an a×a square, a b×b square, AND two a×b rectangles.",
            "Those two rectangles are the 2ab. With a = 1, b = 2: 1 + 4 + 2×(1×2) = 9 ✓",
            "Your turn: write (a + b)² with all three parts for step {step}.",
        ],
    },
    micro_example="(x + 1)² = x² + 2x + 1",
    visual="area",
    traps=(
        Trap("Expand: (x + 2)²", "x^2 + 4x + 4", "x^2 + 4", "expression"),
        Trap("Expand: (x + 5)²", "x^2 + 10x + 25", "x^2 + 25", "expression"),
    ),
))

_add(Misconception(
    id="one_side_operation",
    name="Doing an operation to only one side",
    concept="Keeping an equation balanced",
    category="conceptual",
    rule="Whatever you do to one side of an equation, you must do to the other side.",
    explanation="One side was divided (or multiplied) but the other side was left alone.",
    hints={
        "standard": [
            "In step {step}, something happened to one side. Did the other side get the same treatment?",
            "An equation stays true only if both sides change in the same way.",
            "Example: 4x = 20. Divide BOTH sides by 4 → x = 5. Check: 4×5 = 20 ✓",
            "Rewrite step {step}, doing the same thing to both sides.",
        ],
        "simple": [
            "Imagine two equal piles of sweets. If you halve one pile only, are they still equal?",
            "Same with equations: halve the left, halve the right.",
            "Tiny example: 2x = 8. Half of 2x is x. Half of 8 is 4. So x = 4.",
            "Your turn — rewrite step {step} and treat both sides fairly.",
        ],
    },
    micro_example="4x = 20  →  x = 20 ÷ 4 = 5",
    visual="balance",
    traps=(
        Trap("Solve: 5x = 35", "7", "35", "solve"),
        Trap("Solve: 3x = 27", "9", "27", "solve"),
    ),
))

_add(Misconception(
    id="inverse_operation",
    name="Using the wrong inverse operation",
    concept="Inverse operations (multiplication ↔ division)",
    category="conceptual",
    rule="To undo 'multiply by a', divide by a. Subtracting a only undoes 'add a'.",
    explanation="A number multiplying x was subtracted (or added) instead of divided.",
    hints={
        "standard": [
            "In step {step}, the number in front of x is multiplying it. What undoes multiplying?",
            "3x means 3 × x. To undo '× 3' we use '÷ 3', not '− 3'.",
            "Example: 4x = 12 → x = 12 ÷ 4 = 3. Check: 4 × 3 = 12 ✓ (12 − 4 = 8 would give 4 × 8 = 32 ✗)",
            "Rewrite step {step} using the operation that undoes multiplication.",
        ],
        "simple": [
            "3x is the same as x + x + x. If three x's make 12, how much is one x?",
            "Sharing 12 equally into 3 groups is division: 12 ÷ 3.",
            "Check your own answer: put it back into the line before. Does it give the right number?",
            "Your turn — rewrite step {step} by sharing equally (dividing).",
        ],
    },
    micro_example="4x = 12  →  x = 12 ÷ 4 = 3",
    visual="numbers",
    traps=(
        Trap("Solve: 4x = 24", "6", "20", "solve"),
        Trap("Solve: 6x = 42", "7", "36", "solve"),
    ),
))

_add(Misconception(
    id="like_terms",
    name="Combining unlike terms",
    concept="Like and unlike terms",
    category="conceptual",
    rule="Only like terms can be added: 3x + 2x = 5x, but 3x + 2 stays 3x + 2.",
    explanation="A number was added to an x-term as if they were the same kind of thing.",
    hints={
        "standard": [
            "In step {step}, were the terms you combined the same kind (both x-terms or both numbers)?",
            "x-terms and plain numbers are different 'things' — like apples and oranges.",
            "Example: 4x + 3 + 2x = 6x + 3. The 3 stays separate.",
            "Rewrite step {step}, adding only like terms together.",
        ],
        "simple": [
            "3 apples + 2 oranges is not 5 apples. Which of your terms are 'apples' (x) and which are 'oranges' (numbers)?",
            "Test with x = 10: 3x + 2 = 32, but 5x = 50. Different!",
            "Group them: (x-terms) + (numbers).",
            "Your turn — rewrite step {step} with the groups kept apart.",
        ],
    },
    micro_example="4x + 3 + 2x = 6x + 3",
    visual="numbers",
    traps=(Trap("Simplify: 2x + 5 + 3x", "5x + 5", "10x", "expression"),
           Trap("Simplify: 4x + 3 + 2x", "6x + 3", "9x", "expression")),
))

_add(Misconception(
    id="coefficient_power",
    name="Confusing 2x with x²",
    concept="Coefficients vs powers",
    category="conceptual",
    rule="x + x = 2x (two lots of x), but x × x = x² (x multiplied by itself).",
    explanation="A coefficient and a power were mixed up.",
    hints={
        "standard": [
            "In step {step}, was x being added to itself or multiplied by itself?",
            "2x means x + x. x² means x × x. They are different.",
            "Example with x = 5: 2x = 10, x² = 25.",
            "Rewrite step {step} with the correct one.",
        ],
        "simple": [
            "Try x = 3: x + x = 6, x × x = 9. Which one did your step need?",
            "Adding the same thing → a number in front. Multiplying the same thing → a small power on top.",
            "So 3 + 3 = 2×3, and 3 × 3 = 3².",
            "Your turn — rewrite step {step}.",
        ],
    },
    micro_example="x + x = 2x,  x × x = x²",
    visual="numbers",
    traps=(Trap("Simplify: x × x + x", "x^2 + x", "3x", "expression"),
           Trap("Simplify: x × x × x + x", "x^3 + x", "4x", "expression")),
))

_add(Misconception(
    id="invalid_cancellation",
    name="Cancelling only part of a sum",
    concept="Simplifying fractions",
    category="conceptual",
    rule="(a + b)/c = a/c + b/c — you can only cancel a factor of the WHOLE top.",
    explanation="A number was cancelled from just one term of a sum on top of a fraction.",
    hints={
        "standard": [
            "In step {step}, did the division reach every term on top of the fraction?",
            "(a + b)/c = a/c + b/c. Dividing the top means dividing all of it.",
            "Example: (6x + 3)/3 = 2x + 1, not 2x + 3.",
            "Rewrite step {step}, dividing every term on top.",
        ],
        "simple": [
            "Try numbers: (6 + 3)/3 = 9/3 = 3. But 6/3 + 3 = 5. Different!",
            "Share a pizza cut into (6 + 3) slices among 3 people — everyone's share includes some of both piles.",
            "So (6 + 3)/3 = 2 + 1 = 3 ✓",
            "Your turn — rewrite step {step}.",
        ],
    },
    micro_example="(6x + 3)/3 = 2x + 1",
    visual="numbers",
    traps=(Trap("Simplify: (4x + 8)/4", "x + 2", "x + 8", "expression"),
           Trap("Simplify: (6x + 9)/3", "2x + 3", "2x + 9", "expression")),
))

_add(Misconception(
    id="factorisation",
    name="Factors that don't multiply back",
    concept="Factorising quadratics",
    category="conceptual",
    rule="For x² + bx + c = (x + p)(x + q), you need p + q = b AND p × q = c.",
    explanation="The factors chosen do not multiply back to the original quadratic.",
    hints={
        "standard": [
            "Multiply your brackets in step {step} back out. Do you get the line before?",
            "For x² + bx + c you need two numbers that ADD to b and MULTIPLY to c.",
            "Example: x² + 5x + 6 → 2 and 3 (2 + 3 = 5, 2 × 3 = 6) → (x + 2)(x + 3).",
            "Rewrite step {step} with a pair that passes both tests.",
        ],
        "simple": [
            "Let's check one bracket pair at a time. What do the two numbers in your brackets multiply to?",
            "Make a little table of number pairs that multiply to c. Then look for the pair that adds to b.",
            "For 6: (1,6), (2,3). Which adds to 5? (2,3) ✓",
            "Your turn — rewrite step {step}.",
        ],
    },
    micro_example="x² + 5x + 6 = (x + 2)(x + 3)",
    visual="numbers",
    traps=(Trap("Factorise: x^2 + 7x + 12", "(x + 3)(x + 4)", "(x + 2)(x + 6)", "expression"),
           Trap("Factorise: x^2 + 8x + 15", "(x + 3)(x + 5)", "(x + 1)(x + 15)", "expression")),
))

_add(Misconception(
    id="exponent_power",
    name="Multiplying base × exponent instead of squaring",
    concept="Exponents and powers (a² = a × a)",
    category="calculation",
    rule="a² means a × a (multiply the number by itself), NOT a × 2.",
    explanation="A power like 3² was calculated as 3 × 2 = 6 instead of 3 × 3 = 9.",
    hints={
        "standard": [
            "Check the squared number in step {step} — what does raising a number to the power 2 mean?",
            "Remember: a² means multiply a by ITSELF (a × a), not multiply by 2.",
            "Example: 4² = 4 × 4 = 16 (not 4 × 2 = 8). And 3² = 3 × 3 = 9 (not 6).",
            "Re-evaluate the squared term in step {step} and simplify again.",
        ],
        "simple": [
            "Pause and look just at the squared number in step {step}.",
            "The little '2' on top tells you how many copies of the number to multiply together: 3² = 3 × 3.",
            "Tiny check: 2² = 2 × 2 = 4, 3² = 3 × 3 = 9, 4² = 4 × 4 = 16.",
            "Replace the squared number with the right product and add the terms again!",
        ],
    },
    micro_example="3² = 3 × 3 = 9  (not 3 × 2 = 6)",
    visual="numbers",
    traps=(Trap("Evaluate: 4^2 - 5(4) + 4", "0", "-8", "value"),
           Trap("Evaluate: 5^2 - 6(5) + 5", "0", "-15", "value")),
))

_add(Misconception(
    id="arithmetic",
    name="A calculation slip",
    concept="Arithmetic",
    category="calculation",
    rule="The method is right — but one number was computed incorrectly.",
    explanation="Your method is right, but one calculation came out wrong.",
    hints={
        "standard": [
            "Your method in step {step} is right! Re-check just the arithmetic in that line.",
            "Redo the calculation slowly, or check it the other way round (e.g. check a − b = c by doing c + b).",
            "Example: 21 − 8. Count up from 8: 8 → 10 is 2, 10 → 21 is 11, total 13.",
            "Rewrite step {step} with the corrected number.",
        ],
        "simple": [
            "Good news — your idea is right. Only one number in step {step} needs checking.",
            "Break the sum into smaller pieces, like 21 − 8 = 21 − 1 − 7.",
            "Then check backwards: does your answer + the number you subtracted give back where you started?",
            "Your turn — rewrite step {step}.",
        ],
    },
    micro_example="21 − 8 = 13  (check: 13 + 8 = 21 ✓)",
    visual="numbers",
    traps=(Trap("Solve: x + 9 = 23", "14", "15", "solve"),
           Trap("Solve: x + 17 = 32", "15", "16", "solve")),
))

_add(Misconception(
    id="invalid_step",
    name="A step that changes the answer",
    concept="Equivalent transformations",
    category="conceptual",
    rule="Every new line must have exactly the same solutions as the line before it.",
    explanation="This line doesn't follow from the line before — it changes the answer.",
    hints={
        "standard": [
            "Let's test step {step} with the numbers TIKO found. Does the line before still balance?",
            "Each line must be a fair rewrite of the one above — same solutions, just tidier.",
            "Example: x + 3 = 10 → x = 7 is fair (both are true only for x = 7).",
            "Rewrite step {step} so it is a fair rewrite of the line above.",
        ],
        "simple": [
            "Let's do the line before in tiny pieces. Which single operation are you trying to do?",
            "Do that one operation to BOTH sides, and write the result.",
            "Then check with a number to make sure both lines agree.",
            "Your turn — rewrite step {step}.",
        ],
    },
    micro_example="x + 3 = 10  →  x = 7",
    visual="balance",
    traps=(Trap("Solve: 2x + 1 = 9", "4", "5", "solve"),
           Trap("Solve: 3x + 2 = 14", "4", "16/3", "solve")),
))


def get(mid: str) -> Misconception:
    return LIBRARY.get(mid, LIBRARY["invalid_step"])


# chapter-specific misconceptions (CBSE Class 10 Challenges) register themselves into LIBRARY
from . import chapter_misconceptions  # noqa: E402,F401
