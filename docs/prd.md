# PRD: "Denoise → Latent Space" Portfolio

> A one-page 3D portfolio for an AI full-stack engineer. The site starts as noise, denoises itself into the owner's name, then breaks apart into an explorable embedding space of their work.

| | |
|---|---|
| Status | Draft v1 |
| Owner | You |
| Guide | Claude (teaches each topic, reviews your code) |
| Created | 2026-12-05 |
| Hosting | GitHub Pages (static) |

---

## 1. Why this project exists

There are two goals, and **learning comes first**:

1. **Learn** three.js, GLSL shaders, scroll-driven animation and embeddings well enough to explain every line of the finished site.
2. **Ship** a portfolio that makes people stop scrolling and shows AI-engineering skill instead of just claiming it.

If a shortcut would get the site done faster but skip the understanding, we don't take it.

---

## 2. How we work (learning loop)

Every phase in [todo.md](todo.md) follows the same loop:

| Step | Who | What happens |
|---|---|---|
| 1. **Learn** | Claude explains, you ask | Concept in plain terms, a tiny example, links to the best resource |
| 2. **Try** | You | A small standalone exercise in `playground/` (throwaway code) |
| 3. **Build** | You write, Claude guides | Add the feature to the real site in `src/` |
| 4. **Check** | Both | Tests pass, it runs in the browser, and you can explain it back in your own words |
| 5. **Commit** | You | One small commit per feature |

Rules:
- You choose which topic to go deep on. Claude doesn't jump ahead.
- Claude gives hints first, then partial code, and the full solution only if you ask.
- Each phase ends with a short checkpoint: 2–3 questions you should be able to answer.

---

## 3. The experience (what a visitor sees)

One page, one continuous WebGL canvas behind normal HTML content.

### Scene A: Noise (page load)
- ~20k glowing particles scattered randomly in 3D. It looks like static.
- A HUD in the corner shows `t = 1000 · seed 42`.
- A hint at the bottom says "scroll to denoise ↓".

### Scene B: Denoise (scroll 0–30%)
- As the visitor scrolls, `t` counts down from 1000 to 0.
- The particles flow (with slight swirling noise, not straight lines) into **your name in 3D**.
- At `t = 0` a subtitle fades in: *AI Full-Stack Engineer*.
- Scrolling up re-noises it. A **"new seed"** button replays it along a different random path.

### Scene C: Scatter → Embed (scroll 30–45%)
- The name breaks apart. Most particles fade into background "stars".
- A few hundred particles fly into position as **points in a latent space**: your projects, skills and tools.

### Scene D: Latent Space Explorer (scroll 45–85%)
- A 3D cloud of points grouped into clusters (e.g. *LLM apps*, *Full stack*, *Infra*, *Data*).
- The camera can orbit, zoom and pan. Hovering a point shows a label, and clicking one opens a project panel.
- **Search bar:** typing "chatbot" flies the camera to the nearest points and highlights them (semantic search).
- A small HUD reads `dims: 384 → 3 · method: UMAP`.

### Scene E: About + Contact (scroll 85–100%)
- The cloud settles into the background.
- A short bio, links, and a minimal terminal-style contact block (`> contact --email`).

### Fallbacks
- **`prefers-reduced-motion`:** no scroll morph. Show the final states with simple fades.
- **No WebGL / very weak device:** a static image of the name plus a normal HTML project list.
- **Mobile:** fewer particles (~5k), tap instead of hover, simplified orbit.

---

## 4. Scope

### In scope (v1)
- Noise → name particle morph driven by scroll
- Name → latent space transition
- Explorable project cloud with hover, click and a detail panel
- Real embeddings of project descriptions, computed offline
- Search over projects (keyword in v1, semantic in v1.1)
- About and contact sections
- Bloom/glow post-processing
- Reduced-motion and no-WebGL fallbacks
- Deploy to GitHub Pages with GitHub Actions

### Out of scope (v1)
- A backend or server
- A CMS (content lives in a JSON file)
- A blog
- A live LLM chat (possible later, see §10)

---

## 5. Tech stack

Every dependency is listed here with its reason. **Nothing gets added without being listed and agreed first.**

### Site (JavaScript/TypeScript, pnpm)

| Package | Why | When |
|---|---|---|
| `vite` | Dev server and build. Fast, and outputs static files for Pages | Phase 0 |
| `typescript` | Catch mistakes early; better autocomplete for three.js | Phase 0 |
| `three` | The 3D engine | Phase 1 |
| `gsap` (+ ScrollTrigger) | Ties scroll position to animation values (`t`, camera) | Phase 6 |
| `lenis` | Smooth scrolling that feels good with WebGL | Phase 6 |
| `vitest` | Unit tests for math and data logic | Phase 0 |
| `@huggingface/transformers` *(v1.1, optional)* | Runs a small embedding model in the browser for semantic search | Phase 10 |

**Decision: vanilla three.js, not React Three Fiber.** You learn the real API (scene, renderer, render loop) without a framework hiding it. R3F is easy to pick up afterwards. *(Open to change; see §11.)*

### Offline embedding script (Python)

| Package | Why |
|---|---|
| `sentence-transformers` | Turns each project description into a 384-dim embedding |
| `umap-learn` | Reduces 384 dimensions to 3D coordinates for the cloud |
| `scikit-learn` | k-means clustering and PCA for comparison |

The script runs on your machine and writes `public/data/projects.embedded.json`. The browser only loads that JSON.

---

## 6. Architecture

```
Portfolio website/
├── docs/                  # prd.md, todo.md, learning notes
├── playground/            # throwaway learning exercises (not deployed)
├── scripts/
│   └── embed.py           # projects.json → embeddings → UMAP → 3D coords
├── public/
│   └── data/
│       ├── projects.json            # you edit this
│       └── projects.embedded.json   # generated
├── src/
│   ├── main.ts            # boots everything
│   ├── core/              # renderer, camera, resize, render loop
│   ├── particles/         # geometry, shaders, targets (noise, name, cloud)
│   ├── shaders/           # .glsl files
│   ├── scroll/            # Lenis + ScrollTrigger timeline
│   ├── latent/            # cloud scene, raycasting, labels, search
│   ├── ui/                # HUD, project panel, sections
│   └── utils/             # seeded RNG, math, cosine similarity
├── tests/                 # vitest
├── index.html
└── .github/workflows/deploy.yml
```

**Key idea: one particle system, three target shapes.** Every particle stores three positions as attributes (`aNoise`, `aName`, `aLatent`). The vertex shader blends between them with uniforms (`uProgress1`, `uProgress2`) set by scroll. That's why the transitions feel continuous.

### Content model (`projects.json`)
```json
{
  "id": "rag-assistant",
  "title": "RAG Assistant",
  "summary": "One-line hook",
  "description": "2–4 sentences. This text gets embedded.",
  "tags": ["LLM", "RAG", "FastAPI"],
  "links": { "demo": "", "github": "" },
  "year": 2026,
  "kind": "project"
}
```
`kind` is one of `project | skill | tool`. The generated file adds `position: [x, y, z]`, `cluster` and `embedding`.

---

## 7. Non-functional requirements

| Area | Target |
|---|---|
| Performance | 60 fps on a mid-range laptop; ≥ 30 fps on mid-range phones |
| Load | First paint < 2 s on 4G; JS bundle < 300 KB gzipped (excluding the optional search model) |
| Accessibility | All content readable without WebGL; keyboard reachable; reduced-motion respected |
| SEO | Real HTML text for name, bio and projects (not only inside the canvas); meta and OG tags |
| Browsers | Latest Chrome, Edge, Firefox and Safari (desktop and mobile) |

---

## 8. Testing

Each code change comes with tests, and they must pass before the work counts as done.

- **Unit (vitest):** seeded RNG, text-to-points sampling, cosine similarity, search ranking, JSON schema validation, scroll-progress mapping.
- **Python:** a small test for `embed.py` (output shape, every project has a position).
- **Manual visual check** in the browser for each phase (shaders can't be unit-tested in a useful way).
- **CI:** tests run in the GitHub Action before deploy.

---

## 9. Success criteria

**Learning**
- [ ] You can explain the render loop, BufferGeometry attributes, and the vertex vs fragment shader split.
- [ ] You can write a ShaderMaterial from scratch.
- [ ] You can explain embeddings, cosine similarity and UMAP to a non-engineer.
- [ ] You can explain how scroll position becomes a shader uniform.

**Product**
- [ ] Live on GitHub Pages
- [ ] Meets the performance targets in §7
- [ ] Works with WebGL off and with reduced motion on
- [ ] At least 6 real projects in the latent space

---

## 10. Later ideas (v2+)

- "Ask my portfolio": a terminal chat backed by an LLM through a small serverless proxy
- Audio-reactive particles
- A WebGPU/TSL version of the particle system
- Blog posts as extra points in the cloud

---

## 11. Open questions

1. **Name shape:** full name, initials, or a logo? *(Affects the sampling approach in Phase 4.)*
2. **Vanilla three.js vs React Three Fiber:** vanilla is the default (§5). Confirm?
3. **TypeScript or plain JS?** TypeScript is the default.
4. **Projects list:** which 6–12 projects/skills go into the cloud?
5. **Domain:** `username.github.io` or a custom domain?
6. **Colour palette and font:** decide in Phase 11 after researching reference sites.
