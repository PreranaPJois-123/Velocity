"""
Generates the demo notebook photos in backend/samples/ (PNG + sidecar JSON).

Each sample is a ruled notebook page with "handwritten" working (Caveat / Kalam
fonts, OFL-licensed, with per-letter jitter). Because we draw the page ourselves,
the sidecar records exactly what is written and where (bounding boxes on a
0-1000 grid, the same format Gemini returns). Demo mode uses that sidecar
instead of calling Gemini, and the UI labels it as a demo sample.

Run:  python scripts/make_samples.py
"""
from __future__ import annotations

import json
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "samples"
FONTS = [HERE / "caveat-latin-400-normal.woff", HERE / "kalam-latin-400-normal.woff"]
W, H = 1100, 1400
INK = [(28, 46, 120), (20, 30, 90), (40, 40, 60)]

SAMPLES = [
    dict(id="01_transposition", title="Solve 2x + 5 = 15", tag="Moving terms",
         description="A sign slip when moving +5 across the equals sign. Used for the Student A / B demo.",
         question_text="Solve: 2x + 5 = 15", question_expression="2x + 5 = 15", problem_type="solve",
         steps=["2x = 15 + 5", "2x = 20", "x = 10"]),
    dict(id="02_distribution", title="Solve 3(x + 2) = 21", tag="Brackets",
         description="The 3 multiplies only the x inside the bracket.",
         question_text="Solve: 3(x + 2) = 21", question_expression="3(x + 2) = 21", problem_type="solve",
         steps=["3x + 2 = 21", "3x = 19", "x = 19/3"]),
    dict(id="03_binomial", title="Simplify (x + 3)² − x²", tag="Identities",
         description="(a + b)² written as a² + b² — the 2ab term is missing.",
         question_text="Simplify: (x + 3)^2 - x^2", question_expression="(x + 3)^2 - x^2",
         problem_type="simplify", steps=["= x^2 + 9 - x^2", "= 9"]),
    dict(id="04_correct", title="Solve 5x − 3 = 12", tag="All correct",
         description="A fully correct solution — TIKO should celebrate, not invent a mistake.",
         question_text="Solve: 5x - 3 = 12", question_expression="5x - 3 = 12", problem_type="solve",
         steps=["5x = 12 + 3", "5x = 15", "x = 3"]),
    dict(id="05_multiple", title="Solve 4x − 7 = 2x + 5", tag="Two mistakes",
         description="Two separate mistakes — TIKO must point at the FIRST one.",
         question_text="Solve: 4x - 7 = 2x + 5", question_expression="4x - 7 = 2x + 5", problem_type="solve",
         steps=["4x - 2x = 5 - 7", "2x = -2", "x = 1"]),
    dict(id="06_arithmetic", title="Solve x + 8 = 21", tag="Calculation slip",
         description="Right method, wrong subtraction.",
         question_text="Solve: x + 8 = 21", question_expression="x + 8 = 21", problem_type="solve",
         steps=["x = 21 - 8", "x = 12"]),
    dict(id="07_unreadable", title="Solve 6x + 4 = 28 (smudged)", tag="Unclear handwriting",
         description="One line is smudged — TIKO must ask instead of guessing.",
         question_text="Solve: 6x + 4 = 28", question_expression="6x + 4 = 28", problem_type="solve",
         steps=["6x = 28 - 4", "6x = 24", "x = 4"], smudge=1),
    dict(id="08_inverse", title="Solve 3x = 12", tag="Inverse operations",
         description="Subtracting 3 instead of dividing by 3.",
         question_text="Solve: 3x = 12", question_expression="3x = 12", problem_type="solve",
         steps=["x = 12 - 3", "x = 9"]),
]


def paper() -> Image.Image:
    img = Image.new("RGB", (W, H), (252, 250, 243))
    d = ImageDraw.Draw(img)
    for y in range(170, H, 72):
        d.line([(0, y), (W, y)], fill=(196, 214, 236), width=2)
    d.line([(118, 0), (118, H)], fill=(238, 160, 160), width=3)
    for y in range(90, H, 220):  # punch holes
        d.ellipse((30, y, 62, y + 32), fill=(232, 228, 218))
    return img


def hand_line(d: ImageDraw.ImageDraw, x: int, y: int, text: str, font: ImageFont.FreeTypeFont,
              sup_font: ImageFont.FreeTypeFont, ink, rnd: random.Random) -> tuple[int, int, int, int]:
    """Draw text letter by letter with small jitter; '^2' becomes a raised small 2."""
    x0, cx = x, x
    top, bottom = y + 999, y - 999
    i = 0
    while i < len(text):
        ch = text[i]
        if ch == "^" and i + 1 < len(text):
            sup = text[i + 1]
            d.text((cx, y - font.size * 0.08 + rnd.uniform(-2, 2)), sup, font=sup_font, fill=ink)
            cx += sup_font.getlength(sup) + 2
            i += 2
            continue
        dy = rnd.uniform(-3, 3)
        d.text((cx, y + dy), ch, font=font, fill=ink)
        bb = d.textbbox((cx, y + dy), ch, font=font)
        if ch.strip():
            top, bottom = min(top, bb[1]), max(bottom, bb[3])
        cx += font.getlength(ch) + rnd.uniform(-1, 1.5) + (4 if ch == " " else 0)
        i += 1
    return int(x0), int(top - 6), int(cx), int(bottom + 6)


def smudge(img: Image.Image, box, rnd: random.Random) -> Image.Image:
    x0, y0, x1, y1 = (int(v) for v in box)
    region = img.crop((x0, y0, x1, y1)).filter(ImageFilter.GaussianBlur(7))
    img.paste(region, (x0, y0))
    d = ImageDraw.Draw(img)
    for _ in range(9):  # crossing-out scribbles
        sx, sy = rnd.randint(x0 + 30, x0 + 120), rnd.randint(y0 + 5, y1 - 5)
        d.line([(sx, sy), (rnd.randint(x1 - 150, x1 - 20), rnd.randint(y0 + 5, y1 - 5))],
               fill=(40, 50, 110), width=3)
    return img


def norm(box) -> list[int]:
    x0, y0, x1, y1 = box
    return [round(y0 / H * 1000), round(x0 / W * 1000), round(y1 / H * 1000), round(x1 / W * 1000)]


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for n, s in enumerate(SAMPLES):
        rnd = random.Random(42 + n)
        font_path = FONTS[n % 2]
        size = 66 if n % 2 == 0 else 54
        font = ImageFont.truetype(str(font_path), size)
        sup = ImageFont.truetype(str(font_path), int(size * 0.6))
        img = paper()
        d = ImageDraw.Draw(img)
        ink = INK[n % len(INK)]
        title_font = ImageFont.truetype(str(font_path), size - 6)
        hand_line(d, 150, 92, f"Q{n + 1}.  {s['question_text']}", title_font, sup, ink, rnd)
        steps = []
        y = 236
        for k, line in enumerate(s["steps"], start=1):
            x = 190 + rnd.randint(-10, 14)
            box = hand_line(d, x, y + rnd.randint(-6, 4), line, font, sup, ink, rnd)
            unclear = s.get("smudge") == k
            if unclear:
                img = smudge(img, (box[0] - 10, box[1], box[2] + 20, box[3]), rnd)
                d = ImageDraw.Draw(img)
            steps.append({"text": line, "bbox": norm(box), "confidence": 0.3 if unclear else 0.97,
                          "unclear": unclear})
            y += 144
        img = img.rotate(rnd.uniform(-1.2, 1.2), resample=Image.BICUBIC, fillcolor=(240, 238, 232))
        img.save(OUT / f"{s['id']}.png", optimize=True)
        meta = {"title": s["title"], "description": s["description"], "tag": s["tag"],
                "extraction": {"question_text": s["question_text"],
                               "question_expression": s["question_expression"],
                               "problem_type": s["problem_type"], "variable": "x", "steps": steps,
                               "readable": True, "notes": "Demo sample: transcription from the answer key."}}
        (OUT / f"{s['id']}.json").write_text(json.dumps(meta, indent=2))
        print("wrote", s["id"])


if __name__ == "__main__":
    main()
