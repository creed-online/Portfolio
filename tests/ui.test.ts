import { describe, expect, it } from 'vitest'
import { isOutsidePress } from '../src/ui/panel'
import { showingText } from '../src/figure/announce'
import { CONTACT } from '../src/config'
import { CONTACT_ORDER, contactLinks } from '../src/ui/contact'
import { projectToScreen } from '../src/latent/pick'

describe('contactLinks', () => {
  const base = { email: 'a@b.c', github: 'https://github.com/x/', linkedin: 'https://www.linkedin.com/in/y' }

  it('formats links and omits the cv when none is configured', () => {
    const l = contactLinks(base, '/Portfolio/')
    expect(l.email).toEqual({ text: 'a@b.c', href: 'mailto:a@b.c' })
    expect(l.github?.text).toBe('github.com/x')
    expect(l.linkedin).toEqual({ text: 'LinkedIn', href: 'https://www.linkedin.com/in/y' })
    expect(l.cv).toBeUndefined()
  })

  it('resolves a relative cv path against the base', () => {
    expect(contactLinks({ ...base, cv: 'cv.pdf' }, '/Portfolio/').cv?.href).toBe('/Portfolio/cv.pdf')
    expect(contactLinks({ ...base, cv: 'https://x.y/cv.pdf' }, '/P/').cv?.href).toBe('https://x.y/cv.pdf')
    expect(contactLinks({ ...base, cv: '/cv.pdf' }, '/P/').cv).toEqual({ text: 'CV (PDF)', href: '/cv.pdf' })
  })

  it('lists keys in footer order and keeps the configured github link', () => {
    expect(CONTACT_ORDER).toEqual(['upwork', 'call', 'email', 'github', 'linkedin', 'cv'])
    expect(contactLinks(CONTACT).github).toEqual({ text: 'github.com/creed-online', href: 'https://github.com/creed-online' })
  })
})

describe('projectToScreen out param', () => {
  it('writes into and returns the given object', () => {
    const id = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    const out = { x: 0, y: 0, depth: 0 }
    expect(projectToScreen([0, 0, 0.5], id, 100, 50, out)).toBe(out)
    expect(out).toEqual({ x: 50, y: 25, depth: 0.5 })
  })
})

describe('isOutsidePress', () => {
  const contains = (inside: unknown[]) => ({ contains: (n: unknown) => inside.includes(n) }) as unknown as Node
  const inner = {}
  const opener = {}
  const other = {}
  const panel = contains([inner])
  it('ignores presses inside the panel or on the opener', () => {
    expect(isOutsidePress(inner as Node, panel, null)).toBe(false)
    expect(isOutsidePress(opener as Node, panel, contains([opener]))).toBe(false)
    expect(isOutsidePress(null, panel, null)).toBe(false)
  })
  it('closes for presses elsewhere', () => {
    expect(isOutsidePress(other as Node, panel, contains([opener]))).toBe(true)
    expect(isOutsidePress(other as Node, panel, null)).toBe(true)
  })
})

describe('showingText', () => {
  it('names the project', () => {
    expect(showingText('Lattice')).toBe('Showing Lattice in Fig. 1')
  })
})
