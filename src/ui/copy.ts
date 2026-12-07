/**
 * "Copy" beside the footer email, with a small toast. Only added when an email is configured
 * (the Upwork build has none).
 */

export interface ClipboardLike {
  writeText(text: string): Promise<void>
}

/** Copies `text`; resolves false instead of throwing when the clipboard is unavailable or refused. */
export async function copyText(text: string, clipboard: ClipboardLike | undefined): Promise<boolean> {
  if (!clipboard) return false
  try {
    await clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export const TOAST_MS = 2200

let toastEl: HTMLElement | null = null
let toastTimer: ReturnType<typeof setTimeout> | undefined

/** A short message at the bottom of the screen, announced politely to screen readers. */
export function toast(message: string): void {
  if (!toastEl) {
    toastEl = document.createElement('div')
    toastEl.className = 'toast'
    toastEl.setAttribute('role', 'status')
    document.body.append(toastEl)
  }
  toastEl.textContent = message
  toastEl.classList.add('is-shown')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toastEl?.classList.remove('is-shown'), TOAST_MS)
}

/** Adds the copy button after the email link in the footer list. */
export function mountCopyEmail(
  list: HTMLElement,
  email: string | undefined,
  onResult?: (ok: boolean, button: HTMLElement) => void,
): void {
  const link = list.querySelector<HTMLAnchorElement>('a[data-contact="email"]')
  if (!email || !link || list.querySelector('[data-copy-email]')) return
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'contact__copy'
  btn.dataset.copyEmail = ''
  btn.textContent = 'Copy'
  btn.setAttribute('aria-label', 'Copy email address')
  btn.addEventListener('click', async () => {
    const ok = await copyText(email, navigator.clipboard)
    toast(ok ? 'Email copied ✓' : `Couldn't copy. It's ${email}`)
    onResult?.(ok, btn)
  })
  link.after(btn)
}
