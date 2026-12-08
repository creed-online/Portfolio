/** Dev only (imported behind import.meta.env.DEV, so it is not in production builds): fake API for screenshots. */
import type { FetchLike } from './api'

const rows = [
  { id: '1', created_at: '2026-11-20T10:00:00Z', name: 'Anita Rao', role: 'Product lead', company: 'Northwind Labs', project: 'Support triage assistant', rating: 5, body: 'Varun took a vague idea and had a working prototype in the first week. He explained trade-offs plainly, flagged risks early, and the thing is still running in production without babysitting.', linkedin: 'https://www.linkedin.com/in/example' },
  { id: '2', created_at: '2026-10-02T10:00:00Z', name: 'Tom Becker', role: 'Founder', company: 'Studio Becker', project: 'Shopify store and outreach', rating: 4, body: 'Quick, careful and easy to reach. We changed scope twice and he never made it awkward. ' + 'He also wrote down everything he built so the next person could pick it up. '.repeat(4), linkedin: '' },
  { id: '3', created_at: '2026-08-14T10:00:00Z', name: 'Meera S.', role: '', company: 'Raksh India', project: 'Event ticketing', rating: 5, body: 'Ran our events tech without fuss. Would work with him again.', linkedin: '' },
]

export const mockFetch: FetchLike = async (_url, init) =>
  init?.method === 'POST' ? new Response(null, { status: 201 }) : new Response(JSON.stringify(rows), { status: 200 })
