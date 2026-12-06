/**
 * Infotree data: the single source of truth for the main-page #infotree section and the
 * /links page. Clusters → leaves, in display order.
 */
import projectsText from '../../public/data/projects.json?raw'
import { CONTACT, type ContactInfo } from '../config'
import { linkKind, projectUrl, urlHost, type Linkable } from '../data/links'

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

/** The fields of public/data/projects.json the Work cluster needs. */
export interface WorkProject extends Linkable {
  id: string
  title: string
  year: number
  kind: string
}

/** Projects from public/data/projects.json, imported at build time so both pages get them synchronously. */
export const PROJECTS: readonly WorkProject[] = JSON.parse(projectsText) as WorkProject[]

/**
 * "D. Work" leaves: one per project with a link, newest first (stable within a year, the same
 * order as the work table). Meta is "argoes.app · live" or "github · repo".
 */
export function workLeaves(projects: readonly WorkProject[]): InfoLeaf[] {
  return projects
    .filter((p) => p.kind === 'project' && projectUrl(p))
    .sort((a, b) => b.year - a.year)
    .map((p) => {
      const url = projectUrl(p)!
      return {
        title: p.title,
        meta: linkKind(p) === 'live' ? `${urlHost(url)} · live` : 'github · repo',
        href: url,
        kind: 'link' as const,
        arrow: '↗',
      }
    })
}

/**
 * Builds the tree. Upwork, Email and LinkedIn come from CONTACT (src/config.ts), each only when set. The Resume.pdf leaf is
 * always shown: it points at `contact.cv` when set, else public/Resume.pdf, resolved against the site base.
 * "D. Work" lists the projects (an empty cluster is dropped).
 */
export function buildInfotree(contact: ContactInfo, base = '/', projects: readonly WorkProject[] = PROJECTS): InfoCluster[] {
  const resolve = (href: string) => (/^[a-z]+:|^\//i.test(href) ? href : base + href)
  const linkedinHandle = contact.linkedin?.replace(/\/$/, '').split('/').pop() ?? 'LinkedIn'
  const clusters: InfoCluster[] = [
    {
      key: 'A',
      name: 'Education',
      leaves: [{ title: 'B.Tech, Computer Science', meta: 'Jaipur National University · 2024–2028 · CGPA 7.9', href: '#', kind: 'edu' }],
    },
    {
      key: 'B',
      name: 'Awards',
      // TODO(owner): add certifications with verify URLs when available.
      leaves: [
        { title: 'UiPath Hack-a-Bot — 3rd overall', meta: 'UiPath · 2024 · 1st among first-years', href: '#', kind: 'cert' },
        { title: 'Smart India Hackathon — winner', meta: 'Internal round · 2026 · with ARGOES', href: '#', kind: 'cert' },
        { title: 'Raksh India — Udyam registered', meta: 'Govt. of India · micro-enterprise', href: '#', kind: 'cert' },
      ],
    },
    {
      key: 'C',
      name: 'Elsewhere',
      leaves: [
        // The first of Upwork / Email is the primary leaf (the /links page's big button points at it).
        ...(contact.upwork
          ? [{ title: 'Upwork', meta: 'Hire me on Upwork', href: contact.upwork, kind: 'link' as const, primary: true }]
          : []),
        ...(contact.email
          ? [{ title: 'Email', meta: contact.email, href: `mailto:${contact.email}`, kind: 'link' as const, primary: !contact.upwork }]
          : []),
        { title: 'GitHub', meta: 'creed-online', href: 'https://github.com/creed-online', kind: 'link' },
        ...(contact.linkedin ? [{ title: 'LinkedIn', meta: linkedinHandle, href: contact.linkedin, kind: 'link' as const }] : []),
        // TODO(owner): the mockup also has an X leaf. Add it here once you have a handle, e.g.
        // { title: 'X', meta: '@handle', href: 'https://x.com/handle', kind: 'link' },
        // TODO(owner): drop your resume at public/Resume.pdf (or set CONTACT.cv to another path/URL).
        { title: 'Resume.pdf', meta: 'PDF · 1 page', href: resolve(contact.cv ?? 'Resume.pdf'), kind: 'link', arrow: '↓' },
      ],
    },
    { key: 'D', name: 'Work', leaves: workLeaves(projects) },
  ]
  return clusters.filter((c) => c.leaves.length > 0)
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
