/**
 * Review nudge: a small card in the corner, 10 s into a visit, asking people who have worked with
 * Varun to leave a review. Never a modal, never steals focus, shown at most once per browser every
 * 30 days, and never to someone who has already sent a review or is looking at the reviews already.
 */

export const NUDGE_KEY = 'peer-review-nudge'
export const NUDGE_DELAY_MS = 10_000
export const NUDGE_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000

export interface NudgeState {
  /** The Upwork build has no review form. */
  upwork: boolean
  /** Supabase is configured (otherwise there is no form to send people to). */
  configured: boolean
  /** This browser already sent a review. */
  sent: boolean
  /** When the card was last shown or dismissed (ms since epoch), if ever. */
  lastShown: number | null
  now: number
  /** The reviews section is on screen, or its form is already open. */
  reviewsInView: boolean
}

export function shouldNudge(s: NudgeState): boolean {
  if (s.upwork || !s.configured || s.sent || s.reviewsInView) return false
  return s.lastShown === null || !Number.isFinite(s.lastShown) || s.now - s.lastShown >= NUDGE_SNOOZE_MS
}

/**
 * Whether an Escape key press should dismiss the card: not when another part of the page already
 * handled it (fly-through, panel, search, attention threads), and only with focus in the card or nowhere.
 */
export function escapeDismisses(key: string, defaultPrevented: boolean, focusInCard: boolean, focusOnBody: boolean): boolean {
  return key === 'Escape' && !defaultPrevented && (focusInCard || focusOnBody)
}

/** The stored timestamp, or null when missing or junk. */
export function readLastShown(raw: string | null): number | null {
  if (raw === null) return null
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

function safeGet(storage: StorageLike | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null
  } catch {
    return null
  }
}

function safeSet(storage: StorageLike | null, key: string, value: string): void {
  try {
    storage?.setItem(key, value)
  } catch {
    // private mode: the card may show again next visit, which is fine
  }
}

export interface NudgeOptions {
  upwork: boolean
  configured: boolean
  sentKey: string
  /** Scrolls to the reviews and opens the form. */
  onWrite: () => void
  storage?: StorageLike | null
  delayMs?: number
}

/** Mounts the timer; returns a cleanup that cancels it and removes the card. */
export function mountNudge(opts: NudgeOptions): () => void {
  let storage: StorageLike | null = null
  try {
    storage = opts.storage !== undefined ? opts.storage : localStorage
  } catch {
    storage = null
  }
  const reviews = document.getElementById('reviews')
  let reviewsInView = false
  let io: IntersectionObserver | null = null
  if (reviews && typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((entries) => {
      for (const e of entries) reviewsInView = e.isIntersecting
      if (reviewsInView) close(false) // they found the reviews on their own
    })
    io.observe(reviews)
  }

  let card: HTMLElement | null = null
  let timer = 0
  // Once shown (or ruled out) in this page view it never comes back, even if storage is unavailable.
  let done = false

  const state = (): NudgeState => ({
    upwork: opts.upwork,
    configured: opts.configured,
    sent: !!safeGet(storage, opts.sentKey),
    lastShown: readLastShown(safeGet(storage, NUDGE_KEY)),
    now: Date.now(),
    reviewsInView: reviewsInView || !!document.querySelector('#review-form:not([hidden])'),
  })

  const onKey = (e: KeyboardEvent): void => {
    if (!card) return
    const active = document.activeElement
    if (escapeDismisses(e.key, e.defaultPrevented, !!active && card.contains(active), !active || active === document.body)) close(true)
  }

  function close(remember: boolean): void {
    if (!card) return
    if (remember) safeSet(storage, NUDGE_KEY, String(Date.now()))
    const c = card
    card = null
    document.removeEventListener('keydown', onKey)
    c.classList.remove('is-in')
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) c.remove()
    else setTimeout(() => c.remove(), 250)
  }

  function show(): void {
    timer = 0
    if (done || card) return
    done = true
    document.removeEventListener('visibilitychange', onVisibility)
    if (!shouldNudge(state())) return
    // Counts as shown even if they ignore it: one ask per visit window, not one per page load.
    safeSet(storage, NUDGE_KEY, String(Date.now()))
    const c = document.createElement('aside')
    c.className = 'nudge'
    c.setAttribute('aria-label', 'Review request')
    const label = document.createElement('p')
    label.className = 'nudge__label'
    label.textContent = 'Peer review'
    const title = document.createElement('p')
    title.className = 'nudge__title'
    title.textContent = 'Worked with Varun?'
    const body = document.createElement('p')
    body.className = 'nudge__body'
    body.textContent = 'Write a short review of how it went. It takes a minute and helps the next client decide.'
    const actions = document.createElement('div')
    actions.className = 'nudge__actions'
    const write = document.createElement('button')
    write.type = 'button'
    write.className = 'nudge__write'
    write.setAttribute('data-track', 'write-review')
    write.textContent = 'Write a review'
    const later = document.createElement('button')
    later.type = 'button'
    later.className = 'nudge__later'
    later.textContent = 'Not now'
    const x = document.createElement('button')
    x.type = 'button'
    x.className = 'nudge__close'
    x.setAttribute('aria-label', 'Close')
    x.textContent = '×'
    actions.append(write, later)
    c.append(x, label, title, body, actions)
    write.addEventListener('click', () => {
      close(true)
      opts.onWrite()
    })
    later.addEventListener('click', () => close(true))
    x.addEventListener('click', () => close(true))
    document.addEventListener('keydown', onKey)
    document.body.append(c)
    card = c
    requestAnimationFrame(() => c.classList.add('is-in'))
  }

  // Start counting only while the tab is visible, so a background tab doesn't pop it unseen.
  const arm = (): void => {
    if (done || timer || document.hidden) return
    timer = window.setTimeout(show, opts.delayMs ?? NUDGE_DELAY_MS)
  }
  function onVisibility(): void {
    if (document.hidden && timer) {
      clearTimeout(timer)
      timer = 0
    } else arm()
  }
  if (shouldNudge(state())) {
    document.addEventListener('visibilitychange', onVisibility)
    arm()
  }

  return () => {
    clearTimeout(timer)
    io?.disconnect()
    document.removeEventListener('visibilitychange', onVisibility)
    close(false)
  }
}
