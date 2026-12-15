import { describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'
import { CONTACT_FULL, CONTACT_UPWORK } from '../src/config'
import { CONTACT_ORDER, contactLinks } from '../src/ui/contact'
import { UPWORK_PROFILE, findContactDetails, upworkHtml } from '../src/upwork'

const CAL = 'https://cal.com/varun-kumar-saxena-lpdbcx/15min'

describe('15-min intro call', () => {
  it('the booking card sits on the first screen: in the hero, right after Abstract / Methods / Results', () => {
    const card = indexHtml.match(/<aside class="book" data-book[\s\S]*?<\/aside>/)?.[0] ?? ''
    expect(card).toContain(`href="${CAL}"`)
    expect(card).toContain('target="_blank"')
    expect(card).toContain('data-track="click-book-call"')
    expect(card).toMatch(/15-min intro: <i>automate one task\.<\/i>/)
    const hero = indexHtml.indexOf('class="abstract"')
    const book = indexHtml.indexOf('data-book')
    const fig1 = indexHtml.indexOf('id="latent"')
    expect(hero).toBeGreaterThan(0)
    expect(book).toBeGreaterThan(hero)
    expect(book).toBeLessThan(fig1)
  })

  it('the footer lists it right after the main contact link', () => {
    expect(CONTACT_FULL.call).toBe(CAL)
    expect(contactLinks(CONTACT_FULL).call).toEqual({ text: 'Book a 15-min intro call', href: CAL })
    expect(CONTACT_ORDER.indexOf('call')).toBe(CONTACT_ORDER.indexOf('email') - 1)
    expect(indexHtml).toMatch(/<a class="contact__call" data-contact="call" data-track="click-book-call" href="https:\/\/cal\.com\//)
  })

  it('the Upwork copy has no booking card or call link (no off-platform calls)', () => {
    expect(CONTACT_UPWORK.call).toBeUndefined()
    expect(contactLinks(CONTACT_UPWORK).call).toBeUndefined()
    const out = upworkHtml(indexHtml, UPWORK_PROFILE)
    expect(out).not.toContain('data-book')
    expect(out).not.toContain('contact__call')
    expect(out).not.toContain('cal.com')
    expect(findContactDetails(out)).toEqual([])
    // the rest of the hero is untouched
    expect(out).toContain('Open to AI engineering roles')
  })
})

describe('15-min call: nav pill and placement', () => {
  it('the nav leads with a filled "Book a 15-min call" link', () => {
    const nav = indexHtml.match(/<nav class="masthead__nav"[\s\S]*?<\/nav>/)?.[0] ?? ''
    const first = nav.match(/<li[^>]*>[\s\S]*?<\/li>/)?.[0] ?? ''
    expect(first).toContain('class="masthead__book"')
    expect(first).toContain(`href="${CAL}"`)
    expect(first).toContain('data-track="click-book-call"')
  })
  it('the Upwork copy drops the nav pill but keeps the section links', () => {
    const out = upworkHtml(indexHtml, UPWORK_PROFILE)
    expect(out).not.toContain('masthead__book')
    expect(out).toContain('<li><a href="#latent">Latent space</a></li>')
  })
})
