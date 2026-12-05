import { linkKind, projectUrl } from '../data/links'
import type { EmbeddedProject } from '../data/projects'
import { linkNodes } from './projectList'
import { paperHref } from './work'

const CLOSE_MS = 300

export interface PanelNeighbour {
  id: string
  title: string
  /** Cosine similarity of the embeddings. */
  score: number
}

export interface PanelContent {
  item: EmbeddedProject
  /** Mono meta line, e.g. "llm & agents · project · 2026". */
  meta: string
  neighbours: readonly PanelNeighbour[]
}

export interface EditorialPanelOptions {
  /** A nearest-neighbour button was pressed. */
  onNeighbour?: (id: string) => void
  onClose?: () => void
  /** Where the dialog is appended (default document.body). */
  host?: HTMLElement
}

/**
 * Whether a pointerdown at `target` should close the open panel: only when it lands outside
 * the panel and is not on the element that opened it (the opener's own press must not
 * immediately close it again).
 */
export function isOutsidePress(target: Node | null, panel: Node, opener: Node | null): boolean {
  if (!target) return false
  if (panel.contains(target)) return false
  if (opener && opener.contains(target)) return false
  return true
}

/** Text of the panel's top link. */
export function panelLaunchLabel(kind: 'live' | 'repo' | null): string {
  return kind === 'live' ? 'Open live ↗' : kind === 'repo' ? 'View repo ↗' : ''
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag)
  n.className = className
  if (text !== undefined) n.textContent = text
  return n
}

let panelSeq = 0

/**
 * Editorial project panel for Fig. 1: right-docked 420px sheet on paper (bottom sheet on
 * mobile) that builds its own DOM. role="dialog" + aria-modal, focus moves to the title on
 * open, Tab is trapped inside, Esc closes and focus returns to the opener.
 * Styles live in src/figure/figure.css (.fig-panel).
 */
export class EditorialPanel {
  readonly root: HTMLElement
  private readonly opts: EditorialPanelOptions
  private readonly meta: HTMLElement
  private readonly title: HTMLElement
  private readonly summary: HTMLElement
  private readonly launch: HTMLAnchorElement
  private readonly paper: HTMLAnchorElement
  private readonly desc: HTMLElement
  private readonly tags: HTMLElement
  private readonly links: HTMLElement
  private readonly nn: HTMLElement
  private readonly closeButton: HTMLButtonElement
  private returnFocus: HTMLElement | null = null
  private hideTimer = 0
  private focusRaf = 0
  private openValue = false
  private currentId: string | null = null

  constructor(opts: EditorialPanelOptions = {}) {
    this.opts = opts
    const id = `fig-panel-${++panelSeq}`
    const root = node('aside', 'fig-panel')
    root.id = id
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-labelledby', `${id}-title`)
    root.hidden = true

    this.closeButton = node('button', 'fig-panel__close', 'Close ✕')
    this.closeButton.type = 'button'
    this.closeButton.setAttribute('aria-label', 'Close project')
    this.meta = node('p', 'fig-panel__meta')
    this.title = node('h2', 'fig-panel__title')
    this.title.id = `${id}-title`
    this.title.tabIndex = -1
    this.launch = node('a', 'fig-panel__open')
    this.launch.target = '_blank'
    this.launch.rel = 'noopener'
    this.paper = node('a', 'fig-panel__paper', 'Read the paper →')
    this.summary = node('p', 'fig-panel__summary')
    this.desc = node('p', 'fig-panel__desc')
    this.tags = node('p', 'fig-panel__tags')
    this.links = node('p', 'fig-panel__links')
    const nnHead = node('h3', 'fig-panel__label', 'Nearest neighbours')
    this.nn = node('ul', 'fig-panel__nn')
    root.append(this.closeButton, this.meta, this.title, this.launch, this.paper, this.summary, this.desc, this.tags, this.links, nnHead, this.nn)
    ;(opts.host ?? document.body).append(root)
    this.root = root

    this.closeButton.addEventListener('click', this.handleClose)
    this.nn.addEventListener('click', this.handleNeighbour)
    root.addEventListener('keydown', this.handleTrap)
    document.addEventListener('keydown', this.handleEsc)
    document.addEventListener('pointerdown', this.handleOutside, true)
  }

  get isOpen(): boolean {
    return this.openValue
  }

  /** Id of the item shown (or last shown). */
  get itemId(): string | null {
    return this.currentId
  }

  open(content: PanelContent, returnFocus: HTMLElement | null): void {
    const { item } = content
    window.clearTimeout(this.hideTimer)
    if (!this.openValue) this.returnFocus = returnFocus
    this.currentId = item.id
    this.meta.textContent = content.meta
    this.title.textContent = item.title
    this.summary.textContent = item.summary
    // The prominent way out: "Open live ↗" or "View repo ↗" (projects with a link only).
    const url = item.kind === 'project' ? projectUrl(item) : null
    this.launch.hidden = url === null
    if (url) {
      this.launch.href = url
      this.launch.textContent = panelLaunchLabel(linkKind(item))
    } else {
      this.launch.removeAttribute('href')
    }
    // The case study, in this tab (projects with a paper only).
    const paper = item.kind === 'project' ? paperHref(item.id) : null
    this.paper.hidden = paper === null
    if (paper) this.paper.href = paper
    else this.paper.removeAttribute('href')
    this.desc.textContent = item.description
    this.tags.textContent = item.tags.join(' / ')
    const links = linkNodes(item)
    this.links.replaceChildren(...links)
    if (links.length === 0) this.links.textContent = 'links — none yet'
    this.nn.replaceChildren(
      ...content.neighbours.map((n) => {
        const li = node('li', 'fig-panel__nn-item')
        const b = node('button', 'fig-panel__nn-button')
        b.type = 'button'
        b.dataset.id = n.id
        b.append(node('span', 'fig-panel__nn-title', n.title), node('span', 'fig-panel__nn-score', `cos ${n.score.toFixed(2)}`))
        li.append(b)
        return li
      }),
    )
    this.root.scrollTop = 0
    this.root.hidden = false
    this.openValue = true
    cancelAnimationFrame(this.focusRaf)
    this.focusRaf = requestAnimationFrame(() => {
      this.focusRaf = 0
      if (!this.openValue) return
      this.root.classList.add('is-open')
      this.title.focus({ preventScroll: true })
    })
  }

  close(): void {
    if (!this.openValue) return
    this.openValue = false
    cancelAnimationFrame(this.focusRaf)
    this.focusRaf = 0
    this.root.classList.remove('is-open')
    this.hideTimer = window.setTimeout(() => {
      this.root.hidden = true
    }, CLOSE_MS)
    const target = this.returnFocus
    this.returnFocus = null
    target?.focus({ preventScroll: true })
    this.opts.onClose?.()
  }

  dispose(): void {
    this.closeButton.removeEventListener('click', this.handleClose)
    this.nn.removeEventListener('click', this.handleNeighbour)
    this.root.removeEventListener('keydown', this.handleTrap)
    document.removeEventListener('keydown', this.handleEsc)
    document.removeEventListener('pointerdown', this.handleOutside, true)
    cancelAnimationFrame(this.focusRaf)
    window.clearTimeout(this.hideTimer)
    this.root.remove()
  }

  private handleClose = (): void => this.close()

  private handleNeighbour = (e: Event): void => {
    const b = (e.target as Element | null)?.closest<HTMLButtonElement>('.fig-panel__nn-button')
    const id = b?.dataset.id
    if (id) this.opts.onNeighbour?.(id)
  }

  /** aria-modal: a press outside the sheet dismisses it and focus goes back to the opener. */
  private handleOutside = (e: PointerEvent): void => {
    if (!this.openValue) return
    if (isOutsidePress(e.target as Node | null, this.root, this.returnFocus)) this.close()
  }

  private handleEsc = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.openValue) {
      e.preventDefault()
      e.stopPropagation()
      this.close()
    }
  }

  private handleTrap = (e: KeyboardEvent): void => {
    if (e.key !== 'Tab') return
    const items = [...this.root.querySelectorAll<HTMLElement>(FOCUSABLE)]
    if (items.length === 0) return
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement
    if (e.shiftKey && (active === first || active === this.title)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }
}
