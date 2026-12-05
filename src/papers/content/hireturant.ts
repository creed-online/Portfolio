import type { PaperContent } from '../types.ts'

/*
 * Sources:
 *   [S] the public site https://hireturant.com (fetched once, 2026-12-05)
 *   [R] owner's resume brief (HireTurant, 2026, built at NewZenAlpha)
 * Left out: the tech stack (no public repo), hire counts, customers and success stories (the
 * site shows placeholder logos and illustrative candidates only).
 */
export const hireturant: PaperContent = {
  id: 'hireturant',
  tagline: 'a marketplace for verified talent',
  kicker: 'Case study · hiring marketplace',
  // [S] "Every candidate is identity-checked, skill-tested and ranked before you see them."
  claim: 'A hiring marketplace where every candidate is identity-checked, skill-tested and ranked before an employer sees them.',
  author: 'V. K. Saxena — built at NewZenAlpha · 2026',
  figure: 'the employer home page',
  // [S] headline "Hire pre-vetted and verified talent in 10 minutes."; KYC; AI coding task and
  // screening interview scored per skill; ranked with reasons; escrow
  abstract:
    'HireTurant promises verified talent in 10 minutes. Every candidate is KYC-checked and takes an AI coding task and screening interview, scored per skill. Employers get a shortlist already ranked for the role, with the reasons behind each score, and pay once per hire into escrow.',
  // [S] "Search, shortlist and onboard through escrow, without reading a single unvetted CV."
  problem:
    'Hiring usually starts with a pile of CVs nobody has checked. HireTurant does the checking first, so an employer only reads people who are real and tested.',
  method: {
    // [S] three steps: search or post the role (AI drafts the post), review a verified shortlist,
    // onboard through escrow; contact details unlock after payment
    intro:
      'An employer types the skill they need, or describes the job in plain words and lets AI draft the post. Candidates have already been through identity checks and an AI screen. The shortlist is ranked for the role, and nearby candidates move up for on-site work. Skills, scores and checks are visible from the start; names and contact details unlock once the onboarding payment is in escrow.',
    steps: [
      { label: 'Job in plain words' },
      { label: 'AI drafts the post' },
      { label: 'KYC · PAN, Aadhaar, selfie, bank', guard: true },
      { label: 'AI coding task + interview' },
      { label: 'Ranked, with reasons' },
      { label: 'Payment into escrow', guard: true },
      { label: 'Contact unlocks' },
    ],
    caption: 'Fig. B — hiring flow. Infrared marks the two gates: a candidate proves who they are, an employer pays before contact.',
  },
  guardrails: {
    heading: 'Trust and ranking',
    // [S] KYC: PAN, Aadhaar via provider, selfie match, bank check; location-aware ranking within
    // 10/25/50 km; "Distance is a boost, never a filter."; distance band only; relocators count as near
    body: 'Identity is checked four ways: PAN, Aadhaar through a provider, a selfie match and a bank check. For on-site and hybrid roles, candidates within 10, 25 and 50 km of the office move up the list, but distance is a boost, never a filter: a strong candidate further away stays on the list. Employers see a distance band, never where someone lives, and people willing to relocate count as near.',
  },
  resultsHeading: 'In numbers',
  results: [
    { value: '4', label: 'identity checks per candidate' },
    { value: '10–50 km', label: 'distance bands (10, 25, 50 km) that boost rank' },
    { value: '1', label: 'payment per hire, in escrow' },
    { value: '0', label: 'subscriptions to browse' },
  ],
  // No public repo: stack is limited to what the site itself says.
  stack: ['AI job-post drafting', 'AI coding task + screening interview', 'KYC (PAN, Aadhaar, selfie, bank)', 'escrow payments'],
  facts: [
    '[S] KYC-verified: PAN, Aadhaar via provider, selfie match and a bank check (4 checks)',
    '[S] candidates within 10, 25 and 50 km of your office move up the list',
    '[S] One payment per hire (1), held in escrow',
    '[S] No subscription to browse (0 subscriptions)',
  ],
  sources: ['https://hireturant.com (public site)', 'Owner resume brief (HireTurant, 2026)'],
}
