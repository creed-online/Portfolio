/** Where a project opens: one place, shared by the work table, Fig. 1, search and the Infotree. */

export interface Linkable {
  links: { demo: string; github: string }
}

export type LinkKind = 'live' | 'repo'

/** The live demo if there is one, else the repo, else null. */
export function projectUrl(item: Linkable): string | null {
  return item.links.demo || item.links.github || null
}

/** 'live' for a demo link, 'repo' for a repo-only project, null for no link. */
export function linkKind(item: Linkable): LinkKind | null {
  if (item.links.demo) return 'live'
  if (item.links.github) return 'repo'
  return null
}

/** Host without "www.", e.g. "argoes.app". Falls back to the input when it isn't a URL. */
export function urlHost(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '')
  } catch {
    return url
  }
}
