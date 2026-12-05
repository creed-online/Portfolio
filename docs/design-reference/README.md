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
