"""Make public/Resume-upwork.pdf from public/Resume.pdf for the Upwork copy of the site.

Upwork forbids sharing contact details before a contract starts, so this rewrites the contact line
under the name: the email, phone number and LinkedIn are removed (the text is deleted from the PDF,
not covered up), the site link points at the Upwork copy (/upwork/), and an Upwork link is added.
The rest of the resume is untouched.

Re-run it whenever public/Resume.pdf changes:
    pip install pymupdf        # not a project dependency; only this script needs it
    python scripts/make_upwork_resume.py
"""

from __future__ import annotations

import sys
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "public" / "Resume.pdf"
OUT = ROOT / "public" / "Resume-upwork.pdf"

SITE = "https://varunkumarsaxena.tech/upwork/"
GITHUB = "https://github.com/creed-online"
UPWORK = "https://www.upwork.com/freelancers/~014df12f77dbd475a8"

GREY = (0x55 / 255, 0x55 / 255, 0x55 / 255)
BLUE = (0x05 / 255, 0x63 / 255, 0xC1 / 255)
# Times metrics match the resume's Liberation Serif, so the new line sits exactly like the old one.
FONT = "tiro"

LINE = [
    ("Jaipur & Bengaluru, India", None),
    ("  |  ", None),
    ("varunkumarsaxena.tech/upwork", SITE),
    ("  |  ", None),
    ("GitHub", GITHUB),
    ("  |  ", None),
    ("Upwork", UPWORK),
]

FORBIDDEN = ("@gmail", "varunkumarsaxena26", "9571788002", "linkedin", "mailto:", "tel:")


def contact_line(page: pymupdf.Page) -> dict:
    """The line under the name that holds the email address."""
    for block in page.get_text("dict")["blocks"]:
        for line in block.get("lines", []):
            text = "".join(s["text"] for s in line["spans"])
            if "@" in text and "|" in text:
                return line
    raise SystemExit("contact line not found in the resume (no line with '@' and '|')")


def leftovers(page: pymupdf.Page) -> list[str]:
    text = page.get_text().lower()
    uris = " ".join((link.get("uri") or "") for link in page.get_links()).lower()
    return [bad for bad in FORBIDDEN if bad in text or bad in uris]


def main() -> int:
    doc = pymupdf.open(SRC)
    page = doc[0]
    line = contact_line(page)
    rect = pymupdf.Rect(line["bbox"])
    span = line["spans"][0]
    size, baseline = span["size"], span["origin"][1]

    for link in page.get_links():
        if pymupdf.Rect(link["from"]).intersects(rect):
            page.delete_link(link)
    page.add_redact_annot(rect + (-1, -1, 1, 1))
    page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE)

    width = sum(pymupdf.get_text_length(t, fontname=FONT, fontsize=size) for t, _ in LINE)
    x = (page.rect.width - width) / 2
    for text, href in LINE:
        w = pymupdf.get_text_length(text, fontname=FONT, fontsize=size)
        page.insert_text((x, baseline), text, fontname=FONT, fontsize=size, color=BLUE if href else GREY)
        if href:
            page.insert_link({"kind": pymupdf.LINK_URI, "from": pymupdf.Rect(x, rect.y0, x + w, rect.y1), "uri": href})
        x += w

    for p in doc:
        left = leftovers(p)
        if left:
            raise SystemExit(f"contact details still in the PDF: {left}")
    doc.set_metadata({k: v for k, v in doc.metadata.items() if k in ("format", "title", "creator", "producer")} | {"author": "Varun Kumar Saxena"})
    doc.save(OUT, garbage=4, deflate=True)
    print(f"wrote {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
