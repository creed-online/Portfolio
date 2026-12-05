/** A case-study page ("paper"), see docs/design-reference/b9-case-study.dc.html. */

/** One box in Fig. B. `guard` steps are checks a model can't skip (code or a person): drawn infrared. */
export interface PipelineStep {
  label: string
  guard?: boolean
}

export interface ResultFigure {
  /** Big serif number, e.g. "10k+". Must come from `facts`. */
  value: string
  /** Mono label under the number. */
  label: string
}

export interface PaperContent {
  /** Project id in public/data/projects.json. */
  id: string
  /** Short phrase for the "Next paper" link, e.g. "an always-on agent OS". */
  tagline: string
  /** Mono line above the title, e.g. "Case study · agentic commerce". */
  kicker: string
  /** One-line serif claim under the title. */
  claim: string
  /** Author line, e.g. "V. K. Saxena — design, build, deploy · 2026". */
  author: string
  /** Fig. A caption (left side). */
  figure: string
  abstract: string
  problem: string
  method: { intro: string; steps: PipelineStep[]; caption: string }
  /** Section 3. Heading varies by project ("Guardrails", "Access control" ...). */
  guardrails: { heading: string; body: string }
  /** Section 4 heading, "Results" unless set. */
  resultsHeading?: string
  results: ResultFigure[]
  /** Slash-separated in the page. */
  stack: string[]
  /** Optional short lines after the results. */
  notes?: string[]
  /** Verbatim source lines the numbers come from (tests check every result value against these). */
  facts: string[]
  /** Where the facts came from, for the record. */
  sources: string[]
}

/** The project fields a paper borrows from public/data (single source for title, year, links). */
export interface PaperProject {
  id: string
  title: string
  year: number
  cluster: string
  links: { demo: string; github: string }
}

/** Content plus project data plus its place in the series. */
export interface Paper extends PaperContent {
  /** "01" ... "05", work-table order. */
  no: string
  title: string
  year: number
  cluster: string
  links: { demo: string; github: string }
}
