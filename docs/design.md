# Design brief: Editorial + Infrared

Approved mockup: `docs/design-reference/b4-editorial-infrared.dc.html` (see the README next to it). The site matches it. The page looks like a printed paper: warm stock, black ink, one hot red used sparingly. The work is shown as a figure in that paper.

## 1. Principles
1. **Paper and ink first.** Most of the page is paper and ink. Infrared is the exception.
2. **Plain copy.** Say what was built and what it did. No "passionate", "cutting-edge" or "seamless".
3. **Every label is real.** Numbers in the mono labels (dot count, `t`, Fig. numbers) reflect actual state.
4. **Content works without WebGL.** The portrait and Fig. 1 are enhancements over HTML that already says everything.
5. **Motion explains.** Dots fly in because the portrait is "denoised". Nothing loops just to decorate.

## 2. Tokens (`src/style.css`)
| Token | Value | Use |
|---|---|---|
| `--paper` | `#EFECE6` | page background |
| `--ink` | `#121212` | text, rules, borders |
| `--infrared` | `#FF2E4D` | accent (see section 4) |
| `--rule` | `#D9D4CA` | hairlines, grid lines |
| `--muted` | `#3A3833` | secondary text (10.6:1 on paper) |
| `--muted-2` | `#6B675F` | tertiary text and hints (4.8:1 on paper) |
| `--row-hover` | `#E6E2DA` | work row hover |
| `--page-max` | `1440px` | page width |
| `--gutter` | `clamp(20px, 4vw, 64px)` | side padding |

Borders are 1.5px ink (frames, tags) or 1px (rules). The figure axes are 2px.

## 3. Type
- **Instrument Serif** (display): the hero name `clamp(64px, 10vw, 152px)`, section titles `clamp(52px, 6.5vw, 104px)`, footer title, abstract lead. Italic for the one emphasised word.
- **Inter Variable** (body): paragraphs and long text, 15 to 17px.
- **IBM Plex Mono** (labels): masthead, tags, captions, axis labels. 11px, uppercase, letter-spacing about 0.06em.
- Fonts are bundled with `@fontsource` packages, so there are no third-party font requests.

## 4. Where infrared is used (and only there)
- The hero's italic "Kumar" highlight block and the full stop after "Saxena".
- The `noise -> signal` tag on the scale and the "open to roles" badge dot and border.
- The portrait's halftone dots.
- Fig. 1: the best search match, and the project dot you hover. Nothing else in the figure is red.
- Launch chips, always ink text on infrared (never infrared text on paper): the work row tag on hover (`LIVE ↗` / `REPO ↗`), the touch card's `Open ↗`, the panel's `Open live ↗` / `View repo ↗`, and the `↵` key in the search hint.
- The work table preview's halftone, before it fades to the screenshot.
- The footer's "welcome." and focus outlines.

Never use it for body text, links in running copy, or cluster colours. Clusters in Fig. 1 are told apart by label and position, not hue.

## 5. Components (top to bottom)
- **Masthead.** Mono row (`Vol. 01 - Portfolio`, name, role, `[CITY], India - 2026`), a hairline, then the section nav, closed by a 2px ink rule.
- **Hero name.** `Varun Kumar Saxena.` as a static `h1`. An SVG noise layer grains the left side and fades to clean type. It is decoration and is `aria-hidden`.
- **Portrait with lens.** `Fig. 0`, 341:519, 1.5px ink frame. Infrared halftone dots (about 2,900) fly in from 3D noise, assemble into the photo, then cross-fade to the crisp halftone. Hovering shows a circular "denoise lens" with the original photo; tap or Enter pins it. The caption reports the dot count and the live `t` (`t = 500 · denoising`, `t = 0 · denoised`) and has a "Re-run denoise" button. It stays out of `aria-live` during autoplay and while the scale is being dragged, then announces once. On mobile the portrait sits under the name.
- **Scale.** `t = 1000 ... t = 0` with a tick row, the `noise -> signal` tag and a line. It is a slider that scrubs the portrait (`src/hero/scrub.ts`): the infrared tag is the thumb and shows the current `t` (`noise -> signal` at either end), ticks run up to the thumb and the solid line continues from it. Left is noise (t = 1000), right is signal (t = 0). `t` is linear in how formed the portrait looks, not in animation time, so t = 500 is a half-formed face. `role="slider"` labelled "Denoise the portrait", values 0-1000 with `aria-valuetext` like `t = 640, noise`. Drag, click the line to jump, or use the keys: left/right 50, Shift 200, PageUp/PageDown 200, Home = t = 1000, End = t = 0. `touch-action: pan-y` keeps vertical page scroll. It follows autoplay and "Re-run denoise", and grabbing it stops autoplay. A muted `drag to denoise` hint shows until the first interaction. Without WebGL it stays the static, decorative scale (one label, chip in the middle).
- **Abstract.** Three columns: Abstract (one-sentence pitch), Methods (stack), Results (numbers and the availability badge).
- **Fig. 1, "The work, embedded."** A paper-and-ink scatter of 14 projects, skills and tools (MiniLM 384-d, UMAP to 2D, shown on a slowly turning 3D plane). One set of grid, axes and `UMAP-1 / UMAP-2` labels, all drawn by the figure; the labels sit outside the plot, so the page gutter and the caption margin leave room. Drag to turn, hover for a card. Cluster names are placed at the cluster centres. See section 10 for clicks and search.
- **Work index.** A numbered list: No., project (with a `LIVE ↗` / `REPO ↗` tag), nearest neighbour (by embedding), cluster, year. Each row is the link to the project (section 10). On mobile the header row is hidden and each row stacks.
- **About.** Lead sentence and two short paragraphs. The owner's own words go here.
- **Footer.** "Correspondence welcome." with email, GitHub, LinkedIn and (when set) CV links, filled from `CONTACT` in `src/config.ts`.

## 6. Motion
- The portrait plays once when it first enters the viewport (about 4 seconds), and again on "Re-run denoise".
- The lens opens and closes with a short clip-path transition.
- Fig. 1 turns slowly when idle (sway) and eases toward a focused item. The project panel slides in and out quickly.
- Smooth scroll to Fig. 1 on the search shortcut.
- The work row preview follows the cursor (rAF, `transform` only) and fades from halftone to screenshot after about 350ms.
- `prefers-reduced-motion`: the portrait shows the finished halftone at once with no autoplay and no "Re-run denoise"; the scale still scrubs it (user-driven), starting at t = 0. The lens has no transition, Fig. 1 does not sway or ease, smooth scrolling is off, and the work preview sits beside the row and shows the screenshot at once.

## 7. Loading
First paint is HTML and CSS only. `three` and the portrait and figure modules are loaded with dynamic `import()`: the portrait immediately (it is above the fold), Fig. 1 when `#latent` is within 400px of the viewport. The static halftone image is in the frame from the start (same size, so no layout shift) and is hidden once the canvas is drawing.

## 8. Accessibility
- Real HTML for the name, abstract, work index and a visually hidden list of everything in Fig. 1.
- The portrait frame is a `button` with `aria-pressed` and an `aria-label`; the status line is `aria-live`.
- Fig. 1 has an `aria-live` search status, a hidden list of buttons so every point is reachable by keyboard, and the panel is a modal dialog: focus moves in, Tab is trapped, Esc closes, focus returns.
- Contrast: body text 10.6:1 or better, hints 4.8:1. Infrared on paper is only used for large shapes and for text 24px or bigger.
- Skip link, visible focus outlines (infrared), 44px minimum touch targets for the replay button.
- Fully usable without JavaScript apart from the figure: `noscript` points to the data.

## 9. Fallbacks
- **No WebGL or context lost:** the portrait shows the crisp halftone image; Fig. 1 draws a static SVG scatter with the same labels, search, hover card and panel.
- **Reduced motion:** see section 6.
- **Portrait image missing:** the empty framed box stays; no broken-image icon.
- **Data fails to load:** the work index shows one line saying so.

## 10. One click to a project
Every project opens in one click. The target is `projectUrl(item)` (`src/data/links.ts`): the live demo, else the repo. Always a new tab with `rel="noopener"`.
- **Work table.** The row is an `<a href={projectUrl} target="_blank">`. On a fine pointer, hovering shows a 280px preview card (1.5px ink frame) to the lower right of the cursor, clamped to the viewport: the project's infrared halftone first, then the real screenshot ("noise → signal"), with a mono caption `fig. 1a — argoes.app ↗`. Keyboard focus anchors the same card beside the row. Touch: no preview. Images come from `scripts/previews.py` (`public/previews/<id>.jpg` and `<id>-ht.webp`).
- **Fig. 1 dots.** Clicking a project dot opens the project (`window.open`, inside the gesture). Skills and tools open the detail panel. The hover card for a project adds `click → argoes.app ↗` and a square `i` button for the panel; the card takes pointer events and stays up while the pointer is over it. Touch: the first tap shows the card with `Open ↗` and `Details`, a second tap on the same dot opens the project.
- **Keyboard list.** Each project has a link `Open <title> ↗` and a `Details` button; skills and tools keep one button.
- **Panel.** A prominent `Open live ↗` / `View repo ↗` chip under the title.
- **Search to launch.** A leading `open ` is ignored (`open argoes`). When the best match is a project with a link, Enter opens it; otherwise Enter turns the figure to the match. A hint under the input says which (`↵ open argoes.app` / `↵ show in figure`); the status line announces it.
- **Shortcut.** `/` or Ctrl/Cmd+K anywhere (not while typing in another field) scrolls to Fig. 1, mounts it if needed and focuses the search. It is handled once, in `src/main.ts`.
- **Infotree.** Cluster "D. Work" lists the same projects, newest first, linking to `projectUrl`.
