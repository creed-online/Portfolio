import json
import math
import sys
from pathlib import Path

try:
    from PIL import Image, ImageDraw
except ImportError:  # pragma: no cover - CI test deps may not list Pillow yet
    import pytest

    pytest.skip("Pillow not installed", allow_module_level=True)

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import halftone  # noqa: E402


def gradient(w=88, h=134):
    """Left half white, right half black."""
    im = Image.new("RGB", (w, h), (255, 255, 255))
    d = ImageDraw.Draw(im)
    d.rectangle((w // 2, 0, w, h), fill=(0, 0, 0))
    return im


def test_crop_box_truncates_like_canvas():
    # The approved source is 896x1195; the canvas crop came out 341x519.
    box = halftone.crop_box(896, 1195)
    assert box == (277, 460, 618, 979)
    assert (box[2] - box[0], box[3] - box[1]) == (341, 519)


def test_gamma_lut_endpoints_and_brightens():
    lut = halftone.gamma_lut(0.8)
    assert len(lut) == 256 and lut[0] == 0 and lut[255] == 255
    assert lut[128] == round(255 * (128 / 255) ** 0.8)
    assert all(lut[v] >= v for v in range(256))


def test_tone_returns_grayscale_same_size():
    im = gradient()
    t = halftone.tone(im)
    assert t.mode == "L" and t.size == im.size
    assert t.getpixel((2, 2)) > 200 and t.getpixel((80, 100)) < 50


def test_tone_accepts_rgba():
    im = gradient().convert("RGBA")
    assert halftone.tone(im).mode == "L"


def test_darkness():
    assert halftone.darkness(255) == 0
    assert halftone.darkness(0) == 1


def test_crisp_radius_caps_and_skips():
    cell = halftone.CRISP_CELL
    assert halftone.crisp_radius(1.0) == halftone.crisp_radius(0.92)
    assert math.isclose(halftone.crisp_radius(0.92), cell * 0.52 * math.sqrt(0.92))
    assert halftone.crisp_radius(0.0) == 0
    # r < 0.45 is skipped: sqrt(d) < 0.45 / (8.5 * .52) -> d < ~0.0103
    assert halftone.crisp_radius(0.01) == 0
    assert halftone.crisp_radius(0.011) > 0.45


def test_coarse_level():
    assert halftone.coarse_level(1.0) == round(math.sqrt(0.95) * 15) == 15
    assert halftone.coarse_level(0.0) == 0
    assert halftone.coarse_level(0.005) == 0  # sqrt(.005) * 15 = 1.06 -> 1 -> dropped
    assert halftone.coarse_level(0.02) == 2
    assert halftone.coarse_level(0.25) == round(0.5 * 15)
    assert all(halftone.coarse_level(d / 100) in (0, *range(2, 16)) for d in range(101))


def test_grid_centres_staggered():
    pts = list(halftone.grid_centres(40, 20, 10))
    assert len(pts) == 4 * 2
    assert pts[0] == (0, 0, 5.0, 5.0)
    row1 = [p for p in pts if p[0] == 1]
    assert row1[0][2] == 10.0 and row1[0][3] == 15.0  # odd row shifted half a cell


def test_coarse_grid_shape_and_tones():
    toned = halftone.tone(gradient())
    g = halftone.coarse_grid(toned, cols=8)
    cw = 88 / 8
    assert g["cols"] == 8 and g["aspect"] == [88, 134]
    assert math.isclose(g["hr"], round(134 / cw, 3))
    assert len(g["rows"]) == math.floor(134 / cw)
    assert all(len(r) == 8 and all(c in "0123456789abcdef" for c in r) for r in g["rows"])
    # white half -> no dots, black half -> full dots
    assert g["rows"][4][0] == "0"
    assert g["rows"][4][7] == "f"


def test_crisp_alpha_size_and_coverage():
    toned = halftone.tone(gradient())
    a = halftone.crisp_alpha(toned, width=110, cell=8.5)
    assert a.mode == "L" and a.size == (110, round(110 * 134 / 88))
    left = sum(a.crop((0, 0, 40, a.height)).tobytes()) / (40 * a.height)
    right = sum(a.crop((70, 0, 110, a.height)).tobytes()) / (40 * a.height)
    assert left < 5 and right > 100


def test_colourise_and_palette_round_trip():
    alpha = Image.linear_gradient("L").resize((16, 16))
    rgba = halftone.colourise(alpha)
    assert rgba.getpixel((3, 15))[:3] == halftone.INFRARED
    assert rgba.getchannel("A").tobytes() == alpha.tobytes()
    pal = halftone.alpha_palette_png(alpha).convert("RGBA")
    assert pal.tobytes() == rgba.tobytes()


def test_build_end_to_end(tmp_path=None):
    if tmp_path is None:  # plain-python runner
        import tempfile

        tmp_path = Path(tempfile.mkdtemp())
    src = tmp_path / "src.png"
    Image.new("RGB", (300, 400), (90, 90, 90)).save(src)
    out = tmp_path / "out"
    grid = halftone.build(src, out)
    names = sorted(p.name for p in out.iterdir())
    assert names == ["portrait-dots.json", "portrait-infrared.webp", "portrait-original.jpg"]
    with_png = tmp_path / "out_png"
    halftone.build(src, with_png, png=True)
    assert (with_png / "portrait-infrared.png").exists()
    crisp = Image.open(out / "portrait-infrared.webp")
    assert crisp.width == 1100 and crisp.mode == "RGBA"
    assert Image.open(out / "portrait-original.jpg").width == 880
    data = json.loads((out / "portrait-dots.json").read_text(encoding="utf-8"))
    assert data == grid and data["cols"] == 44


if __name__ == "__main__":  # lets the tests run where pytest isn't installed
    tests = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]
    for name, fn in tests:
        fn()
        print("ok", name)
    print(f"{len(tests)} passed")
