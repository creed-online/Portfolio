import type { MapItem } from './poster'

/** "Print this issue" (PNG) and "PDF" buttons in the footer. The poster code loads on first click. */
export function mountPrint(footerInner: HTMLElement, loadItems: () => Promise<readonly MapItem[]>, toast: (m: string) => void): void {
  if (footerInner.querySelector('[data-print-issue]')) return
  const wrap = document.createElement('div')
  wrap.className = 'contact__print'
  const make = (label: string, format: 'png' | 'pdf', attr: string, aria: string) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'contact__copy'
    b.setAttribute(attr, '')
    b.setAttribute('data-track', format === 'pdf' ? 'pdf' : 'print')
    b.textContent = label
    b.setAttribute('aria-label', aria)
    let busy = false
    b.addEventListener('click', async () => {
      if (busy) return // aria-disabled, not disabled: keyboard focus stays on the button
      busy = true
      b.setAttribute('aria-disabled', 'true')
      try {
        const [{ downloadPoster }, items] = await Promise.all([import('./export'), loadItems()])
        await downloadPoster(items, format)
        toast('Issue printed ✓')
      } catch (err) {
        console.error(err)
        toast("Couldn't print the issue")
      } finally {
        busy = false
        b.removeAttribute('aria-disabled')
      }
    })
    return b
  }
  wrap.append(
    make('Print this issue', 'png', 'data-print-issue', 'Print this issue: download a poster of your visit as a PNG'),
    make('PDF', 'pdf', 'data-print-pdf', 'Download the poster as a PDF'),
  )
  footerInner.append(wrap)
}
