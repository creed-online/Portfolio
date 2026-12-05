/** Pure helpers for the papers: order, numbering, links, reading time. No DOM, no data imports. */
import type { Paper, PaperContent, PaperProject } from './types.ts'

interface OrderableItem {
  id: string
  kind: string
  year: number
}

/**
 * Projects only, newest first; equal years keep data order. Same order as the work table on the
 * main page (buildWorkRows in src/ui/work.ts), replicated here so papers don't import UI code.
 */
export function orderProjects<T extends OrderableItem>(items: readonly T[]): T[] {
  return items.filter((it) => it.kind === 'project').sort((a, b) => b.year - a.year)
}

/** Two-digit paper number from a zero-based index: 0 -> "01". */
export function paperNo(index: number): string {
  return String(index + 1).padStart(2, '0')
}

/**
 * Joins content to its project and numbers the papers in project order. Throws if any content
 * has no project, or any ordered project has no content.
 */
export function assemblePapers(
  orderedProjects: readonly PaperProject[],
  contents: readonly PaperContent[],
): Paper[] {
  const byId = new Map(contents.map((c) => [c.id, c]))
  const known = new Set(orderedProjects.map((p) => p.id))
  const orphan = contents.find((c) => !known.has(c.id))
  if (orphan) throw new Error(`Paper "${orphan.id}" has no project in projects.json`)
  return orderedProjects.map((p, i) => {
    const content = byId.get(p.id)
    if (!content) throw new Error(`Project "${p.id}" has no paper in src/papers/content`)
    return { ...content, no: paperNo(i), title: p.title, year: p.year, cluster: p.cluster, links: p.links }
  })
}

/** The paper after `id`, wrapping from the last back to the first. */
export function nextPaper<T extends { id: string }>(papers: readonly T[], id: string): T {
  const i = papers.findIndex((p) => p.id === id)
  if (i < 0) throw new Error(`Unknown paper "${id}"`)
  return papers[(i + 1) % papers.length]
}

/** Words in a text: runs of non-space characters. */
export function wordCount(text: string): number {
  const words = text.trim().split(/\s+/)
  return words[0] === '' ? 0 : words.length
}

/** Reading time in whole minutes (rounded up, at least 1) at `wpm` words per minute. */
export function readingMinutes(text: string, wpm = 200): number {
  return Math.max(1, Math.ceil(wordCount(text) / wpm))
}

/** Host of a URL without "www.", e.g. "https://www.argoes.app/x" -> "argoes.app". */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export interface PaperLink {
  href: string
  label: string
}

/** The infrared button: the live demo if there is one, else the code. */
export function primaryLink(links: { demo: string; github: string }): PaperLink | null {
  if (links.demo) return { href: links.demo, label: `Open live · ${hostOf(links.demo)}` }
  if (links.github) return { href: links.github, label: 'Read the code · GitHub' }
  return null
}

/** The outlined button: the code, when the primary button is the demo. */
export function secondaryLink(links: { demo: string; github: string }): PaperLink | null {
  return links.demo && links.github ? { href: links.github, label: 'Read the code · GitHub' } : null
}
