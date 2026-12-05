import type { PaperContent } from '../types.ts'

/*
 * Sources:
 *   [R] owner's resume (ARGOES entry, 2026)
 *   [GH] README of github.com/creed-online/AI_Revenue_growth_Orchestrator (fetched 2026-12-05)
 * Left out: any revenue, conversion or merchant numbers (none are published); the README's
 * "Razorpay Buildathon 2025" footer, which conflicts with its own "Track 01" line and the 2026
 * date on the resume.
 */
export const argoes: PaperContent = {
  id: 'argoes',
  tagline: 'an AI revenue engine',
  kicker: 'Case study · agentic commerce',
  // [R] depletion model, LLM drafts campaigns, separate human approve/execute steps
  claim: 'An AI revenue engine that spots which customers are about to run out, drafts the campaign, and waits for a human to approve it.',
  author: 'V. K. Saxena — design, build, deploy · 2026',
  figure: 'the merchant dashboard',
  // [R] multi-tenant; depletion across 10,000+ orders; four opportunity types; LLM agent drafts;
  // policy engine; human approve; SMTP, WhatsApp Business API, Razorpay payment links
  abstract:
    'ARGOES models how fast each customer uses up what they bought, across 10,000+ orders, and turns that into four kinds of opportunity: replenishment, VIP upsell, flash deals and win-back. An LLM agent drafts the campaign; a policy engine checks it; a human approves it; then it goes out by email, WhatsApp or a Razorpay payment link.',
  // [GH] built for D2C merchants; finds replenishment and re-engagement opportunities; policy
  // engine "prevents margin-destroying discounts"
  problem:
    'A direct-to-consumer brand knows roughly when a customer will run out of what they bought, but rarely acts on it in time. Discount campaigns written in a hurry also tend to give away too much margin.',
  method: {
    // [GH] the ARGO loop: sense → reason → propose → approve → execute → measure; Groq Llama 3.3
    // with Claude as fallback; AI schema matcher maps uploaded CSV columns
    intro:
      'Merchants upload customers and orders as CSV; an AI schema matcher maps their columns to the internal schema. ARGOES then scans order intervals for each customer and product, ranks the opportunities, and asks an LLM (Groq’s Llama 3.3, with Claude as a fallback) to propose a campaign. The README calls the loop sense, reason, propose, approve, execute, measure.',
    steps: [
      { label: 'Orders' },
      { label: 'Depletion model' },
      { label: '4 opportunity types' },
      { label: 'LLM drafts campaign' },
      { label: 'Policy check · 25% margin', guard: true },
      { label: 'Human approves', guard: true },
      { label: 'Dispatch' },
    ],
    caption: 'Fig. B — pipeline. Infrared marks the two steps a model can’t skip.',
  },
  guardrails: {
    heading: 'Guardrails',
    // [R] 25% minimum margin; separate approve and execute; immutable audit trail; AES-256-GCM
    // [GH] "No campaign executes without explicit Approve then Execute from the merchant"
    body: 'The model proposes; it never sends. A policy engine rejects any offer that would take the margin below 25%. Approving a campaign and executing it are two separate actions by the merchant, so nothing goes out on a single click. Every decision is written to an audit trail that can’t be edited, and merchant credentials are encrypted with AES-256-GCM.',
  },
  results: [
    { value: '10k+', label: 'orders modelled' },
    { value: '4', label: 'opportunity types' },
    { value: '25%', label: 'minimum margin, enforced' },
    { value: '3', label: 'dispatch channels' },
  ],
  notes: [
    // [R] 3D Three.js dashboards; Azure Container Apps, Docker, GitHub Actions
    'Dashboards are drawn in 3D with Three.js. It runs on Azure Container Apps, built with Docker and shipped by GitHub Actions.',
    // [R] internal Smart India Hackathon entry, Jaipur National University
    'Entered in the internal round of Smart India Hackathon 2026 at Jaipur National University.',
  ],
  // [R] stack line; [GH] Express, Groq
  stack: ['React', 'TypeScript', 'Node.js', 'Express', 'PostgreSQL', 'Prisma', 'Docker', 'Azure Container Apps', 'GitHub Actions', 'Razorpay', 'WhatsApp Business API', 'Three.js', 'Groq + Claude'],
  facts: [
    '[R] models customer depletion across 10,000+ orders',
    '[R] four (4) opportunity types (replenishment, VIP upsell, flash deals, win-back)',
    '[R] a policy engine enforcing a 25% minimum margin',
    '[R] multi-channel dispatch (SMTP, WhatsApp Business API, Razorpay payment links): 3 channels',
  ],
  sources: ['Owner resume (ARGOES, 2026)', 'https://github.com/creed-online/AI_Revenue_growth_Orchestrator (README)'],
}
