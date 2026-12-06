import { describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'
import linksHtml from '../links/index.html?raw'
import argoesHtml from '../work/argoes/index.html?raw'
import hireturantHtml from '../work/hireturant/index.html?raw'
import spok1Html from '../work/spok1/index.html?raw'
import { CONTACT, CONTACT_FULL, CONTACT_UPWORK, IS_UPWORK } from '../src/config'
import { buildInfotree } from '../src/infotree/data'
import { contactLinks } from '../src/ui/contact'
import { UPWORK_PROFILE, UPWORK_SKIP_PUBLIC, findContactDetails, upworkHtml } from '../src/upwork'

// Tests that read files from disk (the resume PDFs, the build check) are in upwork-build.test.mjs.

describe('Upwork copy: config', () => {
  it('the normal build keeps the full contact details', () => {
    expect(IS_UPWORK).toBe(false)
    expect(CONTACT).toBe(CONTACT_FULL)
    expect(CONTACT_FULL.email).toBeTruthy()
    expect(CONTACT_FULL.linkedin).toBeTruthy()
  })

  it('the Upwork contact set has no email or LinkedIn, links Upwork and the redacted resume', () => {
    expect(CONTACT_UPWORK.email).toBeUndefined()
    expect(CONTACT_UPWORK.linkedin).toBeUndefined()
    expect(CONTACT_UPWORK.upwork).toBe(UPWORK_PROFILE)
    expect(CONTACT_UPWORK.cv).toBe('Resume-upwork.pdf')
    expect(findContactDetails(JSON.stringify(CONTACT_UPWORK))).toEqual([])
    expect(UPWORK_SKIP_PUBLIC).toContain('Resume.pdf')
  })

  it('footer links: Upwork first, no email or LinkedIn', () => {
    const l = contactLinks(CONTACT_UPWORK, '/upwork/')
    expect(Object.keys(l)).toEqual(['upwork', 'github', 'cv'])
    expect(l.upwork).toEqual({ text: 'Hire me on Upwork', href: UPWORK_PROFILE })
    expect(l.cv?.href).toBe('/upwork/Resume-upwork.pdf')
  })

  it('Infotree: Upwork is the primary leaf, and there is no Email or LinkedIn leaf', () => {
    const leaves = buildInfotree(CONTACT_UPWORK, '/upwork/').flatMap((c) => c.leaves)
    const primary = leaves.filter((l) => l.primary)
    expect(primary.map((l) => l.title)).toEqual(['Upwork'])
    expect(primary[0].href).toBe(UPWORK_PROFILE)
    expect(leaves.map((l) => l.title)).not.toContain('Email')
    expect(leaves.map((l) => l.title)).not.toContain('LinkedIn')
    expect(leaves.find((l) => l.title === 'Resume.pdf')?.href).toBe('/upwork/Resume-upwork.pdf')
    expect(findContactDetails(JSON.stringify(leaves))).toEqual([])
  })

  it('Infotree on the main site still leads with Email', () => {
    const leaves = buildInfotree(CONTACT_FULL).flatMap((c) => c.leaves)
    expect(leaves.filter((l) => l.primary).map((l) => l.title)).toEqual(['Email'])
  })
})

describe('Upwork copy: HTML', () => {
  it('index.html: footer email becomes "Hire me on Upwork", LinkedIn goes, noindex is added', () => {
    const src = indexHtml
    expect(findContactDetails(src).length).toBeGreaterThan(0) // the main page does have them
    const out = upworkHtml(src, UPWORK_PROFILE)
    expect(findContactDetails(out)).toEqual([])
    expect(out).toContain(`data-contact="upwork" href="${UPWORK_PROFILE}"`)
    expect(out).toContain('Hire me on Upwork')
    expect(out).not.toContain('data-contact="linkedin"')
    expect(out).toContain('data-contact="github"')
    expect(out).toContain('<meta name="robots" content="noindex" />')
  })

  it('links/index.html: the "Email me" button becomes "Hire me on Upwork"', () => {
    const out = upworkHtml(linksHtml, UPWORK_PROFILE)
    expect(findContactDetails(out)).toEqual([])
    expect(out).toMatch(/<a class="lk__cta" data-links-email href="https:\/\/www\.upwork\.com\/[^"]+"/)
    expect(out).toContain('Hire me on Upwork')
    expect(out).not.toContain('Email me')
  })

  it('case-study pages are clean after the transform', () => {
    for (const html of [argoesHtml, spok1Html, hireturantHtml]) {
      expect(findContactDetails(upworkHtml(html, UPWORK_PROFILE))).toEqual([])
    }
  })

  it('fails the build when a contact detail it does not know about is left', () => {
    const html = '<html><head></head><body><p>write to me: someone@gmail.com</p></body></html>'
    expect(() => upworkHtml(html, UPWORK_PROFILE)).toThrow(/contact details left/)
  })

  it('does not add a second robots tag', () => {
    const out = upworkHtml(upworkHtml(linksHtml, UPWORK_PROFILE), UPWORK_PROFILE)
    expect(out.match(/name="robots"/g)).toHaveLength(1)
  })
})
