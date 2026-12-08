// Fails if any contact detail made it into the Upwork copy (dist/upwork), including inside the
// compressed streams of the resume PDF. Runs after `vite build --mode upwork` (part of `pnpm build`).
// Usage: node scripts/check-upwork.mjs [dir]
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'

// Keep in sync with FORBIDDEN_IN_UPWORK in src/upwork.ts (tests/upwork-build.test.mjs checks they match).
export const PATTERNS = [
  /mailto:[a-z0-9]/i,
  /tel:\+?\d/i,
  /[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}/i,
  /varunkumarsaxena26/i,
  /9\D{0,2}5\D{0,2}7\D{0,2}1\D{0,2}7\D{0,2}8\D{0,2}8\D{0,2}0\D{0,2}0\D{0,2}2/,
  /linkedin\.com|lnkd\.in/i,
  /(?<![a-z0-9.-])(x|twitter)\.com\//i,
  /instagram\.com|facebook\.com|fb\.me\//i,
  /wa\.me\/|api\.whatsapp\.com|chat\.whatsapp\.com/i,
  /(?<![a-z0-9.-])t\.me\/|telegram\.me/i,
  /calendly\.com|cal\.com\//i,
]

/** Text of a file; for a PDF, every Flate stream is inflated too (link URIs and page text live there). */
export function searchableText(buf, name) {
  const raw = buf.toString('latin1')
  if (!name.toLowerCase().endsWith('.pdf')) return raw
  const parts = [raw]
  const re = /stream\r?\n/g
  let m
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length
    const end = raw.indexOf('endstream', start)
    if (end < 0) break
    try {
      parts.push(inflateSync(buf.subarray(start, end)).toString('latin1'))
    } catch {
      // not a Flate stream
    }
  }
  return parts.join('\n')
}

/** Problems found in an Upwork build folder (empty when it is clean). */
export function checkUpworkDir(dir) {
  if (!existsSync(dir)) return [`${dir} does not exist; run the Upwork build first`]
  const problems = []
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name)
      if (e.isDirectory()) walk(p)
      else if (/\.(html|js|css|json|txt|xml|svg|pdf|webmanifest)$/i.test(e.name)) {
        const text = searchableText(readFileSync(p), p)
        for (const re of PATTERNS) if (re.test(text)) problems.push(`${p}: ${re.source}`)
        // The reviews section is read-only here: all of its LinkedIn code must have been compiled out.
        if (/(^|[\\/])reviews-[^\\/]*\.js$/.test(p) && /linkedin/i.test(text)) problems.push(`${p}: the reviews chunk still mentions LinkedIn`)
      }
    }
  }
  walk(dir)
  if (existsSync(join(dir, 'Resume.pdf'))) problems.push(`${dir}/Resume.pdf: the full resume must not be in the Upwork copy`)
  if (!existsSync(join(dir, 'Resume-upwork.pdf'))) problems.push(`${dir}/Resume-upwork.pdf is missing`)
  return problems
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = process.argv[2] ?? 'dist/upwork'
  const problems = checkUpworkDir(dir)
  if (problems.length) {
    console.error('check-upwork: the Upwork copy is not clean:\n  ' + problems.join('\n  '))
    process.exit(1)
  }
  console.log(`check-upwork: ${dir} has no contact details`)
}
