"""
handwriting_reader.py — turns a notebook photo into structured steps.

Real mode  : Gemini multimodal reads the image and returns JSON (with a bounding
             box for every line, so the Red Pen can circle it on the photo).
Demo mode  : bundled sample images ship with a sidecar JSON describing what is
             written on them. The app labels these results "Demo sample" so they
             are never presented as live AI output.

Gemini is told to transcribe, not to correct: if a line is unclear it must say
so (unclear=true / low confidence) rather than invent a step.
"""
from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Optional

from PIL import Image, ImageOps
from pydantic import BaseModel, Field

from . import ai
from .schemas import ExtractedStep, Extraction

SAMPLES_DIR = Path(__file__).resolve().parent.parent / "samples"

SYSTEM = """You are a careful transcriber of Class 10 students' handwritten maths.
You TRANSCRIBE exactly what the student wrote. You never fix, complete or improve their working.
- question_text: the question as written (e.g. "Solve 2x + 5 = 15").
- question_expression: ONLY the maths of the question in plain ASCII algebra (e.g. "2x + 5 = 15",
  or for simplify/expand questions the expression, e.g. "(x + 3)^2 - x^2").
- problem_type: "solve" if it asks to solve an equation, "simplify" for simplify/expand/factorise.
- steps: every line of the student's working, top to bottom, EXCLUDING the question line.
  Use ASCII: ^ for powers, * or juxtaposition for multiply, / for divide, sqrt() for roots.
  For simplify questions, drop a leading '=' sign.
- bbox: [ymin, xmin, ymax, xmax] of that handwritten line, integers on a 0-1000 grid.
- confidence 0..1 for each line. If a line is smudged, crossed-out or ambiguous, set unclear=true and
  confidence below 0.5 and give your best guess in text. NEVER invent lines that are not on the page.
- readable=false if the image does not contain readable maths working at all."""


class _GeminiStep(BaseModel):
    text: str
    bbox: list[int] = Field(default_factory=list)
    confidence: float = 1.0
    unclear: bool = False


class _GeminiExtraction(BaseModel):
    question_text: str
    question_expression: str
    problem_type: str
    variable: str = "x"
    steps: list[_GeminiStep]
    readable: bool = True
    notes: str = ""


def prepare_image(data: bytes) -> tuple[bytes, str, tuple[int, int]]:
    """Fix phone-photo rotation, downscale large images, re-encode as compact high-clarity JPEG."""
    img = Image.open(io.BytesIO(data))
    img = ImageOps.exif_transpose(img).convert("RGB")
    img.thumbnail((1400, 1400))
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=82, optimize=True)
    return buf.getvalue(), "image/jpeg", img.size


def read_with_gemini(jpeg: bytes) -> Extraction:
    from google.genai import types

    parts = [types.Part.from_bytes(data=jpeg, mime_type="image/jpeg"),
             "Transcribe this student's question and handwritten working as JSON."]
    # Cap each model attempt at 25s so overloaded/stalled models fail over quickly to faster Flash/Lite models.
    raw: _GeminiExtraction = ai.generate_json(
        parts, _GeminiExtraction, SYSTEM, feature="handwriting", max_output=2400,
        timeout_ms=min(ai.TIMEOUT_MS, 25000),
    )
    steps = [ExtractedStep(text=s.text.strip(), bbox=s.bbox if len(s.bbox) == 4 else None,
                           confidence=max(0.0, min(1.0, s.confidence)), unclear=s.unclear)
             for s in raw.steps if s.text.strip()]
    ptype = "simplify" if raw.problem_type.lower().startswith(("simp", "exp", "fact")) else "solve"
    return Extraction(question_text=raw.question_text, question_expression=raw.question_expression,
                      problem_type=ptype, variable=raw.variable or "x", steps=steps,
                      source="gemini", readable=raw.readable and bool(steps), notes=raw.notes or None)


def list_samples() -> list[dict]:
    out = []
    for meta in sorted(SAMPLES_DIR.glob("*.json")):
        d = json.loads(meta.read_text())
        out.append({"id": meta.stem, "title": d["title"], "description": d["description"],
                    "tag": d.get("tag", ""), "image": f"/api/samples/{meta.stem}/image"})
    return out


def sample_image_path(sample_id: str) -> Optional[Path]:
    p = SAMPLES_DIR / f"{sample_id}.png"
    return p if p.exists() and p.parent == SAMPLES_DIR else None


def read_sample(sample_id: str) -> Extraction:
    meta = SAMPLES_DIR / f"{sample_id}.json"
    if not meta.exists() or meta.parent != SAMPLES_DIR:
        raise FileNotFoundError(sample_id)
    d = json.loads(meta.read_text())
    return Extraction(**d["extraction"], source="demo_sidecar")
