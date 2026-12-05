/**
 * All papers in work-table order. Title, year, cluster and links come from
 * public/data/projects.embedded.json (the same file the main page reads), so they live in one place.
 *
 * Only the build script and tests import this; the page script (page.ts) works from the static HTML.
 */
import embedded from '../../public/data/projects.embedded.json' with { type: 'json' }
import { argoes } from './content/argoes.ts'
import { corpProjectManager } from './content/corp-project-manager.ts'
import { hireturant } from './content/hireturant.ts'
import { rakshIndiaPortal } from './content/raksh-india-portal.ts'
import { spok1 } from './content/spok1.ts'
import { assemblePapers, orderProjects } from './logic.ts'
import type { Paper, PaperContent, PaperProject } from './types.ts'

export const CONTENTS: readonly PaperContent[] = [spok1, argoes, hireturant, corpProjectManager, rakshIndiaPortal]

/** Projects from the embedded data, in work-table order, with cluster names resolved. */
export function paperProjects(): PaperProject[] {
  const clusterName = new Map(embedded.clusters.map((c) => [c.id, c.name]))
  return orderProjects(embedded.items).map((it) => ({
    id: it.id,
    title: it.title,
    year: it.year,
    cluster: clusterName.get(it.cluster) ?? '',
    links: { demo: it.links.demo, github: it.links.github },
  }))
}

export const PAPERS: readonly Paper[] = assemblePapers(paperProjects(), CONTENTS)
