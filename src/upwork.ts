/**
 * The Upwork copy of the site (`vite build --mode upwork`, served at /upwork/).
 *
 * Upwork's Terms of Service forbid sharing contact details (email, phone, social profiles, contact
 * forms) before a contract starts. This copy is the only link used on Upwork, so it carries no
 * contact details: the footer and the /links button say "Hire me on Upwork", the resume has the
 * email, phone and LinkedIn removed, and search engines are asked not to index it.
 *
 * Runs in Node (vite.config.ts and scripts/check-upwork.mjs), so it must not import browser code.
 */

/** The Upwork profile: the only way to reach me from the Upwork copy. */
export const UPWORK_PROFILE = 'https://www.upwork.com/freelancers/~014df12f77dbd475a8'

/** Files in public/ that are not copied into the Upwork build (the full resume has my phone number). */
export const UPWORK_SKIP_PUBLIC: readonly string[] = ['Resume.pdf']

/**
 * Text that must never appear anywhere in the Upwork build: email addresses (any domain), mailto/tel
 * links, my phone number written any way, and social or chat links a client could reach me on.
 * Keep in sync with PATTERNS in scripts/check-upwork.mjs (a test checks they match).
 */
export const FORBIDDEN_IN_UPWORK: readonly RegExp[] = [
  /mailto:[a-z0-9]/i,
  /tel:\+?\d/i,
  /[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}/i,
  /varunkumarsaxena26/i,
  /9\D{0,2}5\D{0,2}7\D{0,2}1\D{0,2}7\D{0,2}8\D{0,2}8\D{0,2}0\D{0,2}0\D{0,2}2/,
  /linkedin\.com|lnkd\.in/i,
  /(?<![a-z0-9.-])(x|twitter)\.com\//i,
  /instagram\.com|facebook\.com|fb\.me\//i,
  /wa\.me\/|api\.whatsapp\.com|chat\.whatsapp\.com/i,
  /(?<![a-z0-9.-])t\.me\/|telegram\.me/i,
  /calendly\.com|cal\.com\//i,
]

/** Returns the forbidden patterns found in `text` (empty when it is clean). */
export function findContactDetails(text: string): string[] {
  return FORBIDDEN_IN_UPWORK.filter((re) => re.test(text)).map((re) => re.source)
}

const NOINDEX = '<meta name="robots" content="noindex" />'

/**
 * Rewrites one HTML page for the Upwork build:
 * - the footer's email link becomes "Hire me on Upwork", and the LinkedIn link is removed;
 * - the /links page's "Email me" button becomes "Hire me on Upwork";
 * - a robots noindex tag is added (the main site stays the one search engines list).
 * Throws if any contact detail is left, so a new one added to the HTML fails the build.
 */
export function upworkHtml(html: string, upworkUrl: string): string {
  let out = html
  // index.html footer: the email list item (with its mailto) -> Upwork.
  out = out.replace(
    /<li>\s*<a class="contact__email" data-contact="email"[\s\S]*?<\/li>/,
    `<li><a class="contact__email" data-contact="upwork" href="${upworkUrl}" target="_blank" rel="noopener noreferrer"><span data-contact-text>Hire me on Upwork</span> →</a></li>`,
  )
  // index.html: the booking call to action and the footer's call link (no off-platform calls on Upwork).
  out = out.replace(/\s*<!-- Booking call to action[^>]*-->\s*<aside class="book" data-book[\s\S]*?<\/aside>/, '')
  out = out.replace(/<li>\s*<a class="contact__call" data-contact="call"[\s\S]*?<\/li>\s*/, '')
  out = out.replace(/<li class="masthead__book-item">[\s\S]*?<\/li>\s*/, '')
  // index.html footer: drop the LinkedIn list item.
  out = out.replace(/<li>\s*<a data-contact="linkedin"[\s\S]*?<\/li>\s*/, '')
  // links/index.html: the big "Email me" button -> Upwork.
  out = out.replace(
    /<a class="lk__cta" data-links-email href="mailto:[^"]*">[\s\S]*?<\/a>/,
    `<a class="lk__cta" data-links-email href="${upworkUrl}" target="_blank" rel="noopener noreferrer">\n        <span><span aria-hidden="true">● </span>Hire me on Upwork</span><span aria-hidden="true">→</span>\n      </a>`,
  )
  // Comments may mention the email address or how the footer mirrors it.
  out = out.replace(/<!--[\s\S]*?-->/g, (c) => (findContactDetails(c).length ? '' : c))
  // A canonical link next to noindex sends mixed signals, and both it and og:url lead to the main
  // site (which has my email): drop the canonical, point og:url at the Upwork copy.
  out = out.replace(/\s*<link rel="canonical"[^>]*>/i, '')
  out = out.replace(
    /(<meta property="og:url" content="https:\/\/varunkumarsaxena\.tech\/)(?!upwork\/)/i,
    '$1upwork/',
  )
  if (!out.includes('name="robots"')) out = out.replace(/<head>/i, `<head>\n    ${NOINDEX}`)
  const left = findContactDetails(out)
  if (left.length) throw new Error(`Upwork build: contact details left in the HTML (${left.join(', ')})`)
  return out
}
