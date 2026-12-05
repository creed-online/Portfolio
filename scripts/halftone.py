"""Hero portrait assets: infrared halftone, original crop and the coarse dot grid.

Reproduces the tuning approved on the design canvas (2026-12-05). Writes into
``public/portrait/`` (committed; the site never needs Python to build):

- ``portrait-infrared.webp`` (plus ``.png`` with ``--png``): crisp halftone, 1100 px wide, #FF2E4D dots on a
  transparent background (the page paper shows through).
- ``portrait-original.jpg``: the same crop, 880 px wide, for the hover lens.
- ``portrait-dots.json``: the coarse grid the three.js layer animates. Format::

      {"cols": 44, "hr": 66.968, "aspect": [341, 519], "rows": ["33224545...", ...]}

  ``rows[r][c]`` is a hex level 0-15 (0 = no dot). Odd rows are shifted right by half a
  cell. Dot centre in frame fractions: ``x = (c + (r % 2) * .5 + .5) / cols``,
  ``y = (r + .5) / hr``; diameter ``lvl / 15 * 1.1 / cols`` of the frame width.

The source photo is private: pass it with ``--src``; never copy it into the repo.

    python scripts/halftone.py --src path/to/portrait-src.png
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
SRC_REL = Path(".design-canvas/assets/portrait-src.png")
DEFAULT_OUT = ROOT / "public" / "portrait"

CROP = (0.31, 0.385, 0.69, 0.82)
INFRARED = (0xFF, 0x2E, 0x4D)

CRISP_WIDTH = 1100
CRISP_CELL = 8.5
CRISP_SCALE = 2
ORIGINAL_WIDTH = 880
COARSE_COLS = 44


def default_src(root: Path = ROOT) -> Path:
    """The design-canvas export in the main checkout (agent worktrees sit inside it)."""
    for base in (root, *root.parents):
        if (base / SRC_REL).is_file():
            return base / SRC_REL
    return root / SRC_REL


def crop_box(width: int, height: int, frac: tuple[float, float, float, float] = CROP) -> tuple[int, int, int, int]:
    """Pixel crop box (left, top, right, bottom); fractions truncated like the canvas did."""
    return (int(width * frac[0]), int(height * frac[1]), int(width * frac[2]), int(height * frac[3]))


def gamma_lut(gamma: float = 0.8) -> list[int]:
    """Lookup table for 255 * (v / 255) ** gamma."""
    return [round(255 * (v / 255) ** gamma) for v in range(256)]


def tone(img: Image.Image) -> Image.Image:
    """Grayscale -> equalize -> unsharp mask -> gamma 0.8. Returns mode L."""
    g = img.convert("RGB").convert("L")
    g = ImageOps.equalize(g)
    g = g.filter(ImageFilter.UnsharpMask(radius=3, percent=120, threshold=3))
    return g.point(gamma_lut(0.8))


def darkness(v: float) -> float:
    """0 = white paper, 1 = black ink."""
    return 1.0 - v / 255.0


def crisp_radius(dark: float, cell: float = CRISP_CELL) -> float:
    """Dot radius for the crisp halftone; 0 means skip (too small to read)."""
    r = cell * 0.52 * math.sqrt(max(0.0, min(dark, 0.92)))
    return r if r >= 0.45 else 0.0


def coarse_level(dark: float) -> int:
    """Hex level 0-15 for the animated grid; levels below 2 are dropped."""
    lvl = round(math.sqrt(max(0.0, min(dark, 0.95))) * 15)
    return 0 if lvl < 2 else lvl


def grid_centres(width: float, height: float, cell: float):
    """Staggered grid: yields (row, col, x, y) cell centres, odd rows offset by half a cell."""
    rows = int(math.floor(height / cell))
    cols = int(math.floor(width / cell))
    for r in range(rows):
        off = 0.5 if r % 2 else 0.0
        for c in range(cols):
            yield r, c, (c + off + 0.5) * cell, (r + 0.5) * cell


def sample(img: Image.Image, x: float, y: float) -> int:
    """Nearest-pixel sample, clamped to the image."""
    xi = min(max(int(x), 0), img.width - 1)
    yi = min(max(int(y), 0), img.height - 1)
    return img.getpixel((xi, yi))


def coarse_grid(toned: Image.Image, cols: int = COARSE_COLS) -> dict:
    """The coarse dot grid as {cols, hr, aspect, rows} (see module doc)."""
    w, h = toned.size
    cw = w / cols
    hr = h / cw
    blurred = toned.filter(ImageFilter.GaussianBlur(cw * 0.35))
    rows: list[str] = []
    for r in range(int(math.floor(hr))):
        off = 0.5 if r % 2 else 0.0
        line = []
        for c in range(cols):
            v = sample(blurred, (c + off + 0.5) * cw, (r + 0.5) * cw)
            line.append(format(coarse_level(darkness(v)), "x"))
        rows.append("".join(line))
    return {"cols": cols, "hr": round(hr, 3), "aspect": [w, h], "rows": rows}


def crisp_alpha(toned: Image.Image, width: int = CRISP_WIDTH, cell: float = CRISP_CELL,
                scale: int = CRISP_SCALE) -> Image.Image:
    """Dot coverage (mode L, 255 = dot) `width` px wide, drawn at `scale`x then LANCZOS-downsampled."""
    height = round(width * toned.height / toned.width)
    src = toned.resize((width, height), Image.LANCZOS)
    big = Image.new("L", (width * scale, height * scale), 0)
    draw = ImageDraw.Draw(big)
    # One extra row/column so partial cells at the right and bottom edges still get dots.
    for _, _, x, y in grid_centres(width + cell, height + cell, cell):
        r = crisp_radius(darkness(sample(src, x, y)), cell)
        if not r:
            continue
        X, Y, R = x * scale, y * scale, r * scale
        draw.ellipse((X - R, Y - R, X + R, Y + R), fill=255)
    return big.resize((width, height), Image.LANCZOS)


def colourise(alpha: Image.Image, colour: tuple[int, int, int] = INFRARED) -> Image.Image:
    """RGBA: a flat colour everywhere, `alpha` as coverage (transparent background)."""
    out = Image.new("RGBA", alpha.size, colour + (255,))
    out.putalpha(alpha)
    return out


def alpha_palette_png(alpha: Image.Image, colour: tuple[int, int, int] = INFRARED) -> Image.Image:
    """Lossless and ~4x smaller than RGBA: palette index = alpha, every entry the same colour."""
    pal = Image.frombytes("P", alpha.size, alpha.tobytes())
    pal.putpalette(bytes(colour) * 256)
    pal.info["transparency"] = bytes(range(256))
    return pal


def original_crop(cropped: Image.Image, width: int = ORIGINAL_WIDTH) -> Image.Image:
    height = round(width * cropped.height / cropped.width)
    return cropped.convert("RGB").resize((width, height), Image.LANCZOS)


def build(src: Path, out: Path, png: bool = False) -> dict:
    img = Image.open(src)
    img.load()
    cropped = img.crop(crop_box(*img.size))
    toned = tone(cropped)
    out.mkdir(parents=True, exist_ok=True)

    alpha = crisp_alpha(toned)
    # Lossless WebP is ~3x smaller than lossy q90 here: one flat colour, all detail in alpha.
    colourise(alpha).save(out / "portrait-infrared.webp", "WEBP", lossless=True, quality=100, method=6)
    if png:  # opt-in: the site only uses the WebP
        alpha_palette_png(alpha).save(out / "portrait-infrared.png", "PNG", optimize=True)

    original_crop(cropped).save(out / "portrait-original.jpg", "JPEG", quality=80, progressive=True, optimize=True)

    grid = coarse_grid(toned)
    (out / "portrait-dots.json").write_text(json.dumps(grid, separators=(",", ":")) + "\n", encoding="utf-8")
    return grid


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--src", type=Path, default=None, help="source photo (private; not committed)")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT, help="output directory")
    ap.add_argument("--png", action="store_true", help="also write portrait-infrared.png (unused by the site)")
    args = ap.parse_args(argv)
    grid = build(args.src or default_src(), args.out, png=args.png)
    dots = sum(ch != "0" for row in grid["rows"] for ch in row)
    print(f"wrote {args.out}: {grid['cols']}x{len(grid['rows'])} grid, {dots} dots")


if __name__ == "__main__":
    main()
