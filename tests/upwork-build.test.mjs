// File-based checks for the Upwork copy (plain JS: the project has no Node type definitions).
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { PATTERNS, checkUpworkDir, searchableText } from '../scripts/check-upwork.mjs'
import { FORBIDDEN_IN_UPWORK, UPWORK_PROFILE, findContactDetails } from '../src/upwork'

describe('Upwork copy: build check', () => {
  it('the build check uses the same patterns as src/upwork.ts', () => {
    expect(PATTERNS.map((r) => r.source)).toEqual(FORBIDDEN_IN_UPWORK.map((r) => r.source))
  })

  it('finds contact details inside compressed PDF streams', () => {
    const body = deflateSync(Buffer.from('<< /URI (tel:+919571788002) >>'))
    const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n1 0 obj\n<< /Filter /FlateDecode >>\nstream\n'), body, Buffer.from('\nendstream\n')])
    expect(searchableText(pdf, 'x.pdf')).toContain('tel:+919571788002')
  })

  it('the redacted resume has no email, phone or LinkedIn, and the full one does', () => {
    const clean = searchableText(readFileSync(new URL('../public/Resume-upwork.pdf', import.meta.url)), 'Resume-upwork.pdf')
    expect(findContactDetails(clean)).toEqual([])
    expect(clean).toContain(UPWORK_PROFILE)
    const full = searchableText(readFileSync(new URL('../public/Resume.pdf', import.meta.url)), 'Resume.pdf')
    expect(findContactDetails(full).length).toBeGreaterThan(0)
  })

  it('checkUpworkDir passes a clean folder and flags a leak or the full resume', () => {
    const dir = mkdtempSync(join(tmpdir(), 'upwork-check-'))
    writeFileSync(join(dir, 'index.html'), '<a href="https://www.upwork.com/x">Hire me on Upwork</a>')
    writeFileSync(join(dir, 'Resume-upwork.pdf'), '%PDF-1.4\n')
    expect(checkUpworkDir(dir)).toEqual([])

    mkdirSync(join(dir, 'assets'))
    writeFileSync(join(dir, 'assets', 'main.js'), 'const a = "mailto:someone@gmail.com"')
    writeFileSync(join(dir, 'Resume.pdf'), '%PDF-1.4\n')
    const problems = checkUpworkDir(dir).join('\n')
    expect(problems).toMatch(/main\.js: mailto:/)
    expect(problems).toMatch(/Resume\.pdf: the full resume/)
  })
})
