# TODO: Build Checklist

Synced with [prd.md](prd.md) on 2026-12-05. Speed-first: Claude builds, the owner reviews.

---

## ✅ Done
- [x] Vite 8 + TypeScript project, pnpm
- [x] Git repo, pushed to `creed-online/Portfolio` (`main`)
- [x] `.gitignore` covers Python venv, caches, `.env`
- [x] Vitest installed (`pnpm test`, `pnpm test:watch`)
- [x] Folder structure from PRD §6
- [x] Template demo removed
- [x] Dependencies installed: `three`, `@types/three`, `gsap`, `lenis`

## 🔨 A. Hero engine (Scenes A + B)
- [x] `clamp`, seeded RNG, `scrollToProgress` in `src/utils/` **+ tests**
- [x] `src/core/`: renderer, camera, resize, DPR cap 2, HMR dispose; full-screen canvas behind HTML
- [x] One `Points` system with `aNoise` / `aName` / `aLatent` attributes; 20k desktop / 5k mobile
- [x] Custom GLSL: soft glowing points, additive blending
- [x] "Varun Kumar Saxena" sampled into points **+ tests** (count, bounds)
- [x] `uProgress1` morph: per-particle delay + curl noise swirl
- [x] Lenis + ScrollTrigger: 0–30% scroll → denoise; scrolling up re-noises
- [x] HUD `t = 1000…0 · seed N`, "scroll to denoise ↓" hint, "new seed" button
- [x] Subtitle *AI Full-Stack Engineer* fades in at `t = 0`

## 🔨 B. Embedding pipeline
- [ ] `public/data/projects.json`: 8–10 placeholder items (PRD §6 model)
- [ ] `scripts/embed.py` (fastembed → UMAP 3D → k-means → `projects.embedded.json`)
- [ ] Python test for output shape
- [ ] TS schema validator for project data **+ tests**
- [ ] Generated JSON committed (the site never needs Python at build time)

## 🎨 C. Design brief
- [ ] Research 6–8 top WebGL / AI-engineer portfolios
- [ ] `docs/design.md`: palette, fonts, HUD style, layout, motion rules

## 🔨 D. Latent space, transition, search, sections, deploy (Scenes C–E)
- [ ] Name → latent transition (`uProgress2`, 30–45% scroll); other particles fade to stars
- [ ] Explorer: orbit/zoom/pan, cluster colours + labels, HUD `dims: 384 → 3 · method: UMAP`
- [ ] Hover label + click → project panel; tap on mobile
- [ ] Keyword search → highlight + fly the camera **+ ranking tests**
- [ ] About + terminal-style contact; the cloud settles into the background
- [ ] Bloom post-processing
- [ ] `prefers-reduced-motion` and no-WebGL fallbacks
- [ ] SEO meta/OG tags; real text in the DOM; keyboard reachable
- [ ] `vite.config.ts` `base: '/Portfolio/'`; GitHub Actions: test → build → deploy

## 🔍 E. Review & ship
- [ ] Code review passes
- [ ] PRD §7 targets checked (fps, bundle < 300 KB gz, browsers)
- [ ] Draft PR opened; owner merges; enable GitHub Pages

## 👤 Owner to-do
- [ ] Replace the placeholder projects in `public/data/projects.json`, then re-run `scripts/embed.py`
- [ ] Bio, links and email for the About/Contact section

## Later (v1.1 / v2)
- [ ] Semantic search in the browser (`@huggingface/transformers`, needs approval)
- [ ] "Ask my portfolio" LLM terminal
- [ ] Audio-reactive particles
- [ ] WebGPU / TSL version
