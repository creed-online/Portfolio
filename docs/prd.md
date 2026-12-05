# PRD: Editorial Portfolio

> A one-page portfolio for an AI full-stack engineer, laid out like a printed paper in black ink on warm paper with one infrared accent. A halftone portrait denoises itself into place, and the owner's work is shown as a figure: a map of embeddings.

| | |
|---|---|
| Status | Draft v2 (editorial rebuild; v1 was a dark particle scroll experience) |
| Owner | You |
| Builder | Claude (implements; owner reviews) |
| Created | 2026-12-05 |
| Hosting | GitHub Pages (static) |

---

## 1. Why this project exists

**Ship** a portfolio that shows AI-engineering skill instead of just claiming it. Speed of delivery comes first.

---

## 2. How we work

- Claude builds; the owner reviews and decides design and approach questions.
- Work is split into independent tasks, built on `agent/*` branches, reviewed, then opened as draft PRs.
- Every code change ships with passing tests (§8).

---

## 3. The experience (what a visitor sees)

One page of normal HTML. Design details are in [design.md](design.md); the approved mockup is in `docs/design-reference/`.

1. **Masthead and hero.** Mono masthead, the name in large serif type with a grain fading into clean letters, and a `t = 1000 ... t = 0` scale.
2. **Portrait (Fig. 0).** About 2,900 infrared halftone dots fly in from 3D noise and assemble into the owner's photo, then cross-fade to the crisp halftone. Hovering shows the original photo through a round "denoise lens".
3. **Abstract.** One-sentence pitch, methods (stack), results.
4. **Fig. 1, "The work, embedded."** A paper-and-ink scatter of the projects, skills and tools, from real embeddings (MiniLM 384-d, UMAP). Drag to turn it, hover for a card, click for a project panel, type to search. The best search match and the hovered dot turn infrared.
5. **Work index.** A numbered table with each project's nearest neighbour, cluster and year. Clicking a row scrolls to Fig. 1 and highlights it.
6. **About and contact.** A short bio and email, GitHub, LinkedIn and CV links.

### Fallbacks
- **`prefers-reduced-motion`:** the portrait shows the finished halftone, and Fig. 1 does not sway.
- **No WebGL:** the portrait shows the static halftone image; Fig. 1 is a static SVG scatter with the same search and panel.
- **Mobile:** stacked layout, tap instead of hover, bottom-sheet project panel.

---

## 4. Scope

### In scope (v1)
- Editorial one-page layout (masthead, hero, abstract, Fig. 1, work index, about, footer)
- Infrared halftone portrait with the denoise animation and hover lens
- Fig. 1: explorable embedding map with hover, click, project panel and search
- Real embeddings of project descriptions, computed offline (fastembed)
- Work index linked to Fig. 1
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
| `three` | Renders the portrait dots and Fig. 1 (both lazy-loaded) | Phase 1 |
| `@types/three` | TypeScript types for three.js (dev only) | Phase 1 |
| `@fontsource/instrument-serif`, `@fontsource-variable/inter`, `@fontsource/ibm-plex-mono` | Self-hosted fonts for the editorial type (no third-party requests) | Editorial rebuild |
| `vitest` | Unit tests for math and data logic | Phase 0 |
| `@huggingface/transformers` *(v1.1, optional)* | Runs a small embedding model in the browser for semantic search | Phase 10 |

`gsap` and `lenis` were used by the dark scroll experience and were removed with it.

**Decision: vanilla three.js, not React Three Fiber.** Fewer layers, full control of the render loop, smaller bundle.

### Offline embedding script (Python)

| Package | Why |
|---|---|
| `fastembed` | Turns each project description into a 384-dim embedding (MiniLM via ONNX; no PyTorch) |
| `umap-learn` | Reduces 384 dimensions to 3D coordinates for the cloud |
| `scikit-learn` | k-means clustering and PCA for comparison |
| `pillow` | Makes the halftone portrait (dot grid and the 880px original crop) with `scripts/halftone.py`; also installed in CI for its tests |

The script runs on your machine and writes `public/data/projects.embedded.json`. The browser only loads that JSON.

---

## 6. Architecture

```
Portfolio website/
├── docs/                  # prd.md, todo.md, design.md, design-reference/
├── playground/            # portrait and figure test pages (not deployed)
├── scripts/
│   ├── embed.py           # projects.json → embeddings → UMAP → coords
│   └── halftone.py        # photo → halftone dot grid and image
├── public/
│   ├── data/              # projects.json (you edit), projects.embedded.json (generated)
│   └── portrait/          # halftone image, dots JSON, 880px original crop
├── src/
│   ├── main.ts            # renders the HTML sections, lazy-mounts portrait and figure
│   ├── config.ts          # CONTACT links, asset paths
│   ├── style.css          # tokens and page layout
│   ├── portrait/          # three.js dots, timeline, lens
│   ├── figure/            # Fig. 1 (WebGL view, SVG fallback, labels, search styling)
│   ├── latent/            # picking, keyword search, cluster centroids
│   ├── ui/                # work index, contact, project panel
│   └── data/              # data loading and validation
├── tests/                 # vitest
├── index.html
└── .github/workflows/deploy.yml
```

**Key idea: the HTML is the site.** `main.ts` fills the work index, contact links and an SEO list from the embedded JSON. The portrait and figure are loaded afterwards with dynamic `import()`, so first paint needs no WebGL.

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
| Performance | Smooth on a mid-range laptop and phone; first paint is HTML and CSS only |
| Load | First paint < 2 s on 4G; JS < 300 KB gzipped in total (about 150 KB now, most of it three.js, loaded after first paint) |
| Accessibility | All content readable without WebGL; keyboard reachable; reduced-motion respected |
| SEO | Real HTML text for name, bio and projects (not only inside the figure); meta and OG tags |
| Browsers | Latest Chrome, Edge, Firefox and Safari (desktop and mobile) |

---

## 8. Testing

Each code change comes with tests, and they must pass before the work counts as done.

- **Unit (vitest):** cosine similarity and the work rows, search ranking, picking and projection, JSON schema validation, portrait timeline, lens maths and dot parsing, figure labels, styles and layout.
- **Python:** tests for `embed.py` (output shape, every project has a position) and `halftone.py`.
- **Manual visual check** in the browser for each phase (the WebGL drawing can't be unit-tested in a useful way).
- **CI:** tests run in the GitHub Action before deploy.

---

## 9. Success criteria

- [ ] Live on GitHub Pages
- [ ] Meets the performance targets in §7
- [ ] Works with WebGL off and with reduced motion on
- [ ] At least 6 real projects in the latent space

---

## 10. Later ideas (v2+)

- "Ask my portfolio": a terminal chat backed by an LLM through a small serverless proxy
- Blog posts as extra points in Fig. 1

---

## 11. Decisions

| # | Question | Decision |
|---|---|---|
| 1 | Hero text | **"Varun Kumar Saxena"** |
| 2 | Vanilla three.js vs R3F | Vanilla three.js |
| 3 | TypeScript or JS | TypeScript |
| 4 | Projects list | ⏳ Placeholders for now; owner fills `public/data/projects.json` |
| 5 | Domain | `creed-online.github.io/Portfolio/` for now (Vite `base: '/Portfolio/'`) |
| 6 | Palette and font | Editorial + Infrared, from `docs/design.md` |
| 7 | Embedding library | fastembed (lighter than sentence-transformers) |
| 8 | Direction | Editorial rebuild replaces the dark particle scroll experience (approved 2026-12-05) |
| 9 | three.js for the portrait and Fig. 1 | Yes. One renderer for both, lazy-loaded after first paint; SVG and static-image fallbacks without WebGL |
| 10 | Fonts | Instrument Serif, Inter and IBM Plex Mono, self-hosted via `@fontsource` packages |
| 11 | Pillow | Added to the Python scripts (and CI test deps) to build the halftone portrait |
| 12 | Original photo | Published as an 880px crop (`public/portrait/`), not the full-size file |
| 13 | Infrared use | Search best match and hovered dot in Fig. 1, plus the few spots listed in design.md |
