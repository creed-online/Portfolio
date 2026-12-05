/** Site-wide constants. The editorial page tokens live in style.css. */

export interface ContactInfo {
  email: string
  github: string
  linkedin: string
  /** Path under public/ (e.g. 'cv.pdf') or a full URL. The footer omits the CV link while unset. */
  cv?: string
}

/**
 * Footer contact links (rendered by src/ui/contact.ts).
 * TODO(owner): these are PLACEHOLDERS. Replace each value with your real details, and mirror
 * the email and LinkedIn URL in the footer of index.html (what visitors without JS see).
 * TODO(owner): to add a CV, put it at public/cv.pdf and add `cv: 'cv.pdf'` here.
 */
export const CONTACT: ContactInfo = {
  email: 'hello@example.com', // TODO(owner): placeholder
  github: 'https://github.com/creed-online', // TODO(owner): confirm
  linkedin: 'https://www.linkedin.com/in/your-handle', // TODO(owner): placeholder
}

/** Static portrait shown until (or instead of) the portrait module, relative to the site base. */
export const PORTRAIT_FALLBACK = 'portrait/portrait-infrared.webp'

export const DATA_URL = 'data/projects.embedded.json'
