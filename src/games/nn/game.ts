/**
 * Nearest Neighbour inside Fig. 1 (lazy-loaded on "> play"). The figure owns the dots, the
 * labels and the dashed line; this module owns the round card, the reveal and the end tally
 * (all in the frame-b style), and drives the figure through `NNHost`.
 */
import './game.css'
import type { GameLook } from '../../figure/styles'
import { endLine, isHit, NNGame, type NNItem, type RoundResult } from './logic'

export interface NNHost {
  items: readonly NNItem[]
  /** Empty element over the plot the game builds its card and reveal in. */
  layer: HTMLElement
  /** Text for the figure's aria-live status line. */
  announce(text: string): void
  /** What the figure shows: dims, the hidden source, the pick and the infrared neighbour. */
  setLook(look: GameLook): void
  /** Leave the game; the figure restores itself and calls dispose(). */
  exit(): void
  seed: number
}

export interface NNController {
  /** A click or a keyboard-list press on an item. `keyboard` moves focus to the next control. */
  guess(id: string, keyboard: boolean): void
  /** The current round's source id (hidden and not guessable), or null. */
  readonly hiddenId: string | null
  /** Focus the round card (for keyboard starts). */
  focus(): void
  dispose(): void
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag)
  n.className = className
  if (text !== undefined) n.textContent = text
  return n
}

function button(className: string, text: string): HTMLButtonElement {
  const b = el('button', className, text)
  b.type = 'button'
  return b
}

const fmt = (x: number) => x.toFixed(2)

export function startNearestNeighbour(host: NNHost): NNController {
  const titleOf = new Map(host.items.map((it) => [it.id, it.title]))
  const title = (id: string) => titleOf.get(id) ?? id
  let game = new NNGame(host.items, host.seed)
  let seed = host.seed

  // ---------- DOM ----------
  const card = el('section', 'nn-card')
  card.tabIndex = -1
  card.setAttribute('aria-label', 'Nearest Neighbour')
  const head = el('p', 'nn-card__head')
  const roundText = el('span', 'nn-card__round')
  const meanText = el('span', 'nn-card__mean')
  head.append(roundText, meanText)
  const quote = el('p', 'nn-card__prompt')
  const ask = el('p', 'nn-card__ask', 'click the dot closest to this, in meaning')
  const quit = button('nn-card__exit', 'esc · exit')
  quit.setAttribute('aria-label', 'Exit Nearest Neighbour')
  const foot = el('div', 'nn-card__foot')
  foot.append(ask, quit)
  card.append(head, quote, foot)

  const result = el('div', 'nn-result')
  result.hidden = true

  host.layer.replaceChildren(card, result)
  host.layer.hidden = false

  // ---------- render ----------
  function look(): GameLook {
    const r = game.round
    const last = game.results[game.results.length - 1] ?? null
    if (game.phase === 'prompt') return { phase: 'prompt', hidden: r?.sourceId ?? null, pick: null, best: null }
    const src = game.phase === 'end' ? game.rounds[game.rounds.length - 1] : r
    return { phase: game.phase, hidden: src?.sourceId ?? null, pick: last?.guessId ?? null, best: last?.best.id ?? null }
  }

  function renderCard(): void {
    const r = game.round
    card.hidden = game.phase === 'end' || !r
    if (!r) return
    roundText.textContent = `Round ${game.index + 1} / ${game.rounds.length}`
    const mean = game.meanCos
    meanText.textContent = mean === null ? 'mean cos —' : `mean cos ${fmt(mean)}`
    quote.textContent = `“${r.prompt}”`
    ask.hidden = game.phase !== 'prompt'
  }

  function renderReveal(res: RoundResult): void {
    const big = el('p', 'nn-result__cos')
    const num = el('i', '', fmt(res.score))
    big.append('cos ', num)
    const line = el('p', 'nn-result__line', `${res.verdict} · best was ${fmt(res.best.score)}`)
    const score = el('div', 'nn-result__score')
    score.append(big, line)
    const next = button('nn-chip nn-chip--hot', game.isLast ? 'final score →' : 'next round →')
    next.dataset.action = 'next'
    result.className = 'nn-result'
    result.replaceChildren(score, next)
    result.hidden = false
  }

  function renderEnd(): void {
    const total = game.total
    const label = el('p', 'nn-end__label', `Nearest Neighbour · ${game.rounds.length} rounds · your cos ÷ best, summed`)
    const big = el('p', 'nn-end__total')
    big.append(fmt(total), el('span', 'nn-end__of', ` / ${game.rounds.length}`))
    const line = el('p', 'nn-end__line', endLine(total))
    const chips = el('ol', 'nn-end__chips')
    chips.setAttribute('aria-label', 'Round scores')
    for (const r of game.results) {
      const li = el('li', `nn-end__chip${isHit(r.verdict) ? ' is-hit' : ''}`, fmt(r.score))
      li.title = `${r.verdict} · best was ${fmt(r.best.score)}`
      chips.append(li)
    }
    const endFoot = el('div', 'nn-end__foot')
    const note = el('p', 'nn-end__note', 'scores are real cosine similarity · MiniLM-384')
    const again = button('nn-chip', '↻ again')
    again.dataset.action = 'again'
    const exit = button('nn-chip nn-chip--hot', 'exit')
    exit.dataset.action = 'exit'
    const actions = el('span', 'nn-end__actions')
    actions.append(again, exit)
    endFoot.append(note, actions)
    result.className = 'nn-result nn-result--end'
    result.replaceChildren(label, big, line, chips, endFoot)
    result.hidden = false
  }

  function showPrompt(): void {
    result.hidden = true
    result.replaceChildren()
    renderCard()
    host.setLook(look())
    const r = game.round
    if (r) host.announce(`Round ${game.index + 1} of ${game.rounds.length}. Which item is closest in meaning to: ${r.prompt} Click a dot, or pick from the item list.`)
  }

  function guess(id: string, keyboard: boolean): void {
    const r = game.round
    if (!r || game.phase !== 'prompt') return
    if (id === r.sourceId) {
      host.announce('That one is where the sentence comes from. Pick another.')
      return
    }
    const res = game.guess(id)
    if (!res) return
    renderCard()
    renderReveal(res)
    host.setLook(look())
    const same = res.guessId === res.best.id
    host.announce(
      `Cosine ${fmt(res.score)}, ${res.verdict}. ${same ? `${title(res.best.id)} was the nearest neighbour.` : `Best was ${fmt(res.best.score)}: ${title(res.best.id)}.`} ${game.isLast ? 'Press final score to see your total.' : 'Press next round to go on.'}`,
    )
    if (keyboard) result.querySelector<HTMLButtonElement>('[data-action="next"]')?.focus({ preventScroll: true })
  }

  function next(): void {
    const keyboardFocus = result.contains(document.activeElement)
    game.next()
    if (game.phase === 'end') {
      renderCard()
      renderEnd()
      host.setLook(look())
      const total = game.total
      host.announce(`Final score ${fmt(total)} out of ${game.rounds.length}: ${endLine(total)} Press again to play another five rounds, or exit.`)
      if (keyboardFocus) result.querySelector<HTMLButtonElement>('[data-action="again"]')?.focus({ preventScroll: true })
    } else {
      showPrompt()
      if (keyboardFocus) card.focus({ preventScroll: true })
    }
  }

  function again(): void {
    const keyboardFocus = result.contains(document.activeElement)
    seed = (seed + 0x9e3779b9) >>> 0
    game = new NNGame(host.items, seed)
    showPrompt()
    if (keyboardFocus) card.focus({ preventScroll: true })
  }

  function onClick(e: MouseEvent): void {
    const t = e.target as Element
    if (t.closest('.nn-card__exit')) return host.exit()
    const action = t.closest<HTMLElement>('[data-action]')?.dataset.action
    if (action === 'next') next()
    else if (action === 'again') again()
    else if (action === 'exit') host.exit()
  }
  // The figure's pointer handlers must not see presses on the game's own controls.
  const stop = (e: Event) => e.stopPropagation()
  host.layer.addEventListener('click', onClick)
  host.layer.addEventListener('pointerdown', stop)
  host.layer.addEventListener('pointerup', stop)

  showPrompt()

  return {
    guess,
    get hiddenId() {
      return game.phase === 'prompt' ? (game.round?.sourceId ?? null) : null
    },
    focus(): void {
      card.focus({ preventScroll: true })
    },
    dispose(): void {
      host.layer.removeEventListener('click', onClick)
      host.layer.removeEventListener('pointerdown', stop)
      host.layer.removeEventListener('pointerup', stop)
      host.layer.replaceChildren()
      host.layer.hidden = true
    },
  }
}

