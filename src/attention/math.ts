/** Pure helpers for the attention threads (no DOM): arc geometry, edge clamping, score mapping, data validation. */

export interface Pt {
  x: number
  y: number
}
export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)

// ---- Score -> look ----------------------------------------------------------------------------

/** MiniLM cosines between a short phrase and a project sit around 0.1-0.6; map that span to 0..1. */
export const SCORE_LO = 0.1
export const SCORE_HI = 0.6

export function scoreT(score: number): number {
  return clamp((score - SCORE_LO) / (SCORE_HI - SCORE_LO), 0, 1)
}

/** Stroke width (px) and opacity for a score: stronger attention reads heavier and darker. */
export function scoreStyle(score: number): { width: number; opacity: number } {
  const t = scoreT(score)
  return { width: 0.8 + t * 1.6, opacity: 0.3 + t * 0.6 }
}

/** Matches below this cosine are noise ("with guardrails" -> threejs at 0.13) and are not drawn. */
export const MIN_SCORE = 0.2

export const strongMatches = (top: readonly AttentionEntry[]): AttentionEntry[] => top.filter((t) => t.score >= MIN_SCORE)

export const formatScore = (score: number): string => score.toFixed(2)

// ---- Geometry ---------------------------------------------------------------------------------

/** Quadratic arc from a to b that bows to one side (to the left of travel) by `bow` of its length. */
export function arcPath(a: Pt, b: Pt, bow = 0.22): string {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2
  // Normal to the left of a->b (screen coordinates, y down).
  const nx = len ? dy / len : 0
  const ny = len ? -dx / len : 0
  const cx = mx + nx * len * bow
  const cy = my + ny * len * bow
  const r = (n: number) => Math.round(n * 10) / 10
  return `M${r(a.x)},${r(a.y)} Q${r(cx)},${r(cy)} ${r(b.x)},${r(b.y)}`
}

export interface Clamped {
  x: number
  y: number
  /** False when the target is inside the viewport (the point is returned unchanged). */
  offscreen: boolean
  /** Direction pointing out of the viewport, in radians (0 = right, PI/2 = down). */
  angle: number
}

/** Pins a point to the viewport (inset by `margin`); says where the arrow should point. */
export function clampToEdge(p: Pt, vw: number, vh: number, margin = 26): Clamped {
  const x = clamp(p.x, margin, Math.max(margin, vw - margin))
  const y = clamp(p.y, margin, Math.max(margin, vh - margin))
  const inside = p.x >= 0 && p.x <= vw && p.y >= 0 && p.y <= vh
  if (inside) return { x: p.x, y: p.y, offscreen: false, angle: 0 }
  return { x, y, offscreen: true, angle: Math.atan2(p.y - y, p.x - x) }
}

/** Where on the phrase an arc starts: the top of its first line for targets above, else the foot of its last line. */
export function startPoint(lines: readonly Box[], target: Pt): Pt {
  if (lines.length === 0) return { x: 0, y: 0 }
  const first = lines[0]
  const last = lines[lines.length - 1]
  const mid = (first.top + last.bottom) / 2
  return target.y < mid
    ? { x: (first.left + first.right) / 2, y: first.top }
    : { x: (last.left + last.right) / 2, y: last.bottom }
}

/** A target box's end of the arc: the left edge of a row (mid height), so arcs reach into the margin. */
export function rowEnd(r: Box): Pt {
  return { x: r.left, y: (r.top + r.bottom) / 2 }
}

// ---- Data -------------------------------------------------------------------------------------

export interface AttentionEntry {
  id: string
  score: number
}
export interface AttentionPhrase {
  id: string
  text: string
  top: AttentionEntry[]
}
export interface AttentionData {
  meta: { model: string; source: string }
  phrases: AttentionPhrase[]
}

/** Validates attention.json; returns null when anything is off (the feature then stays dormant). */
export function validateAttention(raw: unknown, knownIds?: ReadonlySet<string>): AttentionData | null {
  if (typeof raw !== 'object' || raw === null) return null
  const o = raw as Record<string, unknown>
  const meta = o.meta as Record<string, unknown> | undefined
  if (!meta || typeof meta.model !== 'string' || typeof meta.source !== 'string') return null
  if (!Array.isArray(o.phrases) || o.phrases.length === 0) return null
  const seen = new Set<string>()
  const phrases: AttentionPhrase[] = []
  for (const p of o.phrases as unknown[]) {
    if (typeof p !== 'object' || p === null) return null
    const q = p as Record<string, unknown>
    if (typeof q.id !== 'string' || !q.id || typeof q.text !== 'string' || !q.text || seen.has(q.id)) return null
    seen.add(q.id)
    if (!Array.isArray(q.top) || q.top.length === 0 || q.top.length > 3) return null
    const top: AttentionEntry[] = []
    let prev = Infinity
    for (const e of q.top as unknown[]) {
      const r = e as Record<string, unknown> | null
      if (!r || typeof r.id !== 'string' || typeof r.score !== 'number' || !Number.isFinite(r.score)) return null
      if (r.score < -1 || r.score > 1 || r.score > prev) return null
      if (knownIds && !knownIds.has(r.id)) return null
      prev = r.score
      top.push({ id: r.id, score: r.score })
    }
    phrases.push({ id: q.id, text: q.text, top })
  }
  return { meta: { model: meta.model, source: meta.source }, phrases }
}

/** "related: spok1, AI guardrails, ARGOES" for aria-description. */
export function describeRelated(names: readonly string[]): string {
  return names.length ? `related: ${names.join(', ')}` : ''
}

// ---- Label stacking ---------------------------------------------------------------------------

export interface LabelSlot {
  x: number
  y: number
  /** Which way to push colliding labels: 1 = down the screen, -1 = up (use inward from the edge). */
  dir: 1 | -1
}

/**
 * Arrows for off-screen rows clamp to the same edge on narrow screens, so their labels collide.
 * Returns a y per slot (same order) with colliding labels stacked `gap` apart in the slot's direction.
 */
export function separateLabels(slots: readonly LabelSlot[], gap = 14, width = 130): number[] {
  const ys = slots.map((s) => s.y)
  for (const dir of [1, -1] as const) {
    const idx = slots.map((_, i) => i).filter((i) => slots[i].dir === dir).sort((a, b) => (slots[a].y - slots[b].y) * dir)
    const placed: number[] = []
    for (const i of idx) {
      let moved = true
      while (moved) {
        moved = false
        for (const j of placed) {
          if (Math.abs(slots[i].x - slots[j].x) < width && Math.abs(ys[i] - ys[j]) < gap) {
            ys[i] = ys[j] + gap * dir
            moved = true
          }
        }
      }
      placed.push(i)
    }
  }
  return ys
}

// ---- Interaction state ------------------------------------------------------------------------

export interface AttnState {
  /** Id of the active phrase, or null. */
  active: string | null
  /** A touch pointerdown is in flight: its focus must not activate and its click toggles. */
  touchTap: boolean
}
export const initialAttnState: AttnState = { active: null, touchTap: false }

export type AttnEvent =
  | { type: 'enter'; id: string; touch: boolean }
  | { type: 'leave'; id: string; touch: boolean; focused: boolean }
  | { type: 'down'; id: string; touch: boolean }
  | { type: 'cancel' }
  | { type: 'click'; id: string }
  | { type: 'focus'; id: string }
  | { type: 'blur'; id: string }
  | { type: 'key' }
  | { type: 'escape' }
  | { type: 'outsideDown'; touch: boolean }

/** Pure hover/focus/tap/Escape transitions; index.ts applies the resulting `active` to the DOM. */
export function attnReduce(s: AttnState, e: AttnEvent): AttnState {
  switch (e.type) {
    case 'enter':
      return e.touch ? s : { ...s, active: e.id }
    case 'leave':
      return e.touch || e.focused ? s : { ...s, active: null }
    case 'down':
      return { ...s, touchTap: e.touch }
    case 'cancel': // a touch that became a scroll never sends click
      return s.touchTap ? { ...s, touchTap: false } : s
    case 'click':
      if (!s.touchTap) return s
      return { active: s.active === e.id ? null : e.id, touchTap: false }
    case 'focus':
      // Touch focus is left to click (which resets the flag); anything else activates.
      return s.touchTap ? s : { ...s, active: e.id }
    case 'blur':
      return s.touchTap ? s : { ...s, active: null }
    case 'key': // keyboard use means any stale touch flag is dead
      return s.touchTap ? { ...s, touchTap: false } : s
    case 'escape':
      return { active: null, touchTap: false }
    case 'outsideDown':
      return e.touch && s.active ? { ...s, active: null } : s
  }
}
