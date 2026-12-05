# Design reference (approved 2026-12-05)

`b4-editorial-infrared.dc.html` is the approved mockup ("B4 · Editorial + Infrared") from the
Claude Design canvas. The site rebuild must match it. It is a reference file, not site code.

- Paper `#EFECE6`, ink `#121212`, accent **infrared `#FF2E4D`** used in a few small places only
- Rules `#D9D4CA`, muted text `#3A3833` / `#6B675F`
- Type: Instrument Serif (display), Inter (body), IBM Plex Mono (labels)
- Hero: static name + infrared dot portrait (noise → image, cross-fade to crisp halftone, hover "denoise lens" shows the original)
- Fig. 1: paper/ink latent-space scatter; one infrared point for the search match

## B7 · Infotree as a dendrogram (approved 2026-12-05)

`b7-infotree-dendrogram.dc.html` is the approved "Infotree": education, certifications and links
drawn as a dendrogram (root → 3 clusters → leaves). It ships twice from `src/infotree/data.ts`:

- the `#infotree` section on the main page (horizontal tree, leaf rows on the right; below 768px
  it switches to the vertical tree)
- the mobile-first `/links` page (`links/index.html`) for social bios, with the vertical tree

Hovering or focusing a leaf traces its branch to the root in infrared. The email leaf is the
"preferred channel" and is always infrared. The mockup's `preventDefault` on leaf taps is
mockup-only; on the site the leaves are real links.

## B9 · Case study as a paper (approved 2026-12-05)

`b9-case-study.dc.html` is the approved case-study page, one per project at `/work/<id>/`
(the mockup shows ARGOES). Masthead with "Paper No. 0N of 05", serif title with the infrared
square stop, a one-line claim, an infrared primary button with a 4px ink offset shadow, a sticky
mono TOC with reading time, then Fig. A (halftone → screenshot on scroll), Abstract, Problem,
Method with Fig. B (box-and-arrow pipeline; guard steps infrared with ink text), the third
section (Guardrails or a fitting heading), Results (big serif numbers) and Stack, closed by a
"Next paper" link that cycles through all five. The mockup's "Paper No. 02 → No. 03 spok1"
numbering is illustrative; the site numbers papers in work-table order.

Built from `src/papers/content/<id>.ts` (copy and sources) plus `public/data` (title, year,
cluster, links) by `pnpm gen:papers` (`scripts/gen-papers.mjs`), which writes
`work/<id>/index.html` with all text pre-rendered. `src/papers/page.ts` adds the TOC highlight,
reading time and the Fig. A cross-fade. Previews come from `public/previews/<id>.jpg` and
`<id>-ht.webp`; if either is missing the frame keeps a typographic fallback (title on the
infrared dot texture), never a broken image.
