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
