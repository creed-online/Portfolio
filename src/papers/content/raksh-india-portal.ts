import type { PaperContent } from '../types.ts'

/*
 * Sources:
 *   [R] owner's resume (Raksh India, Lead Developer & Business Coordinator, Feb 2025 – Oct 2026)
 *   [GH] README of github.com/creed-online/Raksh-India (fetched 2026-12-05; two sentences)
 * Left out: revenue, store conversion numbers, client names and the Raksh Index method (none
 * are documented); the stages of the B2B pipeline (not described anywhere).
 */
export const rakshIndiaPortal: PaperContent = {
  id: 'raksh-india-portal',
  tagline: 'portal and storefront for a wellness brand',
  kicker: 'Case study · web and commerce',
  // [R] dual-vertical wellness brand; [GH] Raksh CULT (B2C) events, Raksh FIT (B2B) corporate wellness
  claim: 'The web portal and storefront for a wellness brand that runs community fitness events and corporate wellness.',
  author: 'V. K. Saxena — lead developer and business coordinator · Feb 2025 – Oct 2026',
  figure: 'the Raksh India portal',
  // [R] portal, Shopify storefront, 17+ ticketed events, B2B outreach, Raksh Index
  abstract:
    'Raksh India has two sides: Raksh CULT runs community fitness events for the public, and Raksh FIT sells corporate wellness to companies. The work covered the portal and a live Shopify storefront, and the business side too: 17+ ticketed events and a B2B outreach pipeline.',
  // [GH] "builds discipline, accountability, and strong fitness culture through real-world communities"
  problem:
    'One brand, two audiences: people who turn up to community fitness events, and companies buying wellness for their teams. Each needed its own way in.',
  method: {
    // [R] storefront tested end to end (theme customization, on-site SEO, conversion); events; outreach; Raksh Index
    intro:
      'The Shopify storefront was customised and tested end to end: theme, on-site SEO and the path to checkout. On the B2C side, Raksh CULT ran 17+ ticketed in-person events of 20 to 50 people each. On the B2B side a multi-stage outreach pipeline worked through companies, with the Raksh Index as a benchmark for corporate-wellness engagement.',
    steps: [
      { label: 'Portal' },
      { label: 'Shopify storefront' },
      { label: 'Tested end to end', guard: true },
      { label: 'CULT · ticketed events' },
      { label: 'FIT · B2B outreach' },
      { label: 'Raksh Index' },
    ],
    caption: 'Fig. B — what was built. Infrared marks the end-to-end test of the store.',
  },
  guardrails: {
    heading: 'The business',
    // [R] registered as a micro-enterprise under Udyam within its first year
    body: 'The work was half code, half running a company. Raksh India was registered as a micro-enterprise under Udyam within its first year.',
  },
  results: [
    { value: '17+', label: 'ticketed in-person events' },
    { value: '20–50', label: 'attendees per event' },
    { value: '2', label: 'verticals: CULT (B2C), FIT (B2B)' },
  ],
  // [R] Shopify, SEO; nothing else is documented
  stack: ['Shopify', 'theme customisation', 'on-site SEO'],
  facts: [
    '[R] 17+ ticketed in-person events (20–50 attendees each)',
    '[R] a dual-vertical wellness brand: Raksh CULT and Raksh FIT (2 verticals)',
  ],
  sources: ['Owner resume (Raksh India)', 'https://github.com/creed-online/Raksh-India (README)'],
}
