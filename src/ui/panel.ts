import type { EmbeddedProject } from '../data/projects'
import type { ClusterStyle } from '../latent/clusters'
import { linkNodes } from './projectList'

const OPEN_MS = 450
const CLOSE_MS = 300

/**
 * Project detail panel (design.md §4): docked right on desktop, bottom sheet on mobile.
 * role="dialog", focus moves to the title on open and back to the opener on close; Esc closes.
 */
export class ProjectPanel {
  readonly root: HTMLElement
  private title: HTMLElement
  private tag: HTMLElement
  private summary: HTMLElement
  private desc: HTMLElement
  private stack: HTMLElement
  private links: HTMLElement
  private closeButton: HTMLButtonElement
  private returnFocus: HTMLElement | null = null
  private closeTimer = 0
  private settleTimer = 0
  private sheetQuery = window.matchMedia('(max-width: 767px)')
  private isOpenValue = false
  private onCloseCb: (() => void) | null = null

  constructor(root: HTMLElement) {
    this.root = root
    const q = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!
    this.title = q('[data-panel-title]')
    this.tag = q('[data-panel-tag]')
    this.summary = q('[data-panel-summary]')
    this.desc = q('[data-panel-desc]')
    this.stack = q('[data-panel-stack]')
    this.links = q('[data-panel-links]')
    this.closeButton = q<HTMLButtonElement>('[data-panel-close]')
    this.closeButton.addEventListener('click', this.handleClose)
    document.addEventListener('keydown', this.handleKey)
  }

  get isOpen(): boolean {
    return this.isOpenValue
  }

  /** Width (desktop) or height (bottom sheet) the panel covers, in CSS px. */
  get coverage(): { x: number; y: number } {
    if (!this.isOpenValue) return { x: 0, y: 0 }
    const rect = this.root.getBoundingClientRect()
    const sheet = this.sheetQuery.matches
    return sheet ? { x: 0, y: rect.height } : { x: rect.width, y: 0 }
  }

  onClose(cb: () => void): void {
    this.onCloseCb = cb
  }

  open(item: EmbeddedProject, style: ClusterStyle | undefined, returnFocus: HTMLElement | null): void {
    window.clearTimeout(this.closeTimer)
    this.returnFocus = returnFocus
    this.tag.textContent = `${style?.glyph ?? '•'} ${style?.name ?? ''} · ${item.kind} · ${item.year}`
    this.tag.style.color = style?.color ?? ''
    this.title.textContent = item.title
    this.summary.textContent = item.summary
    this.desc.textContent = item.description
    this.stack.textContent = item.tags.join(' / ')
    const links = linkNodes(item)
    this.links.replaceChildren(...links)
    if (links.length === 0) this.links.textContent = 'links: none yet'
    this.root.style.setProperty('--cluster', style?.color ?? 'var(--line)')

    this.root.hidden = false
    this.isOpenValue = true
    document.documentElement.classList.add('has-panel')
    // Next frame so the transition runs from the closed state.
    requestAnimationFrame(() => {
      this.root.classList.add('is-open')
      this.title.focus({ preventScroll: true })
    })
    window.clearTimeout(this.settleTimer)
    this.settleTimer = window.setTimeout(() => this.root.classList.add('is-settled'), OPEN_MS)
  }

  close(): void {
    if (!this.isOpenValue) return
    this.isOpenValue = false
    window.clearTimeout(this.settleTimer)
    document.documentElement.classList.remove('has-panel')
    this.root.classList.remove('is-open', 'is-settled')
    this.closeTimer = window.setTimeout(() => {
      this.root.hidden = true
    }, CLOSE_MS)
    const target = this.returnFocus
    this.returnFocus = null
    target?.focus({ preventScroll: true })
    this.onCloseCb?.()
  }

  dispose(): void {
    this.closeButton.removeEventListener('click', this.handleClose)
    document.removeEventListener('keydown', this.handleKey)
    window.clearTimeout(this.closeTimer)
    window.clearTimeout(this.settleTimer)
    document.documentElement.classList.remove('has-panel')
  }

  private handleClose = (): void => this.close()

  private handleKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.isOpenValue) {
      e.preventDefault()
      this.close()
    }
  }
}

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
  private readonly desc: HTMLElement
  private readonly tags: HTMLElement
  private readonly links: HTMLElement
  private readonly nn: HTMLElement
  private readonly closeButton: HTMLButtonElement
  private returnFocus: HTMLElement | null = null
  private hideTimer = 0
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
    this.summary = node('p', 'fig-panel__summary')
    this.desc = node('p', 'fig-panel__desc')
    this.tags = node('p', 'fig-panel__tags')
    this.links = node('p', 'fig-panel__links')
    const nnHead = node('h3', 'fig-panel__label', 'Nearest neighbours')
    this.nn = node('ul', 'fig-panel__nn')
    root.append(this.closeButton, this.meta, this.title, this.summary, this.desc, this.tags, this.links, nnHead, this.nn)
    ;(opts.host ?? document.body).append(root)
    this.root = root

    this.closeButton.addEventListener('click', this.handleClose)
    this.nn.addEventListener('click', this.handleNeighbour)
    root.addEventListener('keydown', this.handleTrap)
    document.addEventListener('keydown', this.handleEsc)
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
    requestAnimationFrame(() => {
      this.root.classList.add('is-open')
      this.title.focus({ preventScroll: true })
    })
  }

  close(): void {
    if (!this.openValue) return
    this.openValue = false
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
    window.clearTimeout(this.hideTimer)
    this.root.remove()
  }

  private handleClose = (): void => this.close()

  private handleNeighbour = (e: Event): void => {
    const b = (e.target as Element | null)?.closest<HTMLButtonElement>('.fig-panel__nn-button')
    const id = b?.dataset.id
    if (id) this.opts.onNeighbour?.(id)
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
