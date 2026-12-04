"""
curriculum.py — CBSE Class 10 Mathematics (2026–27) structure used by Challenges.

The 2026–27 Class X Mathematics syllabus keeps the rationalised content of
2025–26: 7 units, 14 chapters. Every topic below is a syllabus topic; the
`not_in_syllabus` notes list content CBSE has removed, so the question bank
never uses it. `proof_only` lists syllabus content that is proof-based:
students should still learn it, but TraceBack's step checker verifies
calculations, not written proofs, so there are no auto-checked questions for it.
"""
from __future__ import annotations

from dataclasses import dataclass, field

DIFFICULTIES = {
    "foundation": "Foundation",
    "board": "Board Exam Level",
    "advanced": "Advanced Practice",
}


@dataclass(frozen=True)
class Topic:
    id: str
    name: str
    summary: str


@dataclass(frozen=True)
class Chapter:
    number: int
    slug: str
    name: str
    unit: int
    description: str
    topics: tuple
    proof_only: tuple = ()
    not_in_syllabus: tuple = ()


@dataclass(frozen=True)
class Unit:
    number: int
    name: str
    chapters: list = field(default_factory=list)


UNITS = {1: "Number Systems", 2: "Algebra", 3: "Coordinate Geometry", 4: "Geometry",
         5: "Trigonometry", 6: "Mensuration", 7: "Statistics and Probability"}

CHAPTERS: list[Chapter] = [
    Chapter(1, "real-numbers", "Real Numbers", 1,
            "Prime factorisation through the Fundamental Theorem of Arithmetic, and HCF and LCM of numbers.",
            (Topic("fta", "Fundamental Theorem of Arithmetic", "Writing a number as a product of primes."),
             Topic("hcf-lcm", "HCF and LCM", "HCF and LCM by prime factorisation, and HCF × LCM for two numbers.")),
            proof_only=("Proofs of the irrationality of √2, √3 and √5",),
            not_in_syllabus=("Euclid's division lemma", "Decimal expansions of rational numbers")),
    Chapter(2, "polynomials", "Polynomials", 2,
            "Zeroes of quadratic polynomials and how they relate to the coefficients.",
            (Topic("zeroes", "Zeroes of a polynomial", "Finding the zeroes of a quadratic polynomial."),
             Topic("relationship", "Zeroes and coefficients", "Sum and product of zeroes; forming a quadratic from them.")),
            not_in_syllabus=("Division algorithm for polynomials",)),
    Chapter(3, "pair-of-linear-equations", "Pair of Linear Equations in Two Variables", 2,
            "Solving pairs of linear equations algebraically, conditions for consistency, and situational problems.",
            (Topic("consistency", "Consistency and number of solutions", "Using a₁/a₂, b₁/b₂, c₁/c₂ to decide unique, none or infinitely many."),
             Topic("substitution", "Substitution method", "Express one variable in terms of the other and substitute."),
             Topic("elimination", "Elimination method", "Make one coefficient equal and eliminate that variable."),
             Topic("word-problems", "Situational problems", "Form a pair of equations from a situation and solve it.")),
            proof_only=("Graphical method (drawing the lines) — practise on graph paper",),
            not_in_syllabus=("Cross-multiplication method", "Equations reducible to linear form")),
    Chapter(4, "quadratic-equations", "Quadratic Equations", 2,
            "Standard form, solving by factorisation and the quadratic formula, and the nature of roots.",
            (Topic("standard-form", "Standard form", "Writing a situation as ax² + bx + c = 0."),
             Topic("factorisation", "Factorisation", "Splitting the middle term to find the roots."),
             Topic("formula", "Quadratic formula", "x = (−b ± √(b² − 4ac)) / 2a."),
             Topic("nature-of-roots", "Discriminant and nature of roots", "Using D = b² − 4ac."),
             Topic("word-problems", "Situational problems", "Real-life problems leading to quadratic equations.")),
            not_in_syllabus=("Completing the square method",)),
    Chapter(5, "arithmetic-progressions", "Arithmetic Progressions", 2,
            "Common difference, the nth term and the sum of the first n terms of an AP.",
            (Topic("common-difference", "Common difference", "Recognising an AP and finding d."),
             Topic("nth-term", "nth term", "aₙ = a + (n − 1)d."),
             Topic("sum", "Sum of first n terms", "Sₙ = n/2 [2a + (n − 1)d]."))),
    Chapter(6, "coordinate-geometry", "Coordinate Geometry", 3,
            "Distance between two points and the section formula.",
            (Topic("distance", "Distance formula", "√((x₂ − x₁)² + (y₂ − y₁)²)."),
             Topic("section", "Section formula", "Point dividing a segment in the ratio m : n (including the midpoint).")),
            not_in_syllabus=("Area of a triangle from coordinates",)),
    Chapter(7, "triangles", "Triangles", 4,
            "Similar triangles, the Basic Proportionality Theorem and the similarity criteria.",
            (Topic("bpt", "Basic Proportionality Theorem", "A line parallel to one side divides the other two in the same ratio."),
             Topic("similarity", "Similarity criteria", "AA, SSS and SAS similarity and corresponding sides.")),
            proof_only=("Proof of the Basic Proportionality Theorem",),
            not_in_syllabus=("Areas of similar triangles", "Pythagoras theorem proofs (this chapter)")),
    Chapter(8, "circles", "Circles", 4,
            "Tangents to a circle and the two tangent theorems.",
            (Topic("tangent-radius", "Tangent ⟂ radius", "The tangent at any point is perpendicular to the radius there."),
             Topic("tangent-lengths", "Tangents from an external point", "The two tangents from an external point are equal.")),
            proof_only=("Proofs of the two tangent theorems",),
            not_in_syllabus=("Constructions",)),
    Chapter(9, "introduction-to-trigonometry", "Introduction to Trigonometry", 5,
            "Trigonometric ratios, their values at 30°, 45° and 60°, and the identity sin²A + cos²A = 1.",
            (Topic("ratios", "Trigonometric ratios", "sin, cos, tan and their reciprocals in a right triangle."),
             Topic("standard-angles", "Standard angles", "Values of the ratios at 30°, 45° and 60°."),
             Topic("identities", "Trigonometric identities", "Using sin²A + cos²A = 1 and the relationships between ratios.")),
            proof_only=("Proof of sin²A + cos²A = 1 and simple identity proofs",),
            not_in_syllabus=("Trigonometric ratios of complementary angles",)),
    Chapter(10, "applications-of-trigonometry", "Some Applications of Trigonometry", 5,
            "Heights and distances using angles of elevation and depression (30°, 45°, 60°).",
            (Topic("elevation", "Angle of elevation", "Looking up at an object."),
             Topic("depression", "Angle of depression", "Looking down at an object.")),
            not_in_syllabus=("Problems with more than two right triangles", "Angles other than 30°, 45° and 60°")),
    Chapter(11, "areas-related-to-circles", "Areas Related to Circles", 6,
            "Areas of sectors and segments, and arc lengths.",
            (Topic("sector", "Sectors and arcs", "Area of a sector and length of an arc."),
             Topic("segment", "Segments", "Area of a segment = sector − triangle (central angle 60° or 90°).")),
            not_in_syllabus=("Segments with central angles other than 60° and 90°",)),
    Chapter(12, "surface-areas-and-volumes", "Surface Areas and Volumes", 6,
            "Surface areas and volumes of combinations of two solids.",
            (Topic("surface-area", "Surface area of combined solids", "Count only the faces you can see."),
             Topic("volume", "Volume of combined solids", "Add the volumes of the parts.")),
            not_in_syllabus=("Frustum of a cone", "Conversion of one solid into another")),
    Chapter(13, "statistics", "Statistics", 7,
            "Mean, median and mode of grouped data.",
            (Topic("mean", "Mean", "Direct, assumed-mean and step-deviation methods."),
             Topic("median", "Median", "l + ((n/2 − cf) / f) × h."),
             Topic("mode", "Mode", "l + ((f₁ − f₀) / (2f₁ − f₀ − f₂)) × h.")),
            not_in_syllabus=("Cumulative frequency graphs (ogives)", "Bimodal data")),
    Chapter(14, "probability", "Probability", 7,
            "Classical probability of single events.",
            (Topic("classical", "Probability of an event", "P(E) = favourable outcomes ÷ total outcomes."),
             Topic("complement", "Complementary events", "P(E) + P(not E) = 1.")),
            not_in_syllabus=("Set notation for events",)),
]

BY_SLUG: dict[str, Chapter] = {c.slug: c for c in CHAPTERS}


def topic_name(chapter: str, topic: str) -> str:
    c = BY_SLUG.get(chapter)
    return next((t.name for t in c.topics if t.id == topic), topic) if c else topic


# Where to practise after a mistake found in an UPLOADED notebook (generic algebra misconceptions).
ALGEBRA_LINKS = {
    "transposition_sign": ("pair-of-linear-equations", "substitution"),
    "sign_error": ("pair-of-linear-equations", "elimination"),
    "distribution": ("pair-of-linear-equations", "substitution"),
    "one_side_operation": ("pair-of-linear-equations", "substitution"),
    "inverse_operation": ("pair-of-linear-equations", "substitution"),
    "like_terms": ("pair-of-linear-equations", "elimination"),
    "invalid_cancellation": ("quadratic-equations", "factorisation"),
    "arithmetic": ("pair-of-linear-equations", "elimination"),
    "invalid_step": ("quadratic-equations", "factorisation"),
    "binomial_square": ("polynomials", "zeroes"),
    "coefficient_power": ("polynomials", "zeroes"),
    "factorisation": ("quadratic-equations", "factorisation"),
}


def practice_link(misconception_id: str | None) -> dict | None:
    """Chapter + topic to practise for a misconception (chapter ones carry their own)."""
    from .misconceptions import LIBRARY
    m = LIBRARY.get(misconception_id or "")
    if m and getattr(m, "chapter", ""):
        ch, tp = m.chapter, m.topic
    elif misconception_id in ALGEBRA_LINKS:
        ch, tp = ALGEBRA_LINKS[misconception_id]
    else:
        return None
    c = BY_SLUG[ch]
    return {"chapter": ch, "chapter_name": c.name, "topic": tp, "topic_name": topic_name(ch, tp)}
