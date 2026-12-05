# TODO

Synced with [prd.md](prd.md). Editorial rebuild, current state.

## Done
- [x] Vite 8 + TypeScript project, pnpm; Vitest; GitHub Actions (tests, pytest, build, deploy to Pages)
- [x] Embedding pipeline: `scripts/embed.py`, 14 placeholder items, embedded JSON committed, schema validator and tests
- [x] Design: approved mockup in `docs/design-reference/`, `docs/design.md` rewritten
- [x] Shell: masthead, hero name, scale, abstract, work index, about, footer, SEO and OG tags
- [x] Portrait (Fig. 0): infrared halftone dots, denoise animation, hover lens, no-WebGL and reduced-motion fallbacks
- [x] Fig. 1: paper-and-ink scatter, hover card, project panel, keyword search, SVG fallback
- [x] Portrait and Fig. 1 lazy-loaded (dynamic import); work rows scroll to Fig. 1 and highlight the project
- [x] Legacy dark particle experience removed, with `gsap` and `lenis`
- [x] Pillow added to CI test deps so the halftone tests run
- [x] Checked the built site under `/Portfolio/` in headless Chrome: no 404s, no console errors

## Review and ship
- [ ] Code review passes
- [ ] Check bundle and speed targets from PRD §7 on a real device
- [ ] Draft PR opened; owner merges; enable GitHub Pages

## Owner to-do
- [x] Fill `[CITY]` in the masthead (`index.html`)
- [x] Fill the `[N]` numbers in Results (`index.html`)
- [x] Rewrite the About text and the abstract pitch (marked `[EDIT]` in `index.html`)
- [ ] Set your real email and LinkedIn in `CONTACT` in `src/config.ts`, and the same two in the footer of `index.html` (what visitors without JavaScript see)
- [ ] Replace the placeholder projects in `public/data/projects.json`, then re-run `scripts/embed.py`
- [ ] Add `public/og-image.png` (1200x630), then uncomment the og:image and twitter:image tags in `index.html`
- [ ] Add `public/Resume.pdf` (the Infotree's Resume.pdf leaf points there); also set `cv: 'Resume.pdf'` in `CONTACT` to show it in the footer

## Later (v1.1 / v2)
- [ ] Semantic search in the browser (`@huggingface/transformers`, needs approval)
- [ ] "Ask my portfolio" LLM terminal
- [ ] Blog posts as extra points in Fig. 1
