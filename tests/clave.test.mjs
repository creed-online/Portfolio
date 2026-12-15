// Site verification file served at varunkumarsaxena.tech/clave.txt (Vite copies public/ to the site root).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

describe('clave.txt', () => {
  it('holds exactly the verification code, no stray whitespace', () => {
    expect(readFileSync(new URL('../public/clave.txt', import.meta.url), 'utf8')).toBe('lwt1ko13v6125h2ouyqk')
  })
})
