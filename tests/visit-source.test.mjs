// The visit and letterpress source must carry no contact details (the Upwork bundle is built from it).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { findContactDetails } from '../src/upwork'

describe('visit and letterpress source', () => {
  for (const f of ['visit/poster.ts', 'visit/export.ts', 'visit/print.ts', 'visit/journal.ts', 'visit/pdf.ts', 'letterpress/index.ts']) {
    it(`${f} has no contact details`, () => {
      expect(findContactDetails(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'))).toEqual([])
    })
  }
})
