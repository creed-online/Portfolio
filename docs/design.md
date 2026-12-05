# Design brief: Denoise portfolio

Concept: a diffusion model's denoising run, shown as a lab instrument. Noise → name → latent space → explorable map.

## 1. Principles
1. **The particles are the design.** HTML is thin, flat and mostly transparent. No card walls.
2. **Everything on screen is a readout:** monospace, lowercase, numeric, honest. HUD values reflect real state (`t` follows scroll progress).
3. **One accent colour**, used only for "live" things: the `t` counter, the caret, focus rings, the active selection.
4. **Colour carries meaning:** grey = noise, warm white = signal, hue = cluster. Never decorative.
5. **Restraint.** Lots of black. One idea per scene. Text appears only when its scene is in view.
6. **Copy is plain and specific** ("Built an agent that triages 400 support tickets a day"), never "passionate", "cutting-edge" or "seamless".
7. **Motion is physical** (easing, inertia) and always driven by scroll or pointer. Nothing loops just for decoration.

## 2. Palette
```css
:root {
  --bg:        #050607;  /* canvas clear colour */
  --surface:   #0C0E11;  /* panels, solid at 92% opacity, no blur */
  --line:      rgba(231,236,239,.14); /* 1px borders */
  --line-hi:   rgba(231,236,239,.32);
  --text:      #E7ECEF;  /* primary */
  --text-2:    #9AA4AD;  /* secondary */
  --text-3:    #66707A;  /* muted HUD labels, mono labels only (verify contrast) */
  --accent:    #FF5A36;  /* vermillion: t counter, caret, focus, selected */

  --p-noise:   #6B7580;  /* noise state, additive, alpha .5 */
  --p-name:    #F4EFE4;  /* name state, warm white, alpha .9 */
  --p-star:    #8FA3BA;  /* stars, alpha .25-.5 */

  --c-llm:     #56B4E9;  /* LLM & Agents (sky) */
  --c-full:    #F0E442;  /* Full Stack (yellow) */
  --c-data:    #3DDC97;  /* Data & ML (green) */
  --c-infra:   #CC79A7;  /* Infra (mauve) */
}
```
- **Cluster colours** come from the Okabe-Ito colour-blind-safe palette, lightened for near-black. Every cluster also gets a **shape cue** in the legend and hover label (circle, square, diamond, triangle), so the meaning never depends on hue alone.
- **The accent is never used for a cluster**, so "selected" can't be confused with "cluster".
- **Additive blending:** point alpha 0.35–0.8. Tone-map in the shader (`1 - exp(-c)`) so dense overlap doesn't blow out to pure white.
- **No gradients in the UI.** The only glow comes from the particles, plus one faint edge vignette (`rgba(0,0,0,.4)`).

## 3. Typography
- **Display / sans:** Space Grotesk 400/500/700. Used for headings, body and the subtitle.
- **Mono:** JetBrains Mono 400/500. Used for the HUD, labels, the terminal and search.
- Self-host both fonts with `font-display: swap`, and preload only the weights in use. HUD numbers use `font-variant-numeric: tabular-nums` so the counter doesn't jitter.
- **Canvas name sampling:**
  - Text: "VARUN KUMAR" / "SAXENA" in Space Grotesk 700, uppercase, line-height 1.05.
  - Call `await document.fonts.load('700 200px "Space Grotesk"')` before sampling.
  - Sample pixels with alpha > 128.

| Role | Font | Size | Notes |
|---|---|---|---|
| Name (canvas) | Space Grotesk 700 | ≤ 80% of viewport width (88% on mobile) | particles, not DOM |
| Subtitle | Space Grotesk 400 | `clamp(1rem, .6rem + 1.4vw, 1.75rem)` | tracking .28em, uppercase |
| Section h2 | Space Grotesk 500 | `clamp(1.75rem, 1rem + 3vw, 3.5rem)` | lh 1.05, tracking -.02em |
| Body | Space Grotesk 400 | `clamp(1rem, .95rem + .25vw, 1.125rem)` | lh 1.6, max 62ch, `--text-2` |
| HUD / labels | JetBrains Mono 400 | `clamp(.6875rem, .65rem + .15vw, .8125rem)` | tracking .08em, lowercase, `--text-3` |
| Terminal | JetBrains Mono 400 | `clamp(.875rem, .8rem + .3vw, 1rem)` | lh 1.7 |

## 4. HUD & UI components
General: radius 0 on the HUD and buttons, 2px on panels. 1px borders. No box-shadows and no `backdrop-filter`.

### HUD
- Fixed in the corners, inset 28px on desktop and `max(16px, env(safe-area-inset-*))` on mobile.
- **Top-left:** `t = 1000 · seed 42`. Labels in `--text-3`. The number is `--accent` while t > 0 and `--text-2` at 0.
- **Top-right:** scene index `01 / 05`. In scene D only, `dims: 384 → 3 · method: UMAP` fades in.
- **Bottom-left:** the `new seed` button.
- **Bottom-right:** the hint `scroll to denoise ↓`. Its arrow nudges 4px on a 1.6s loop and it hides once t < 900.
- Labels at opacity .7, values at 1. `pointer-events: none` except on buttons.

### Buttons
- Mono 12px, uppercase, tracking .12em, padding 10px 14px, 1px `--line` border, transparent background.
- **Hover:** border becomes `--line-hi`, and a 2px `--accent` underline slides in (150ms).
- **Focus-visible:** `outline: 1px solid var(--accent); outline-offset: 3px`.
- **Active:** `translateY(1px)`.
- Touch targets at least 44px.

### Hover label (scene D)
- Follows the pointer with an 8px offset and lerp .2.
- Mono 12px on `--surface`, 1px border in the cluster colour at 60%, padding 4px 8px.
- Content: cluster glyph, then name, then cluster name in `--text-3`.
- The hovered point scales 2× and brightens; nearby points dim to 40%.

### Project panel
- Docked right at 420px wide. On mobile it becomes a bottom sheet, max-height 85dvh.
- `--surface` background, 1px `--line` left border, padding 28px.
- Content: cluster tag (mono, in the cluster colour), title (Space Grotesk 500, 1.75rem), a one-sentence outcome, the stack as a mono list with `/` separators (no pills), then links.
- Opens with a 450ms slide + fade and closes with Esc or the close button.
- `role="dialog"`. Focus moves into the panel and returns to the point on close.
- The camera offsets by the panel width so the selected point stays visible.

### Search bar
- Top centre in scene D. Mono 13px with a `>` prefix in `--accent`.
- Underline only (1px `--line`), width `min(420px, 80vw)`.
- Placeholder: `search N vectors…`.
- **Behaviour:**
  - Typing dims non-matches to 8% and brightens matches.
  - Enter flies the camera to the best match.
  - `/` focuses the input.
  - A visually hidden results list with `aria-live="polite"`.

### Terminal contact
- `--surface` background, 1px `--line` border, radius 2px.
- Header strip: three 6px square dots in `--text-3` (not red/yellow/green) and the title `contact`.
- Commands: `> contact --email`, `--github`, `--linkedin`, `--cv`. Each output is a real link.
- Caret: a 0.6em block in `--accent`, blinking with `1s steps(2)`.
- The typing animation runs once, the first time the terminal enters view (~40ms per character). The final state is real, selectable text.

## 5. Layout
- **Scroll lengths:** A/B about 300vh, C about 150vh, D about 200vh, E 100vh or more. No scroll-snap.
- **Desktop:** 12-column grid, max width 1280px, side margins `clamp(20px, 4vw, 64px)`. About text in columns 1–6, terminal in 7–12.
- **Name layout:** 2 lines. Consider 3 lines (VARUN / KUMAR / SAXENA) below 480px wide.
- **Safe areas:** use `env(safe-area-inset-*)` for the HUD and panel, and `dvh` instead of `vh`.
- **Mobile (< 768px):**
  - The HUD collapses to two rows and the `dims` readout is hidden.
  - The panel becomes a bottom sheet and search goes full width.
  - Tap replaces hover: the first tap shows the label, the second opens the panel.
  - Use `touch-action: pan-y` outside scene D so the page still scrolls.
- **Layers:** canvas `position: fixed; inset: 0; z-index: 0`, content at `z-index: 1`.

## 6. Motion
- **GSAP easings:**
  - Scroll-linked animation: `none` with `scrub: 0.6`.
  - UI open: `power2.out`. UI close: `power2.in`.
  - Scene cross-fades: `power3.inOut`. Camera fly-to: `expo.out`.
- **Durations:** hover 150ms · label 120ms · panel 450ms in / 300ms out · text reveals 600–800ms with a 40ms stagger · camera fly-to 1.4s · subtitle 900ms with a 6px upward drift.
- **Denoise:**
  - Uses per-particle delay, so the name resolves unevenly.
  - Curl-noise jitter falls to nearly 0 at t = 0.
  - At t = 0, a 1.5s settle with a +15% brightness pulse, then stillness (subtle shimmer only).
- **New seed:** reseeds the noise deterministically, updates the HUD, and re-runs from the current scroll position.
- **Scene C:**
  - The name scatters with an outward impulse.
  - About 300 particles tween to their embedding positions.
  - The rest fade to star alpha.
- **Scene D:**
  - Auto-rotation at 0.02 rad/s, paused while interacting or while the panel is open.
  - Pointer parallax under 2°.
- **Reduced motion:**
  - No auto-rotation, parallax, caret blink, typing effect or Lenis.
  - Denoise becomes a 300ms cross-fade between states.
  - Camera moves are instant.
- **Performance:** halve the particle count if frame time stays above 20ms for 2s.

## 7. Avoid
- Purple/blue gradient blobs, aurora or mesh gradients
- Glassmorphism, frosted cards, glowing borders, large radii
- Bento grids of identical cards, emoji icons, skill-percentage bars, walls of logos
- Copy like "passionate", "leveraging", "cutting-edge", "seamless", "unlock", "AI-powered"
- Fake terminals ("Initializing neural network…") or loading bars that don't track real state
- Gradient text, neon text-shadow, typewriter loops on every line
- Scroll-jacking that traps the user; native scroll, keyboard and touch must always work
- Colour-only encoding; body contrast below 4.5:1; text under 11px
- More than one accent or two typefaces; bloom strong enough to blur the name
- Any blocking preloader (show the noise immediately)

## 8. References
- https://lusion.co: chapter pacing; quiet UI while the 3D carries the story
- https://bruno-simon.com: honest creative-dev portfolio; plain settings and a quality toggle
- https://transformer-circuits.pub: sober, precise voice with real numbers
- https://activetheory.net: dark scenes, small spaced-out type, ambient particle fields
- https://projector.tensorflow.org: the standard point-cloud UI; search dims non-matches, legend shows dims and method
- https://distill.pub: one diagram, one idea, labelled axes
- https://igloo.inc: heavy black with a single hue

*Researcher's note: the pages could only be fetched as text, so the visual notes come partly from general knowledge. Contrast ratios and colour-blind safety are estimates and still need checking with a tool.*
