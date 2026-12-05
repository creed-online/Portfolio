import { CONTACT } from '../config'

type ContactKey = 'email' | 'github' | 'linkedin' | 'cv'
export interface ContactInfo {
  email: string
  github: string
  linkedin: string
  cv?: string
}

/**
 * Display text and href for each contact command. Relative paths resolve against the site base.
 * `cv` is only present when a CV path is configured.
 */
export function contactLinks(contact: ContactInfo, base = '/'): Partial<Record<ContactKey, { text: string; href: string }>> {
  const strip = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
  const resolve = (href: string) => (/^[a-z]+:|^\//i.test(href) ? href : base + href)
  return {
    email: { text: contact.email, href: `mailto:${contact.email}` },
    github: { text: strip(contact.github), href: contact.github },
    linkedin: { text: strip(contact.linkedin), href: contact.linkedin },
    ...(contact.cv ? { cv: { text: 'download cv (pdf)', href: resolve(contact.cv) } } : {}),
  }
}

const CHAR_MS = 40

/**
 * Terminal contact block. Fills the links from CONTACT, then types each command once
 * (40ms per character) the first time the block enters view. The final state is real,
 * selectable text, and nothing types with reduced motion.
 */
export function initTerminal(root: HTMLElement, reducedMotion: boolean): () => void {
  const links = contactLinks(CONTACT, import.meta.env.BASE_URL)
  root.querySelectorAll<HTMLAnchorElement>('[data-contact]').forEach((a) => {
    const key = a.dataset.contact as ContactKey
    const link = links[key]
    if (!link) return
    a.textContent = link.text
    a.href = link.href
    if (key !== 'email') {
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
    }
  })

  if (reducedMotion || typeof IntersectionObserver === 'undefined') return () => {}

  const cmds = [...root.querySelectorAll<HTMLElement>('[data-cmd]')]
  const texts = cmds.map((c) => c.textContent ?? '')
  // Screen readers get a hidden full-text copy straight away; only the visual typing is staged.
  cmds.forEach((c, i) => {
    const copy = document.createElement('span')
    copy.className = 'visually-hidden'
    copy.textContent = texts[i]
    c.before(copy)
    c.setAttribute('aria-hidden', 'true')
    c.textContent = ''
    c.parentElement?.classList.add('is-pending')
  })

  let timer = 0
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      observer.disconnect()
      let line = 0
      let char = 0
      const step = () => {
        if (line >= cmds.length) return
        char++
        cmds[line].textContent = texts[line].slice(0, char)
        if (char >= texts[line].length) {
          cmds[line].parentElement?.classList.remove('is-pending')
          line++
          char = 0
          timer = window.setTimeout(step, CHAR_MS * 6)
        } else {
          timer = window.setTimeout(step, CHAR_MS)
        }
      }
      step()
    },
    { threshold: 0.4 },
  )
  observer.observe(root)
  return () => {
    observer.disconnect()
    window.clearTimeout(timer)
  }
}
