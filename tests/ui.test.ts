import { describe, expect, it } from 'vitest'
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
    expect(CONTACT_ORDER).toEqual(['email', 'github', 'linkedin', 'cv'])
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
