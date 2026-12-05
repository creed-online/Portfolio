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
 * Mirror the email and LinkedIn URL in the footer of index.html and links/index.html (what visitors without JS see).
 * `cv` is a path under public/ (resolved against the site base) or a full URL.
 */
export const CONTACT: ContactInfo = {
  email: 'varunkumarsaxena26@gmail.com',
  github: 'https://github.com/creed-online',
  linkedin: 'https://www.linkedin.com/in/varun-kumar-saxena-67a46b311/',
  cv: 'Resume.pdf',
}

/** Static portrait shown until (or instead of) the portrait module, relative to the site base. */
export const PORTRAIT_FALLBACK = 'portrait/portrait-infrared.webp'

export const DATA_URL = 'data/projects.embedded.json'
