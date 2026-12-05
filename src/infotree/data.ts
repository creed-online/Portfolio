/**
 * Infotree data: the single source of truth for the main-page #infotree section and the
 * /links page. Clusters → leaves, in display order.
 */
import { CONTACT, type ContactInfo } from '../config'

export type LeafKind = 'edu' | 'cert' | 'link'

export interface InfoLeaf {
  title: string
  meta: string
  href: string
  kind: LeafKind
  /** The "preferred channel": always drawn in infrared. At most one leaf has it. */
  primary?: boolean
  /** Arrow glyph override (defaults come from `leafArrow`). */
  arrow?: string
}

export interface InfoCluster {
  key: string
  name: string
  leaves: InfoLeaf[]
}

/**
 * Builds the tree. Email and LinkedIn come from CONTACT (src/config.ts). The Resume.pdf leaf is
 * always shown: it points at `contact.cv` when set, else public/Resume.pdf, resolved against the site base.
 */
export function buildInfotree(contact: ContactInfo, base = '/'): InfoCluster[] {
  const resolve = (href: string) => (/^[a-z]+:|^\//i.test(href) ? href : base + href)
  const linkedinHandle = contact.linkedin.replace(/\/$/, '').split('/').pop() ?? 'LinkedIn'
  return [
    {
      key: 'A',
      name: 'Education',
      leaves: [
        // TODO(owner): placeholders. Fill in your degree, field, university and years, and link the programme page.
        { title: '[DEGREE], [FIELD]', meta: '[UNIVERSITY] · [YYYY]–[YYYY]', href: '#', kind: 'edu' },
        // TODO(owner): placeholder. School or diploma, institution and year.
        { title: '[SCHOOL / DIPLOMA]', meta: '[INSTITUTION] · [YYYY]', href: '#', kind: 'edu' },
      ],
    },
    {
      key: 'B',
      name: 'Certifications',
      // TODO(owner): placeholders. Each href should be the certificate's public verify URL.
      leaves: [
        { title: '[CERTIFICATION NAME]', meta: '[ISSUER] · [YYYY] · verify', href: '#', kind: 'cert' },
        { title: '[CERTIFICATION NAME]', meta: '[ISSUER] · [YYYY] · verify', href: '#', kind: 'cert' },
        { title: '[CERTIFICATION NAME]', meta: '[ISSUER] · [YYYY] · verify', href: '#', kind: 'cert' },
        { title: '[CERTIFICATION NAME]', meta: '[ISSUER] · [YYYY] · verify', href: '#', kind: 'cert' },
      ],
    },
    {
      key: 'C',
      name: 'Elsewhere',
      leaves: [
        { title: 'Email', meta: contact.email, href: `mailto:${contact.email}`, kind: 'link', primary: true },
        { title: 'GitHub', meta: 'creed-online', href: 'https://github.com/creed-online', kind: 'link' },
        { title: 'LinkedIn', meta: linkedinHandle, href: contact.linkedin, kind: 'link' },
        // TODO(owner): the mockup also has an X leaf. Add it here once you have a handle, e.g.
        // { title: 'X', meta: '@handle', href: 'https://x.com/handle', kind: 'link' },
        // TODO(owner): drop your resume at public/Resume.pdf (or set CONTACT.cv to another path/URL).
        { title: 'Resume.pdf', meta: 'PDF · 1 page', href: resolve(contact.cv ?? 'Resume.pdf'), kind: 'link', arrow: '↓' },
      ],
    },
  ]
}

/** Arrow glyph shown at the end of a leaf row. */
export function leafArrow(leaf: InfoLeaf): string {
  if (leaf.arrow) return leaf.arrow
  if (leaf.primary) return '→'
  return leaf.kind === 'cert' ? '✓' : '↗'
}

/** True for links that leave the site (they open in a new tab with rel="noopener"). */
export function isExternal(href: string): boolean {
  return /^https?:\/\//i.test(href)
}

export const INFOTREE: InfoCluster[] = buildInfotree(CONTACT, import.meta.env.BASE_URL)
