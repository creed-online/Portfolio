import json
import sys
from pathlib import Path

try:
    from PIL import Image, ImageDraw
except ImportError:  # pragma: no cover - CI test deps may not list Pillow yet
    import pytest

    pytest.skip("Pillow not installed", allow_module_level=True)

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import previews  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent.parent


def page_like(w=1440, h=900):
    """White page with a black headline block, like a screenshot."""
    im = Image.new("RGB", (w, h), (255, 255, 255))
    ImageDraw.Draw(im).rectangle((100, 100, 700, 300), fill=(0, 0, 0))
    return im


def test_every_project_has_a_source():
    data = json.loads((ROOT / "public" / "data" / "projects.json").read_text(encoding="utf-8"))
    ids = {it["id"] for it in data if it["kind"] == "project"}
    assert ids == set(previews.SOURCES)


def test_source_url():
    assert previews.source_url({"kind": "live", "url": "https://argoes.app"}) == "https://argoes.app"
    assert previews.source_url({"kind": "github", "repo": "spok1"}) == "https://opengraph.githubassets.com/1/creed-online/spok1"
    assert previews.source_url({"kind": "github", "repo": "x", "key": "2"}).startswith("https://opengraph.githubassets.com/2/")


def test_chrome_command_has_the_capture_flags():
    cmd = previews.chrome_command("https://a.b", Path("out.png"), chrome=Path("chrome"))
    assert cmd[0] == "chrome" and cmd[-1] == "https://a.b"
    for flag in ("--headless=new", "--hide-scrollbars", "--window-size=1440,900", "--virtual-time-budget=8000"):
        assert flag in cmd
    assert any(a.startswith("--screenshot=") for a in cmd)


def test_cover_box_keeps_aspect_and_top():
    # 1440x900 is exactly 16:10, the preview ratio: no crop.
    assert previews.cover_box((1440, 900), (560, 350)) == (0, 0, 1440, 900)
    # Tall page: keep the top.
    x0, y0, x1, y1 = previews.cover_box((1000, 2000), (560, 350))
    assert (x0, y0, x1) == (0, 0, 1000) and y1 == round(1000 / 1.6)
    # Wide: trim both sides equally.
    x0, y0, x1, y1 = previews.cover_box((2000, 500), (560, 350))
    assert y0 == 0 and y1 == 500 and x1 - x0 == 800 and x0 == 600


def test_contain_on_fits_inside():
    out = previews.contain_on(Image.new("RGB", (1200, 600), (0, 0, 0)), (560, 350), (255, 255, 255), margin=0)
    assert out.size == (560, 350)
    assert out.getpixel((280, 5)) == (255, 255, 255)  # letterbox
    assert out.getpixel((280, 175)) == (0, 0, 0)


def test_looks_blank():
    assert previews.looks_blank(Image.new("RGB", (100, 100), (255, 255, 255)))
    assert not previews.looks_blank(page_like())


def test_frame_sizes():
    assert previews.frame(page_like(), "live").size == previews.SIZE
    assert previews.frame(Image.new("RGB", (1200, 600)), "github").size == previews.SIZE


def test_preview_tone_keeps_white_as_paper():
    t = previews.preview_tone(page_like(560, 350))
    assert t.mode == "L"
    assert t.getpixel((500, 330)) == 255  # white background stays white (no dots)
    assert t.getpixel((150, 150)) < 60  # the headline block stays dark


def test_halftone_on_paper():
    ht = previews.halftone_on_paper(page_like(560, 350))
    assert ht.size == (560, 350) and ht.mode == "RGB"
    assert ht.getpixel((540, 340)) == previews.PAPER
    px = [ht.getpixel((x, y)) for x in range(0, 560, 2) for y in range(0, 350, 2)]
    reds = sum(1 for p in px if p[0] > 200 and p[1] < 120)
    assert reds > 250


def test_typographic_card():
    card = previews.typographic_card("A very long project title that will not fit at 64px", "github · repo")
    assert card.size == previews.SIZE
    assert not previews.looks_blank(card)


def test_build_one_falls_back_without_raw(tmp_path=None):
    if tmp_path is None:
        import tempfile

        tmp_path = Path(tempfile.mkdtemp())
    raw, out = tmp_path / "raw", tmp_path / "out"
    raw.mkdir()
    assert previews.build_one("x", "X", {"kind": "live", "url": "https://x.dev"}, raw, out) == "fallback"
    page_like().save(raw / "y.png")
    assert previews.build_one("y", "Y", {"kind": "live", "url": "https://y.dev"}, raw, out) == "source"
    assert Image.open(out / "y.jpg").size == (560, 350)
    assert Image.open(out / "y-ht.webp").size == (560, 350)


def test_committed_previews_exist():
    for pid in previews.SOURCES:
        assert (ROOT / "public" / "previews" / f"{pid}.jpg").is_file()
        assert (ROOT / "public" / "previews" / f"{pid}-ht.webp").is_file()


if __name__ == "__main__":  # lets the tests run where pytest isn't installed
    tests = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]
    for name, fn in tests:
        fn()
        print("ok", name)
    print(f"{len(tests)} passed")
