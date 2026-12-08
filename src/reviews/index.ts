/**
 * Peer review section (DOM). Everything from the API or the visitor goes in with textContent,
 * never innerHTML. Pure logic is in model.ts, network calls in api.ts.
 */
import { fetchReviews, readConfig, submitReview, type FetchLike, type ReviewsConfig } from './api'
import {
  LIMITS,
  aggregate,
  byline,
  isBot,
  needsFold,
  len,
  reviewLinkAttrs,
  reportsLabel,
  stars,
  starsLabel,
  toPayload,
  validate,
  type Review,
  type ReviewField,
  type ReviewInput,
} from './model'

export const SENT_KEY = 'peer-review-sent'

// Lets the review nudge open the form, even before the section has mounted (it mounts on scroll).
let openForm: (() => void) | null = null
let pendingOpen = false

/** Opens the review form (now, or as soon as it mounts) and focuses its first field. */
export function openReviewForm(): void {
  if (openForm) openForm()
  else pendingOpen = true
}

export interface MountOptions {
  /** Defaults to the Vite env values. `null` means not configured. */
  config?: ReviewsConfig | null
  fetch?: FetchLike
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  if (text !== undefined) n.textContent = text
  return n
}

function starSpan(rating: number, cls: string): HTMLSpanElement {
  const s = el('span', cls, stars(rating))
  s.setAttribute('role', 'img')
  s.setAttribute('aria-label', starsLabel(rating))
  return s
}

export function renderAggregate(host: HTMLElement, reviews: readonly Review[]): void {
  const a = aggregate(reviews)
  if (!a.count) {
    host.replaceChildren()
    host.hidden = true
    return
  }
  host.hidden = false
  const avg = el('span', 'reviews__avg', a.average)
  const rest = el('span', 'reviews__count', reportsLabel(a.count))
  host.replaceChildren(avg, starSpan(a.rounded, 'reviews__stars'), rest)
}

export function renderCard(r: Review): HTMLElement {
  const card = el('article', 'review')
  const head = el('div', 'review__head')
  head.append(starSpan(r.rating, 'review__stars'))
  if (r.createdAt) {
    const d = new Date(r.createdAt)
    const t = el('time', 'review__date', d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }))
    t.dateTime = r.createdAt
    head.append(t)
  }
  const quote = el('blockquote', 'review__quote')
  const body = el('p', 'review__body', r.body)
  quote.append(body)
  card.append(head, quote)
  if (needsFold(r.body)) {
    body.classList.add('is-folded')
    body.id = `review-${r.id.replace(/[^a-z0-9-]/gi, '')}`
    const more = el('button', 'review__more', 'more')
    more.type = 'button'
    more.setAttribute('aria-expanded', 'false')
    more.setAttribute('aria-controls', body.id)
    more.addEventListener('click', () => {
      const open = body.classList.toggle('is-folded') === false
      more.setAttribute('aria-expanded', String(open))
      more.textContent = open ? 'less' : 'more'
    })
    card.append(more)
  }
  const foot = el('footer', 'review__by')
  foot.append(el('b', 'review__name', r.name))
  const line = byline(r)
  if (line) foot.append(el('span', 'review__role', line))
  if (r.project) foot.append(el('span', 'review__project', `On: ${r.project}`))
  const link = import.meta.env.MODE !== 'upwork' && r.profile ? reviewLinkAttrs(r.profile) : null // inline test so the link code is dropped from dist/upwork
  if (link) {
    const a = el('a', 'review__link', 'LinkedIn ↗')
    a.href = link.href
    a.target = link.target
    a.rel = link.rel
    foot.append(a)
  }
  card.append(foot)
  return card
}

interface FormParts {
  form: HTMLFormElement
  fields: Record<ReviewField, HTMLElement>
  errors: Record<ReviewField, HTMLElement>
  radios: HTMLInputElement[]
  ratingSet: HTMLFieldSetElement
  submit: HTMLButtonElement
  note: HTMLElement
  honey: HTMLInputElement
}

function textField(
  form: HTMLElement,
  id: string,
  name: ReviewField,
  label: string,
  opts: { required?: boolean; max: number; hint?: string; type?: string; autocomplete?: string; placeholder?: string },
): { input: HTMLInputElement; error: HTMLElement } {
  const wrap = el('div', 'rform__field')
  const lab = el('label', 'rform__label', label + (opts.required ? ' *' : ''))
  lab.htmlFor = id
  const input = el('input', 'rform__input')
  input.id = id
  input.name = name
  input.type = opts.type ?? 'text'
  input.maxLength = opts.max
  if (opts.autocomplete) input.autocomplete = opts.autocomplete as AutoFill
  if (opts.placeholder) input.placeholder = opts.placeholder
  if (opts.required) input.required = true
  const error = el('p', 'rform__error')
  error.id = `${id}-err`
  error.hidden = true
  const described = [error.id]
  wrap.append(lab, input)
  if (opts.hint) {
    const hint = el('p', 'rform__hint', opts.hint)
    hint.id = `${id}-hint`
    described.unshift(hint.id)
    wrap.append(hint)
  }
  input.setAttribute('aria-describedby', described.join(' '))
  wrap.append(error)
  form.append(wrap)
  return { input, error }
}

function buildForm(): FormParts {
  const form = el('form', 'rform')
  form.noValidate = true
  form.id = 'review-form'
  form.setAttribute('aria-label', 'Write a report')
  const fields = {} as Record<ReviewField, HTMLElement>
  const errors = {} as Record<ReviewField, HTMLElement>

  const pair = el('div', 'rform__row')
  const name = textField(pair, 'rf-name', 'name', 'Name', { required: true, max: LIMITS.nameMax, autocomplete: 'name' })
  const role = textField(pair, 'rf-role', 'role', 'Role', { max: LIMITS.roleMax, autocomplete: 'organization-title' })
  const company = textField(pair, 'rf-company', 'company', 'Company', { max: LIMITS.companyMax, autocomplete: 'organization' })
  const project = textField(pair, 'rf-project', 'project', 'Project we worked on together', { required: true, max: LIMITS.projectMax })
  form.append(pair)
  fields.name = name.input
  fields.role = role.input
  fields.company = company.input
  fields.project = project.input
  errors.name = name.error
  errors.role = role.error
  errors.company = company.error
  errors.project = project.error

  // Rating: a radio group. Native radios give arrow-key and Tab behaviour for free.
  const set = el('fieldset', 'rform__rating')
  set.append(el('legend', 'rform__label', 'Rating *'))
  const stack = el('div', 'rform__stars')
  const radios: HTMLInputElement[] = []
  for (let i = 1; i <= 5; i++) {
    const r = el('input', 'visually-hidden')
    r.type = 'radio'
    r.name = 'rating'
    r.value = String(i)
    r.id = `rf-rating-${i}`
    r.setAttribute('aria-describedby', 'rf-rating-err')
    const l = el('label', 'rform__star', '★')
    l.htmlFor = r.id
    l.title = starsLabel(i)
    const sr = el('span', 'visually-hidden', starsLabel(i))
    l.append(sr)
    radios.push(r)
    stack.append(r, l)
  }
  const paint = () => {
    const v = Number(radios.find((r) => r.checked)?.value ?? 0)
    stack.querySelectorAll<HTMLLabelElement>('.rform__star').forEach((l, i) => l.classList.toggle('is-on', i < v))
  }
  stack.addEventListener('change', paint)
  stack.addEventListener('reportform-reset', paint)
  const ratingErr = el('p', 'rform__error')
  ratingErr.id = 'rf-rating-err'
  ratingErr.hidden = true
  set.append(stack, ratingErr)
  form.append(set)
  fields.rating = radios[0]
  errors.rating = ratingErr

  const bodyWrap = el('div', 'rform__field')
  const bl = el('label', 'rform__label', 'How was it working with Varun? *')
  bl.htmlFor = 'rf-body'
  const ta = el('textarea', 'rform__input rform__textarea')
  ta.id = 'rf-body'
  ta.name = 'body'
  ta.rows = 6
  ta.maxLength = LIMITS.bodyMax
  ta.required = true
  const count = el('p', 'rform__hint rform__count', `0 / ${LIMITS.bodyMax}`)
  count.id = 'rf-body-hint'
  const bodyErr = el('p', 'rform__error')
  bodyErr.id = 'rf-body-err'
  bodyErr.hidden = true
  ta.setAttribute('aria-describedby', 'rf-body-hint rf-body-err')
  ta.addEventListener('input', () => {
    count.textContent = `${len(ta.value)} / ${LIMITS.bodyMax}`
  })
  bodyWrap.append(bl, ta, count, bodyErr)
  form.append(bodyWrap)
  fields.body = ta
  errors.body = bodyErr

  const holder = el('div', 'rform__row')
  const li = textField(holder, 'rf-linkedin', 'linkedin', 'LinkedIn URL (optional)', {
    max: 300,
    type: 'url',
    autocomplete: 'off',
    placeholder: 'https://',
    hint: 'A profile link helps others trust the review.',
  })
  form.append(holder)
  fields.linkedin = li.input
  errors.linkedin = li.error

  // Honeypot: off screen, out of the tab order, ignored by assistive tech.
  const trap = el('div', 'rform__trap')
  trap.setAttribute('aria-hidden', 'true')
  const honey = el('input')
  honey.type = 'text'
  honey.name = 'website'
  honey.tabIndex = -1
  honey.autocomplete = 'off'
  trap.append(el('span', undefined, 'Leave this empty'), honey)
  form.append(trap)

  const actions = el('div', 'rform__actions')
  const submit = el('button', 'play-nn rform__submit', 'Send report')
  submit.type = 'submit'
  const note = el('p', 'rform__note')
  note.setAttribute('role', 'status')
  actions.append(submit, note)
  form.append(actions)
  return { form, fields, errors, radios, ratingSet: set, submit, note, honey }
}

function readInput(p: FormParts): ReviewInput {
  const v = (k: ReviewField) => (p.fields[k] as HTMLInputElement | HTMLTextAreaElement).value
  return {
    name: v('name'),
    role: v('role'),
    company: v('company'),
    project: v('project'),
    rating: p.radios.find((r) => r.checked)?.value ?? '',
    body: v('body'),
    linkedin: v('linkedin'),
    website: p.honey.value,
  }
}

function showErrors(p: FormParts, errs: Partial<Record<ReviewField, string>>): ReviewField | null {
  let first: ReviewField | null = null
  for (const k of Object.keys(p.errors) as ReviewField[]) {
    const msg = errs[k]
    p.errors[k].hidden = !msg
    p.errors[k].textContent = msg ?? ''
    if (k === 'rating') p.ratingSet.setAttribute('aria-invalid', msg ? 'true' : 'false')
    else p.fields[k].setAttribute('aria-invalid', msg ? 'true' : 'false')
    if (msg && !first) first = k
  }
  return first
}

export function mountReviews(host: HTMLElement, opts: MountOptions = {}): void {
  const cfg = opts.config !== undefined ? opts.config : readConfig({ VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY })
  const f: FetchLike = opts.fetch ?? ((u, i) => fetch(u, i))
  let storage: MountOptions['storage'] = null
  try {
    storage = opts.storage !== undefined ? opts.storage : localStorage
  } catch {
    storage = null // blocked storage: the flag is a nicety, not a need
  }

  const agg = el('p', 'reviews__agg')
  agg.hidden = true
  const status = el('p', 'reviews__status')
  status.setAttribute('role', 'status')
  const list = el('div', 'reviews__list')
  list.setAttribute('role', 'list')
  const write = el('div', 'reviews__write')
  host.replaceChildren(agg, status, list, write)

  if (!cfg) {
    // Not configured: empty approved area, no form, no network, no throw.
    status.textContent = 'Reviews open soon'
    return
  }

  const FORM = import.meta.env.MODE !== 'upwork' // the same test as reviewsMode(IS_UPWORK, true).form, inline so the form is dropped from dist/upwork
  const show = (reviews: Review[]) => {
    renderAggregate(agg, reviews)
    list.replaceChildren(
      ...reviews.map((r) => {
        const c = renderCard(r)
        c.setAttribute('role', 'listitem')
        return c
      }),
    )
    status.textContent = reviews.length ? '' : FORM ? 'No reports yet. Be the first.' : 'No reports yet.'
  }

  status.textContent = 'Loading reports…'
  host.setAttribute('aria-busy', 'true')
  fetchReviews(cfg, f)
    .then(show)
    .catch(() => {
      status.textContent = 'The reports could not be loaded just now. Please try again later.'
    })
    .finally(() => host.removeAttribute('aria-busy'))

  // Upwork build: approved reports only, read-only. The form code is unreachable there and is dropped.
  if (FORM) mountForm(write, cfg, f, storage)
}

function mountForm(write: HTMLElement, cfg: ReviewsConfig, f: FetchLike, storage: MountOptions['storage']): void {
  // The form, collapsed behind a button.
  const toggle = el('button', 'play-nn reviews__open', 'Write a report')
  toggle.type = 'button'
  toggle.setAttribute('data-track', 'write-review')
  toggle.setAttribute('aria-expanded', 'false')
  toggle.setAttribute('aria-controls', 'review-form')
  const parts = buildForm()
  parts.form.hidden = true
  const sentBefore = el('p', 'rform__hint reviews__sent')
  try {
    if (storage?.getItem(SENT_KEY)) sentBefore.textContent = "You've already sent a report from this browser. You're welcome to send another."
  } catch {
    // ignore
  }
  write.append(toggle, sentBefore, parts.form)
  toggle.addEventListener('click', () => {
    const open = parts.form.hidden
    parts.form.hidden = !open
    toggle.setAttribute('aria-expanded', String(open))
    if (open) (parts.fields.name as HTMLElement).focus()
  })
  openForm = () => {
    if (parts.form.hidden) toggle.click()
    else (parts.fields.name as HTMLElement).focus()
  }
  if (pendingOpen) {
    pendingOpen = false
    openForm()
  }

  let busy = false
  const succeed = () => {
    parts.form.reset()
    parts.form.querySelector('.rform__stars')?.dispatchEvent(new Event('reportform-reset'))
    const c = parts.form.querySelector('.rform__count')
    if (c) c.textContent = `0 / ${LIMITS.bodyMax}`
    showErrors(parts, {})
    announce(parts.note, 'Thanks. Your report is in review and will appear once approved.')
  }
  parts.form.addEventListener('submit', (ev) => {
    ev.preventDefault()
    if (busy) return
    const input = readInput(parts)
    if (isBot(input)) {
      succeed() // pretend, send nothing
      return
    }
    parts.note.textContent = ''
    const errs = validate(input)
    const first = showErrors(parts, errs)
    if (first) {
      announce(parts.note, 'Please fix the highlighted fields.')
      parts.fields[first].focus()
      return
    }
    busy = true
    parts.submit.setAttribute('aria-disabled', 'true')
    parts.submit.textContent = 'Sending…'
    parts.form.setAttribute('aria-busy', 'true')
    submitReview(cfg, toPayload(input), f)
      .then(() => {
        try {
          storage?.setItem(SENT_KEY, '1')
        } catch {
          // ignore
        }
        succeed()
      })
      .catch(() => {
        // Keep what they typed.
        announce(parts.note, "That didn't go through. Your text is still here, so please try again in a moment.")
      })
      .finally(() => {
        busy = false
        parts.submit.removeAttribute('aria-disabled')
        parts.submit.textContent = 'Send report'
        parts.form.removeAttribute('aria-busy')
      })
  })
}

/** Live-region update that is announced even when the text is the same as last time: clear first, set after. */
function announce(node: HTMLElement, message: string): void {
  node.textContent = ''
  setTimeout(() => {
    node.textContent = message
  }, 60)
}
