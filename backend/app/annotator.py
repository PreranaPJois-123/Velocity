"""
annotator.py — the Red Pen. Marks the student's ORIGINAL photo with Pillow:
coral circle around the first wrong line, a pointer, a small 'TIKO spotted this'
tag, and soft green ticks next to lines that were verified correct.
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from .schemas import AnalysedStep, ExtractedStep

CORAL = (255, 107, 107)
MINT = (34, 197, 140)
AMBER = (245, 166, 35)
VIOLET = (108, 76, 220)

_FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/Library/Fonts/Arial Bold.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
]


def _font(size: int):
    for f in _FONT_CANDIDATES:
        if Path(f).exists():
            return ImageFont.truetype(f, size)
    return ImageFont.load_default()


def _box(bbox: list[int], w: int, h: int) -> tuple[int, int, int, int]:
    ymin, xmin, ymax, xmax = bbox
    return int(xmin / 1000 * w), int(ymin / 1000 * h), int(xmax / 1000 * w), int(ymax / 1000 * h)


def annotate(image_path: Path, out_path: Path, steps: list[ExtractedStep], analysed: list[AnalysedStep]) -> bool:
    """Returns False if there were no bounding boxes to draw (UI then falls back to the plain photo)."""
    img = Image.open(image_path).convert("RGB")
    w, h = img.size
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    status = {a.index: a.status for a in analysed}
    drew = False
    stroke = max(4, w // 220)

    for i, s in enumerate(steps, start=1):
        if not s.bbox:
            continue
        x0, y0, x1, y1 = _box(s.bbox, w, h)
        st = status.get(i)
        if st == "correct":
            # small tick in the margin to the right of the line
            cx, cy, r = min(w - 30, x1 + 30), (y0 + y1) // 2, max(12, (y1 - y0) // 3)
            d.line([(cx - r, cy), (cx - r // 3, cy + r * 2 // 3), (cx + r, cy - r * 2 // 3)],
                   fill=MINT + (235,), width=stroke, joint="curve")
            drew = True
        elif st == "first_error":
            pad_x, pad_y = int((x1 - x0) * 0.06) + 14, int((y1 - y0) * 0.35) + 8
            ell = (x0 - pad_x, y0 - pad_y, x1 + pad_x, y1 + pad_y)
            d.ellipse(ell, outline=CORAL + (240,), width=stroke + 2)
            d.ellipse((ell[0] + 3, ell[1] + 4, ell[2] - 2, ell[3] + 2), outline=CORAL + (120,), width=stroke // 2)
            # pointer + tag
            tag_font = _font(max(16, w // 45))
            label = "TIKO spotted this!"
            tw = d.textlength(label, font=tag_font)
            th = tag_font.size + 20
            if ell[2] + tw + 90 < w:      # room on the right: tag beside the circle
                tx, ty = ell[2] + 60, (ell[1] + ell[3]) // 2 - th // 2
                anchor = (tx - 16, ty + th // 2)
                target = (ell[2] - 4, (ell[1] + ell[3]) // 2)
            else:                         # otherwise underneath
                tx, ty = max(20, ell[0]), ell[3] + 24
                anchor = (tx + tw // 2, ty - 8)
                target = ((ell[0] + ell[2]) // 2, ell[3] - 2)
            d.line([anchor, target], fill=VIOLET + (235,), width=stroke)
            d.rounded_rectangle((tx - 16, ty - 8, tx + tw + 16, ty + th - 8), radius=14, fill=VIOLET + (235,))
            d.text((tx, ty), label, font=tag_font, fill=(255, 255, 255, 255))
            drew = True
        elif st in ("carried", "another_error"):
            cx, cy = min(w - 30, x1 + 30), (y0 + y1) // 2
            r = max(8, (y1 - y0) // 5)
            d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=AMBER + (220,), width=stroke // 2 + 1)

    if not drew:
        return False
    Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB").save(out_path, "PNG")
    return True
