// Dev check (not part of CI): embed item texts with transformers.js, as the browser does, and
// compare against the vectors stored in public/data/projects.embedded.json (made by embed.py).
// Run: node scripts/check-browser-embeddings.mjs [fp32|q8] [count]
// Downloads the model once (cached by transformers.js).
import { readFileSync } from 'node:fs'
import { pipeline } from '@huggingface/transformers'

const dtype = process.argv[2] ?? 'q8'
const count = Number(process.argv[3] ?? 6)
const data = JSON.parse(readFileSync(new URL('../public/data/projects.embedded.json', import.meta.url), 'utf8'))
// Same text as scripts/embed.py build_text.
const text = (it) => [it.title, it.summary, it.description, (it.tags ?? []).join(', ')].map((s) => (s ?? '').trim()).filter(Boolean).join('. ')
const cosine = (a, b) => {
  let d = 0, x = 0, y = 0
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i] }
  return d / Math.sqrt(x * y)
}

const extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { dtype })
const items = data.items.slice(0, count)
const sims = []
for (const it of items) {
  const out = await extractor(text(it), { pooling: 'mean', normalize: true })
  const s = cosine(Array.from(out.data), it.embedding)
  sims.push(s)
  console.log(`${dtype}  ${it.id.padEnd(14)} cosine vs stored = ${s.toFixed(4)}`)
}
console.log(`${dtype}  min ${Math.min(...sims).toFixed(4)}  mean ${(sims.reduce((a, b) => a + b, 0) / sims.length).toFixed(4)}  (${sims.length} items)`)
