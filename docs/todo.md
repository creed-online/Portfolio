# TODO: Learn → Build Roadmap

Synced with [prd.md](prd.md) on 2026-12-05.

Each phase follows the loop in [prd.md §2](prd.md#2-how-we-work-learning-loop): **Learn → Try → Build → Check → Commit**.
Tick items as you go. Tell Claude "teach me <topic>" to start any **Learn** item.

Legend: 📘 learn · 🧪 try in `playground/` · 🔨 build in `src/` · ✅ check · ❓ decision needed

---

## 📍 Current status

- **Phase 0:** setup done; left for you: `clamp()` challenge, experiments, build look-around, checkpoint
- **Phase 1:** lessons done; challenges in `playground/01-cube` not started
- **Waiting on you:** approve `@types/three` (see the dependency tracker below)

---

## ❓ Decision tracker (PRD §11)

Each question must be answered **before** the phase that needs it.

| # | Question | Needed by | Status |
|---|---|---|---|
| 1 | Name shape: full name, initials or logo? | Phase 4 | ⏳ open |
| 2 | Vanilla three.js vs React Three Fiber | Phase 1 | 🟡 vanilla (default), please confirm |
| 3 | TypeScript or plain JS | Phase 0 | ✅ TypeScript (Vite TS template used) |
| 4 | Which 6–12 projects/skills go in the cloud | Phase 7 | ⏳ open |
| 5 | Domain: `username.github.io` or custom | Phase 13 | ⏳ open |
| 6 | Colour palette and font | Phase 11 | ⏳ open (research first) |

---

## 📦 Dependency tracker (PRD §5)

Nothing gets installed until it's approved.

| Package | Type | Phase | Status |
|---|---|---|---|
| `vite` 8 | dev | 0 | ✅ installed |
| `typescript` 7 | dev | 0 | ✅ installed |
| `@vitejs/devtools*` (3 pkgs) | dev | 0 | ⚠️ added by the Vite template, **not in the PRD**. Keep or remove? |
| `vitest` 5 | dev | 0 | ✅ installed |
| `three` | dep | 1 | ⏳ to install |
| `@types/three` | dev | 1 | ❓ **awaiting approval** (TypeScript types for three.js; add to PRD §5 once approved) |
| `gsap` | dep | 6 | ⏳ later |
| `lenis` | dep | 6 | ⏳ later |
| `@huggingface/transformers` | dep | 10 (v1.1) | ⏳ later, optional |
| Python: `sentence-transformers`, `umap-learn`, `scikit-learn` | offline | 7 | ⏳ later |

---

## Phase 0: Setup & tooling
**Learn**
- [x] 📘 What Vite does (dev server, bundling, `public/` vs `src/`)
- [x] 📘 How `pnpm dev` serves the site (Node, ports, localhost, HTTP)
- [x] 📘 WebSockets, HMR and the module graph
- [x] 📘 pnpm, `node_modules/`, lockfiles
- [x] 📘 Config files: `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `vite.config.ts`
- [x] 📘 Git basics (init, staging, small commits, `.gitignore`)

**Build**
- [x] 🔨 Create the Vite + TypeScript project with pnpm (`docs/` kept)
- [x] 🔨 `pnpm install`
- [ ] 🧪 Run the 4 `pnpm dev` experiments (CSS HMR, TS full reload, WS messages, TS→JS in the Network tab)
- [x] 🔨 `git init`, `git branch -M main`
- [x] 🔨 Add `.venv/`, `__pycache__/`, `.env` to `.gitignore`
- [x] 🔨 First commit (pushed to GitHub): *"Set up Vite + TypeScript project"*
- [x] 🔨 Add `vitest` (5.1.2), plus `test` and `test:watch` scripts
- [ ] 🔨 Mini challenge: `src/utils/math.ts` → `clamp()` **+ 3 tests** in `tests/math.test.ts`
- [x] 🔨 Create the folder structure from PRD §6 (with `.gitkeep` files)
- [x] 🔨 Add `"playground"` and `"tests"` to `tsconfig.json` → `include`
- [x] 🔨 Clean out the template demo (`counter.ts`, `src/assets/`, demo HTML/CSS)
- [ ] 🧪 `pnpm build` + `pnpm preview`; look inside `dist/`
- [ ] 🔨 Commit: *"Add vitest, clamp util, and project folder structure"*

**Check**
- [ ] ✅ `pnpm dev` runs, `pnpm test` passes, `pnpm build` succeeds
- [ ] ✅ Checkpoint: *dev vs build? Why commit the lockfile but not `node_modules/`? Where does `projects.json` go? Is vitest a dep or devDep?*
- [ ] ✅ Mini-checkpoint: *Why are types gone in the browser's `main.ts`? Why does CSS hot-swap but TS reload? What does `--host` do?*

## Phase 1: three.js fundamentals
**Learn**
- [x] 📘 Scene, camera, renderer (the film set); 3D coordinates
- [x] 📘 PerspectiveCamera: fov, aspect, near/far, frustum, z-fighting
- [x] 📘 Mesh = geometry + material; Basic vs Standard material; lights
- [x] 📘 Transforms (position, rotation in radians, scale) and the scene graph
- [x] 📘 The render loop (`setAnimationLoop`, delta time)
- [x] 📘 Resize + pixel ratio (cap at 2)
- [x] 📘 GPU cleanup (`dispose()`) + the HMR dispose hook

**Try:** `playground/01-cube` (open at `localhost:5173/playground/01-cube/`)
- [ ] 🔨 Install `three` (+ `@types/three` once approved)
- [ ] 🧪 Challenge 1: cube spinning at 1 rad/s using delta time
- [ ] 🧪 Challenge 2: resize without stretching; then break it on purpose
- [ ] 🧪 Challenge 3: `MeshStandardMaterial` → black cube → add lights
- [ ] 🧪 Challenge 4: a child sphere that orbits through the scene graph
- [ ] 🧪 Bonus: fov 20 vs 120

**Build**
- [ ] 🔨 `src/core/`: renderer, camera, resize, loop (just the engine, no cube)
- [ ] 🔨 Full-screen canvas *behind* normal HTML content (PRD §3: "one canvas behind HTML")
- [ ] 🔨 HMR dispose hook so there's no double canvas

**Check**
- [ ] ✅ Checkpoint: *pixelRatio cap? Forgetting `updateProjectionMatrix`? Why multiply by delta? Why does the child orbit? Why is the cube black?*
- [ ] 🔨 Commit

## Phase 2: Particles with BufferGeometry
- [ ] 📘 BufferGeometry & attributes (`position` as a Float32Array)
- [ ] 📘 `Points` + `PointsMaterial`
- [ ] 📘 Seeded random numbers (why the same seed → same noise)
- [ ] 🧪 10k random points in a sphere in `playground/02-points`
- [ ] 🔨 `src/utils/random.ts` seeded RNG **+ tests**
- [ ] 🔨 `src/particles/`: N particles at random "noise" positions (`aNoise`)
- [ ] 🔨 Particle count as one config value: ~20k desktop / ~5k mobile (PRD §3)
- [ ] ✅ Checkpoint: *Why is one `Points` object with 20k vertices faster than 20k meshes?*

## Phase 3: Shaders (GLSL) intro
- [ ] 📘 What the GPU does; vertex shader vs fragment shader
- [ ] 📘 Uniforms, attributes, varyings
- [ ] 📘 `ShaderMaterial`, `gl_Position`, `gl_PointSize`, `gl_FragColor`
- [ ] 📘 Soft round glowing points (distance from `gl_PointCoord`)
- [ ] 📘 Additive blending & `depthWrite: false`
- [ ] 📘 Loading `.glsl` files in Vite (`?raw` import or `assetsInclude`)
- [ ] 🧪 A point that pulses with a `uTime` uniform in `playground/03-shader`
- [ ] 🔨 Replace PointsMaterial with our own shaders in `src/shaders/`
- [ ] ✅ Checkpoint: *Explain what runs once per vertex and what runs once per pixel.*

## Phase 4: Sampling the name into points
- [ ] ❓ **Answer decision #1** (name shape) before starting
- [ ] 📘 Two approaches: (a) draw text on a 2D canvas and read the pixels, (b) 3D `TextGeometry` + `MeshSurfaceSampler`
- [ ] 📘 Pick one together
- [ ] 🧪 Turn the word "HELLO" into points in `playground/04-text-points`
- [ ] 🔨 `src/particles/targets/name.ts` → `aName` attribute **+ tests** (correct count, inside bounds)
- [ ] ✅ Checkpoint: *Why must every target shape have exactly N positions?*

## Phase 5: Diffusion concept + morph shader (Scenes A & B)
- [ ] 📘 How diffusion models work in simple terms (noise → image over timesteps)
- [ ] 📘 `mix()` / lerp and easing curves
- [ ] 📘 Per-particle delay (a random offset so particles don't all move at once)
- [ ] 📘 Curl / simplex noise in GLSL for swirling paths
- [ ] 🧪 Slider that morphs sphere ↔ cube points in `playground/05-morph`
- [ ] 🔨 `uProgress1` uniform blending `aNoise → aName` with swirl
- [ ] 🔨 HUD: `t = 1000…0 · seed 42` (Scene A)
- [ ] 🔨 Hint at the bottom: "scroll to denoise ↓" (Scene A)
- [ ] 🔨 Subtitle *AI Full-Stack Engineer* fades in at `t = 0` (Scene B)
- [ ] ✅ Checkpoint: *How does our animation imitate a real diffusion process, and where is it different?*

## Phase 6: Scroll-driven animation
- [ ] 📘 Scroll progress (0 → 1) as the "timeline" of the whole site
- [ ] 📘 Lenis smooth scroll + GSAP ScrollTrigger (scrub, pin)
- [ ] 📘 Why we animate uniforms instead of re-creating geometry
- [ ] 🔨 Add `gsap` + `lenis` *(agreed in PRD §5)*
- [ ] 🔨 Pure function `scrollToProgress()` **+ tests**
- [ ] 🔨 Map the scroll ranges from PRD §3:
  - [ ] 0–30% → `uProgress1` + the `t` counter (denoise)
  - [ ] 30–45% → reserved for `uProgress2` (wired in Phase 9)
  - [ ] 45–85% → explorer camera
  - [ ] 85–100% → About/Contact
- [ ] 🔨 Scrolling back up re-noises
- [ ] 🔨 "New seed" button that re-randomizes the noise path
- [ ] ✅ Checkpoint: *What does `scrub: true` do?*

## Phase 7: Embeddings (Python, offline)
- [ ] ❓ **Answer decision #4** (projects list, at least 6) before starting
- [ ] 📘 What an embedding is; why similar meaning → nearby vectors
- [ ] 📘 Cosine similarity, step by step
- [ ] 📘 Dimensionality reduction: PCA vs t-SNE vs UMAP
- [ ] 📘 k-means clustering
- [ ] 📘 Python virtual environments (`.venv`) and why we use one
- [ ] 🔨 Create `.venv`; install the Python packages *(agreed in PRD §5)*
- [ ] 🔨 Write `public/data/projects.json` with 6–12 real items (PRD §6 content model)
- [ ] 🔨 JSON validation for `projects.json` **+ tests** (PRD §8)
- [ ] 🔨 `scripts/embed.py`: embed → UMAP to 3D → cluster → write `projects.embedded.json` (adds `position`, `cluster`, `embedding`)
- [ ] 🔨 Python test: output shape, every project has a position (PRD §8)
- [ ] 🧪 Compare PCA vs UMAP layouts and pick the one that reads best
- [ ] ✅ Checkpoint: *Why can two points look close in 3D but be far apart in 384D?*

## Phase 8: Latent space scene (Scene D)
- [ ] 📘 Loading JSON and mapping data → particles
- [ ] 📘 OrbitControls (or a custom camera) for orbit/zoom/pan
- [ ] 📘 Raycasting against Points (hover & click)
- [ ] 📘 HTML labels positioned from 3D (projecting a point to the screen)
- [ ] 🔨 `src/latent/`: project points with cluster colours
- [ ] 🔨 Cluster labels (*LLM apps*, *Full stack*, *Infra*, *Data*…)
- [ ] 🔨 Hover label + click → project panel (`src/ui/`)
- [ ] 🔨 HUD: `dims: 384 → 3 · method: UMAP`
- [ ] 🔨 Mobile: tap instead of hover, simplified orbit (PRD §3)
- [ ] ✅ Checkpoint: *How do you convert a 3D position to screen pixels?*

## Phase 9: The big transition (Scene C: name → latent)
- [ ] 📘 A third target attribute (`aLatent`) and a second progress uniform
- [ ] 📘 Assigning particles: the few "hero" particles become project points, the rest become stars
- [ ] 🔨 Wire `uProgress2` to scroll 30–45%
- [ ] 🔨 Non-hero particles fade into background stars
- [ ] 🔨 Smooth camera hand-off from the hero view to the explorer view
- [ ] ✅ Checkpoint: *Why is this smoother than swapping two separate particle systems?*

## Phase 10: Search
- [ ] 🔨 v1: keyword/tag search → highlight matches + fly the camera to them **+ tests** for ranking
- [ ] 📘 v1.1: running an embedding model in the browser (transformers.js), lazy loading
- [ ] 🔨 `cosineSimilarity()` in utils **+ tests**
- [ ] 🔨 v1.1: semantic search: embed the query → cosine similarity → top matches *(add `@huggingface/transformers` only after agreeing)*
- [ ] ✅ Checkpoint: *Why do we lazy-load the model instead of loading it at startup?*

## Phase 11: Design, sections & polish (Scene E)
- [ ] 📘 Research 5–10 top creative portfolios (Awwwards, Codrops) and note what makes them work
- [ ] ❓ **Answer decision #6:** choose a palette and typography
- [ ] 🔨 About section: short bio + links in real HTML
- [ ] 🔨 Terminal-style contact block (`> contact --email`)
- [ ] 🔨 The cloud settles into the background during Scene E
- [ ] 📘 Post-processing: EffectComposer + UnrealBloomPass
- [ ] 🔨 Add bloom, tune glow, add a subtle cursor interaction on the particles
- [ ] ✅ Checkpoint: *Why does bloom cost performance, and how do we limit it?*

## Phase 12: Performance, accessibility & fallbacks (PRD §3 + §7)
- [ ] 📘 Measuring FPS and GPU cost (Chrome DevTools, `stats.js` in dev only)
- [ ] 🔨 Particle count by device; cap DPR on mobile
- [ ] 🔨 `prefers-reduced-motion`: no scroll morph, final states with fades
- [ ] 🔨 No-WebGL / weak device fallback: static name image + HTML project list
- [ ] 🔨 SEO: meta/OG tags; name, bio and projects as real text in the DOM
- [ ] 🔨 Keyboard: every link, button and project is reachable with Tab
- [ ] ✅ PRD §7 targets:
  - [ ] 60 fps mid-range laptop · ≥ 30 fps mid-range phone
  - [ ] First paint < 2 s on 4G
  - [ ] JS bundle < 300 KB gzipped (excluding the search model)
  - [ ] Works in latest Chrome, Edge, Firefox and Safari (desktop + mobile)

## Phase 13: Deploy
- [ ] ❓ **Answer decision #5** (domain) before starting
- [ ] 📘 GitHub Pages + Actions; Vite `base` path
- [ ] 🔨 Set `base` in `vite.config.ts`
- [ ] 🔨 `.github/workflows/deploy.yml`: install → vitest → Python test → build → deploy
- [ ] 🔨 Push the repo, enable Pages
- [ ] ✅ Live URL works; tests run in CI

---

## 🏁 Done when (PRD §9)

**Learning: you can explain…**
- [ ] the render loop, BufferGeometry attributes, and the vertex vs fragment shader split
- [ ] how to write a ShaderMaterial from scratch
- [ ] embeddings, cosine similarity and UMAP, to a non-engineer
- [ ] how scroll position becomes a shader uniform

**Product**
- [ ] Live on GitHub Pages
- [ ] Meets PRD §7 targets
- [ ] Works with WebGL off and with reduced motion on
- [ ] At least 6 real projects in the latent space

---

## Phase 14: Stretch (v2, PRD §10)
- [ ] "Ask my portfolio" LLM terminal (serverless proxy)
- [ ] Audio-reactive particles
- [ ] WebGPU / TSL version of the particle system
- [ ] Blog posts as extra points in the cloud
