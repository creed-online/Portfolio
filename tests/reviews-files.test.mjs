// Reads files from disk (the SQL, the workflow, the page, the DOM module), so it is an .mjs test.
import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkUpworkDir } from '../scripts/check-upwork.mjs'

const root = new URL('../', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n')
const sql = read('supabase/reviews.sql')
const code = sql.replace(/--.*$/gm, '') // comments out

describe('supabase/reviews.sql', () => {
  it('enables row level security', () => expect(code).toMatch(/alter table public\.reviews enable row level security/i))
  it('lets anon insert only pending rows', () => {
    const m = code.match(/create policy[^;]*for insert[^;]*to anon[^;]*with check \(approved = false\)/is)
    expect(m).not.toBeNull()
  })
  it('exposes only approved rows, without the approved column', () => {
    const view = code.match(/create or replace view public\.reviews_public[\s\S]*?;/i)?.[0] ?? ''
    expect(view).toMatch(/where approved = true/i)
    expect(view.split(/\bfrom\b/i)[0]).not.toMatch(/\bapproved\b/)
    expect(code).toMatch(/grant select on public\.reviews_public to anon/i)
  })
  it('gives anon no select policy, update or delete on the table', () => {
    expect(code).not.toMatch(/grant[^;]*\b(update|delete|all)\b[^;]*to[^;]*anon/i)
    expect(code).not.toMatch(/grant[^;]*select[^;]*on public\.reviews\s+to/i)
    expect(code).not.toMatch(/for (select|update|delete|all)/i)
    expect(code).toMatch(/revoke all on public\.reviews from anon/i)
  })
  it('only grants insert on visitor columns (not approved)', () => {
    const g = code.match(/grant insert \(([^)]*)\) on public\.reviews to anon/i)
    expect(g).not.toBeNull()
    expect(g[1]).not.toMatch(/approved|id|created_at/)
  })
  it('has CHECK constraints for every field and approved not null default false', () => {
    for (const c of ['name_len', 'role_len', 'company_len', 'project_len', 'rating_range', 'body_len', 'linkedin_fmt']) expect(code).toContain(`reviews_${c}`)
    expect(code).toMatch(/approved\s+boolean not null default false/i)
    expect(code).toContain('^https://([a-z]{2,3}\\.)?linkedin\\.com/')
    expect(code).toMatch(/between 20 and 1200/)
  })
  it('has the anti-flood trigger (20 pending per hour)', () => {
    expect(code).toMatch(/create trigger reviews_flood_guard\s+before insert/i)
    expect(code).toMatch(/> 20/)
    expect(code).toMatch(/interval '1 hour'/)
  })
})

describe('deploy workflow', () => {
  const yml = read('.github/workflows/deploy.yml')
  it('passes the Supabase values as repository variables, not secrets', () => {
    expect(yml).toContain('VITE_SUPABASE_URL: ${{ vars.SUPABASE_URL }}')
    expect(yml).toContain('VITE_SUPABASE_ANON_KEY: ${{ vars.SUPABASE_ANON_KEY }}')
    expect(yml).not.toMatch(/secrets\./i)
  })
  it('sets them on the build step', () => {
    expect(yml).toMatch(/- run: pnpm build\n\s+env:\n\s+#[^\n]*\n\s+VITE_SUPABASE_URL/)
  })
})

describe('no keys in source', () => {
  const walk = (d) =>
    readdirSync(d).flatMap((n) => {
      const p = join(d, n)
      return statSync(p).isDirectory() ? walk(p) : [p]
    })
  it('has no JWT or service key literals under src/ or supabase/', () => {
    for (const dir of ['src/reviews', 'supabase']) {
      for (const f of walk(new URL(dir, root).pathname.replace(/^\/([A-Za-z]:)/, '$1').replace(/%20/g, ' '))) {
        const t = readFileSync(f, 'utf8')
        expect(t, f).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\./)
        expect(t, f).not.toMatch(/sb_secret_/)
      }
    }
  })
})

describe('DOM module', () => {
  const ui = read('src/reviews/index.ts')
  it('never uses innerHTML or insertAdjacentHTML', () => {
    const noComments = ui.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
    expect(noComments).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/)
  })
  it('returns before building the form when not configured', () => {
    const i = ui.indexOf('if (!cfg)')
    expect(i).toBeGreaterThan(0)
    expect(ui.slice(i, i + 250)).toContain('Reviews open soon')
    expect(ui.slice(i, i + 250)).toContain('return')
    expect(i).toBeLessThan(ui.indexOf('buildForm()', i))
  })
  it('has the honeypot, rating legend, busy guard, state messages', () => {
    expect(ui).toContain('honey.tabIndex = -1')
    expect(ui).toContain("honey.autocomplete = 'off'")
    expect(ui).toContain("'Rating *'")
    expect(ui).toContain("aria-disabled")
    expect(ui).toContain('if (busy) return')
    expect(ui).toContain('No reports yet. Be the first.')
    expect(ui).toContain('Thanks. Your report is in review and will appear once approved.')
    expect(ui).toContain("You've already sent a report")
    expect(ui).toContain('Write a report')
  })
  it('the mock is only imported behind import.meta.env.DEV', () => {
    const main = read('src/main.ts')
    expect(main).toMatch(/if \(import\.meta\.env\.DEV &&[^\n]*\) \{\n[\s\S]{0,200}?import\('\.\/reviews\/mock'\)/)
    expect(main.match(/reviews\/mock/g)).toHaveLength(1)
  })
})

describe('page', () => {
  const html = read('index.html')
  it('puts Peer review before the footer, after the Infotree', () => {
    const r = html.indexOf('id="reviews"')
    expect(r).toBeGreaterThan(html.indexOf('id="infotree"'))
    expect(r).toBeLessThan(html.indexOf('id="contact"'))
    expect(html).toContain('Reviewed, <i>in the field.</i>')
  })
  it('keeps section and div tags balanced', () => {
    for (const tag of ['section', 'div', 'main']) {
      const open = html.match(new RegExp(`<${tag}[\\s>]`, 'g'))?.length ?? 0
      expect(html.match(new RegExp(`</${tag}>`, 'g'))?.length ?? 0).toBe(open)
    }
  })
})

describe('accessibility wiring', () => {
  const ui = read('src/reviews/index.ts')
  it('marks the rating group invalid and re-announces repeated messages', () => {
    expect(ui).toContain("p.ratingSet.setAttribute('aria-invalid'")
    expect(ui).toMatch(/function announce[\s\S]*?node\.textContent = ''[\s\S]*?setTimeout/)
    expect(ui).not.toMatch(/parts\.note\.textContent = '[^']/)
  })
  it('counts the live character count in code points', () => {
    expect(ui).toContain('len(ta.value)')
  })
})

describe('Upwork build', () => {
  it('compiles the LinkedIn code out behind an inline build-mode test', () => {
    const model = read('src/reviews/model.ts')
    const ui = read('src/reviews/index.ts')
    expect(model).not.toMatch(/linked'\s*\+/)
    expect(model).toContain("const LINKS = import.meta.env.MODE !== 'upwork'")
    expect(ui).toContain("const FORM = import.meta.env.MODE !== 'upwork'")
    expect(ui).toContain('if (FORM) mountForm')
    // Not exported, so the bundler can drop them from the Upwork chunk.
    expect(ui).not.toMatch(/export function (buildForm|showErrors|announce)/)
  })
  it('check-upwork fails a reviews chunk that mentions LinkedIn, and passes a clean one', () => {
    const make = (js) => {
      const dir = mkdtempSync(join(tmpdir(), 'upwork-'))
      mkdirSync(join(dir, 'assets'))
      writeFileSync(join(dir, 'Resume-upwork.pdf'), '%PDF')
      writeFileSync(join(dir, 'assets', 'reviews-abc.js'), js)
      return checkUpworkDir(dir)
    }
    expect(make('console.log("LinkedIn")').some((p) => p.includes('reviews chunk'))).toBe(true)
    expect(make('console.log("x")')).toEqual([])
  })
})

describe('supabase/README.md', () => {
  const md = read('supabase/README.md')
  it('has the operating notes and key guidance', () => {
    expect(md).toMatch(/global/i)
    expect(md).toMatch(/delete/i)
    expect(md).toContain('security_definer_view')
    expect(md).toMatch(/CHECK constraints/)
    expect(md).toMatch(/publishable/i)
    expect(md).toMatch(/service_role/)
  })
})
