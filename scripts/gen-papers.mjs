#!/usr/bin/env node
// Writes work/<id>/index.html for every paper from src/papers (content + public/data).
// No dependencies: Node 24 runs the TypeScript modules directly (type stripping).
//   node scripts/gen-papers.mjs          write the pages
//   node scripts/gen-papers.mjs --check  exit 1 if any page is out of date
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PAPERS } from '../src/papers/index.ts'
import { renderPaperPage } from '../src/papers/render.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const check = process.argv.includes('--check')
let stale = 0

for (const paper of PAPERS) {
  const file = join(root, 'work', paper.id, 'index.html')
  const html = renderPaperPage(paper, PAPERS)
  let current = null
  try {
    current = readFileSync(file, 'utf8').replace(/\r\n/g, '\n') // CRLF in Windows checkouts
  } catch {
    // missing: written below, or reported as stale with --check
  }
  if (current === html) continue
  if (check) {
    console.error(`stale: work/${paper.id}/index.html`)
    stale++
    continue
  }
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, html)
  console.log(`wrote work/${paper.id}/index.html`)
}

if (stale) {
  console.error(`${stale} paper page(s) out of date; run: pnpm gen:papers`)
  process.exit(1)
}
