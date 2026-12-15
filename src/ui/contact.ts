import type { ContactInfo } from '../config'

export type ContactKey = 'upwork' | 'call' | 'email' | 'github' | 'linkedin' | 'cv'
export type ContactLinks = Partial<Record<ContactKey, { text: string; href: string }>>

/** Order the footer lists the links in. */
export const CONTACT_ORDER: readonly ContactKey[] = ['upwork', 'call', 'email', 'github', 'linkedin', 'cv']

/**
 * Display text and href for each footer link. Relative paths resolve against the site base.
 * Each link is only present when its value is configured (the Upwork build has no email or LinkedIn).
 */
export function contactLinks(contact: ContactInfo, base = '/'): ContactLinks {
  const strip = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
  const resolve = (href: string) => (/^[a-z]+:|^\//i.test(href) ? href : base + href)
  return {
    ...(contact.upwork ? { upwork: { text: 'Hire me on Upwork', href: contact.upwork } } : {}),
    ...(contact.call ? { call: { text: 'Book a 15-min intro call', href: contact.call } } : {}),
    ...(contact.email ? { email: { text: contact.email, href: `mailto:${contact.email}` } } : {}),
    github: { text: strip(contact.github), href: contact.github },
    ...(contact.linkedin ? { linkedin: { text: 'LinkedIn', href: contact.linkedin } } : {}),
    ...(contact.cv ? { cv: { text: 'CV (PDF)', href: resolve(contact.cv) } } : {}),
  }
}

/**
 * Fills the footer list (`[data-contact-links]`) from the config. Existing
 * `a[data-contact]` anchors are updated in place; missing ones (the CV) are appended.
 */
export function renderContact(list: HTMLElement, links: ContactLinks): void {
  for (const key of CONTACT_ORDER) {
    const link = links[key]
    let a = list.querySelector<HTMLAnchorElement>(`a[data-contact="${key}"]`)
    if (!link) {
      a?.closest('li')?.remove()
      continue
    }
    if (!a) {
      const li = document.createElement('li')
      a = document.createElement('a')
      a.dataset.contact = key
      li.append(a)
      list.append(li)
    }
    a.href = link.href
    const text = a.querySelector<HTMLElement>('[data-contact-text]')
    if (text) text.textContent = link.text
    else a.textContent = link.text
    if (key !== 'email') {
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
    }
  }
}
