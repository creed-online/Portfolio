"""Work-table hover previews: a real screenshot and its infrared halftone, per project.

Writes into ``public/previews/`` (committed; the site never needs Python to build):

- ``<id>.jpg``: the real image, 560x350, JPEG q80.
- ``<id>-ht.webp``: the same image as an infrared halftone on paper (the "noise" the card
  shows before it cross-fades to the screenshot). Tone and dot functions come from
  ``halftone.py``.

Sources (``SOURCES`` below):

- Live sites: a 1440x900 screenshot from headless Chrome. ``--capture`` runs it::

      chrome.exe --headless=new --hide-scrollbars --window-size=1440,900 \\
          --virtual-time-budget=8000 --screenshot=<raw>/<id>.png <url>

- Repo-only projects: GitHub's social card,
  ``https://opengraph.githubassets.com/1/creed-online/<repo>``, fetched with urllib.

Raw captures are kept in ``scripts/.previews-raw/`` (git-ignored). Without ``--capture`` the
script rebuilds from whatever raw files are there. When a source is missing or broken the
preview falls back to a typographic card: the project title on paper.

    python scripts/previews.py --capture       # fetch + build
    python scripts/previews.py                 # rebuild from cached raw captures
"""

from __future__ import annotations

import argparse
import io
import json
import subprocess
import sys
import urllib.request
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageStat

sys.path.insert(0, str(Path(__file__).resolve().parent))
from halftone import colourise, crisp_alpha, tone  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "previews"
RAW = Path(__file__).resolve().parent / ".previews-raw"
PROJECTS = ROOT / "public" / "data" / "projects.json"
CHROME = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")

SIZE = (560, 350)
CELL = 6.0
PAPER = (0xEF, 0xEC, 0xE6)
INK = (0x12, 0x12, 0x12)
MUTED = (0x6B, 0x67, 0x5F)
# The first path segment is only a cache key; bump it per repo if GitHub serves a stale error.
OG_URL = "https://opengraph.githubassets.com/{key}/creed-online/{repo}"

# id -> where its preview comes from.
SOURCES: dict[str, dict[str, str]] = {
    "argoes": {"kind": "live", "url": "https://argoes.app"},
    "hireturant": {"kind": "live", "url": "https://hireturant.com"},
    "spok1": {"kind": "github", "repo": "spok1"},
    "corp-project-manager": {"kind": "github", "repo": "CORP-Project-Manager"},
    "raksh-india-portal": {"kind": "github", "repo": "Raksh-India", "key": "2"},  # key 1 returns 429
}


def source_url(src: dict[str, str]) -> str:
    """The URL a source is captured from."""
    if src["kind"] == "live":
        return src["url"]
    if src["kind"] == "github":
        return OG_URL.format(key=src.get("key", "1"), repo=src["repo"])
    raise ValueError(f"unknown source kind {src['kind']!r}")


def chrome_command(url: str, out: Path, chrome: Path = CHROME, profile: Path | None = None) -> list[str]:
    """Headless Chrome argv for a 1440x900 screenshot of `url`."""
    cmd = [
        str(chrome),
        "--headless=new",
        "--hide-scrollbars",
        "--window-size=1440,900",
        "--virtual-time-budget=8000",
        f"--screenshot={out}",
    ]
    if profile is not None:
        cmd.append(f"--user-data-dir={profile}")
    return cmd + [url]


def cover_box(src: tuple[int, int], dst: tuple[int, int], anchor_y: float = 0.0) -> tuple[int, int, int, int]:
    """Crop box with the aspect ratio of `dst` that covers `src`: centred horizontally,
    `anchor_y` 0 = keep the top (web pages), 0.5 = centre."""
    sw, sh = src
    target = dst[0] / dst[1]
    if sw / sh > target:  # too wide: trim the sides
        w = round(sh * target)
        x = (sw - w) // 2
        return (x, 0, x + w, sh)
    h = round(sw / target)
    y = round((sh - h) * anchor_y)
    return (0, y, sw, y + h)


def contain_on(img: Image.Image, size: tuple[int, int], bg: tuple[int, int, int], margin: float = 0.06) -> Image.Image:
    """`img` scaled to fit inside `size` less a margin, centred on a flat background."""
    w, h = size
    avail = (w * (1 - 2 * margin), h * (1 - 2 * margin))
    k = min(avail[0] / img.width, avail[1] / img.height)
    fitted = img.convert("RGB").resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)
    out = Image.new("RGB", size, bg)
    out.paste(fitted, ((w - fitted.width) // 2, (h - fitted.height) // 2))
    return out


def looks_blank(img: Image.Image, min_stddev: float = 4.0) -> bool:
    """True for a flat image (a failed or still-loading capture)."""
    stat = ImageStat.Stat(img.convert("L"))
    return stat.stddev[0] < min_stddev


def frame(img: Image.Image, kind: str, size: tuple[int, int] = SIZE) -> Image.Image:
    """The real preview: screenshots are cropped from the top, social cards are fitted whole."""
    if kind == "github":
        # The GitHub card is 2:1 on white; fit it whole so the repo name is never cut.
        return contain_on(img, size, (255, 255, 255), margin=0.0)
    box = cover_box(img.size, size, anchor_y=0.0)
    return img.convert("RGB").crop(box).resize(size, Image.LANCZOS)


def preview_tone(img: Image.Image, paper_cut: int = 232) -> Image.Image:
    """halftone.tone, but pixels that are near-white in the source stay paper. Web pages are
    mostly white, and tone()'s equalize would otherwise turn that white into a dense field."""
    toned = tone(img)
    keep_white = img.convert("RGB").convert("L").point(lambda v: 255 if v >= paper_cut else 0)
    return ImageChops.lighter(toned, keep_white)


def halftone_on_paper(img: Image.Image, cell: float = CELL) -> Image.Image:
    """Infrared halftone of `img` (same size) on paper, reusing halftone's tone and dot functions."""
    alpha = crisp_alpha(preview_tone(img), width=img.width, cell=cell)
    if alpha.size != img.size:
        alpha = alpha.resize(img.size, Image.LANCZOS)
    out = Image.new("RGBA", img.size, PAPER + (255,))
    out.alpha_composite(colourise(alpha))
    return out.convert("RGB")


def _font(names: list[str], size: int) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    for name in names:
        for base in (Path("C:/Windows/Fonts"), Path("/usr/share/fonts/truetype/dejavu"), Path("/Library/Fonts")):
            p = base / name
            if p.is_file():
                return ImageFont.truetype(str(p), size)
    return ImageFont.load_default(size=size)


def typographic_card(title: str, caption: str, size: tuple[int, int] = SIZE) -> Image.Image:
    """Fallback preview: the title, large, on paper, with a hairline and a mono caption."""
    w, h = size
    im = Image.new("RGB", size, PAPER)
    d = ImageDraw.Draw(im)
    pad = 36
    serif_names = ["georgiai.ttf", "georgia.ttf", "DejaVuSerif-Italic.ttf", "DejaVuSerif.ttf"]
    size_px = 64
    serif = _font(serif_names, size_px)
    while size_px > 20 and d.textlength(title, font=serif) > w - 2 * pad:
        size_px -= 4
        serif = _font(serif_names, size_px)
    mono = _font(["consola.ttf", "DejaVuSansMono.ttf"], 15)
    d.text((pad, pad), caption.upper(), font=mono, fill=MUTED)
    d.line((pad, pad + 30, w - pad, pad + 30), fill=INK, width=2)
    d.text((pad, h - pad), title, font=serif, fill=INK, anchor="ls")
    return im


def capture(pid: str, src: dict[str, str], raw: Path) -> Path | None:
    """Fetch one raw source into `raw/<id>.png`; None on failure."""
    raw.mkdir(parents=True, exist_ok=True)
    out = raw / f"{pid}.png"
    url = source_url(src)
    try:
        if src["kind"] == "live":
            # A throwaway Chrome profile inside the git-ignored raw directory.
            profile = (raw / "chrome-profile").resolve()
            subprocess.run(chrome_command(url, out.resolve(), profile=profile), check=True, timeout=90,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            req = urllib.request.Request(url, headers={"User-Agent": "portfolio-previews/1.0"})
            with urllib.request.urlopen(req, timeout=30) as res:
                data = res.read()
            with Image.open(io.BytesIO(data)) as im:
                im.convert("RGB").save(out, "PNG")
    except Exception as err:  # noqa: BLE001 - any failure means "use the fallback"
        print(f"  {pid}: capture failed ({err})")
        return None
    return out if out.is_file() else None


def build_one(pid: str, title: str, src: dict[str, str], raw: Path, out: Path) -> str:
    """Writes `<id>.jpg` and `<id>-ht.webp`; returns 'source' or 'fallback'."""
    real: Image.Image | None = None
    rp = raw / f"{pid}.png"
    if rp.is_file():
        try:
            with Image.open(rp) as im:
                im.load()
                if not looks_blank(im):
                    real = frame(im, src["kind"])
        except OSError:
            real = None
    used = "source"
    if real is None:
        used = "fallback"
        caption = source_url(src).split("://", 1)[1].split("/")[0] if src["kind"] == "live" else f"github · {src.get('repo', pid)}"
        real = typographic_card(title, caption)
    out.mkdir(parents=True, exist_ok=True)
    real.save(out / f"{pid}.jpg", "JPEG", quality=80, progressive=True, optimize=True)
    halftone_on_paper(real).save(out / f"{pid}-ht.webp", "WEBP", quality=80, method=6)
    return used


def project_titles(path: Path = PROJECTS) -> dict[str, str]:
    data = json.loads(path.read_text(encoding="utf-8"))
    return {it["id"]: it["title"] for it in data if it.get("kind") == "project"}


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--capture", action="store_true", help="fetch sources (Chrome + GitHub) before building")
    ap.add_argument("--raw", type=Path, default=RAW, help="raw capture directory (git-ignored)")
    ap.add_argument("--out", type=Path, default=OUT, help="output directory")
    ap.add_argument("--only", nargs="+", default=None, help="with --capture: fetch only these ids")
    args = ap.parse_args(argv)
    titles = project_titles()
    missing = sorted(set(titles) - set(SOURCES))
    if missing:
        print(f"warning: no preview source for {', '.join(missing)}")
    for pid, src in SOURCES.items():
        if args.capture and (args.only is None or pid in args.only):
            capture(pid, src, args.raw)
        used = build_one(pid, titles.get(pid, pid), src, args.raw, args.out)
        print(f"{pid}: {used} ({source_url(src)})")


if __name__ == "__main__":
    main()
