/** Site-wide constants. The editorial page tokens live in style.css. */
import { UPWORK_PROFILE } from './upwork'

export { UPWORK_PROFILE }

export interface ContactInfo {
  /** Left out of the Upwork build (Upwork forbids sharing contact details before a contract). */
  email?: string
  github: string
  /** Left out of the Upwork build. */
  linkedin?: string
  /** Upwork profile. When set, the footer and the Infotree lead with "Hire me on Upwork". */
  upwork?: string
  /** Path under public/ (e.g. 'cv.pdf') or a full URL. The footer omits the CV link while unset. */
  cv?: string
  /** Booking page for a 15-min intro call. Left out of the Upwork build (no off-platform calls). */
  call?: string
}

/**
 * Contact links for the main site, varunkumarsaxena.tech (rendered by src/ui/contact.ts).
 * Mirror the email and LinkedIn URL in the footer of index.html and links/index.html (what visitors without JS see).
 * `cv` is a path under public/ (resolved against the site base) or a full URL.
 */
export const CONTACT_FULL: ContactInfo = {
  email: 'varunkumarsaxena26@gmail.com',
  github: 'https://github.com/creed-online',
  linkedin: 'https://www.linkedin.com/in/varun-kumar-saxena-67a46b311/',
  cv: 'Resume.pdf',
  call: 'https://cal.com/varun-kumar-saxena-lpdbcx/15min',
}

/**
 * Contact links for the Upwork copy at /upwork/ (`vite build --mode upwork`): no email, phone or
 * LinkedIn, and a resume with those removed (public/Resume-upwork.pdf, made by
 * scripts/make_upwork_resume.py). The static HTML is cleaned by src/upwork.ts.
 */
export const CONTACT_UPWORK: ContactInfo = {
  github: 'https://github.com/creed-online',
  upwork: UPWORK_PROFILE,
  cv: 'Resume-upwork.pdf',
}

/** True in the Upwork build. A build-time constant, so the other branch is dropped from the bundle. */
export const IS_UPWORK = import.meta.env.MODE === 'upwork'

export const CONTACT: ContactInfo = IS_UPWORK ? CONTACT_UPWORK : CONTACT_FULL

/** Static portrait shown until (or instead of) the portrait module, relative to the site base. */
export const PORTRAIT_FALLBACK = 'portrait/portrait-infrared.webp'

export const DATA_URL = 'data/projects.embedded.json'

/**
 * GoatCounter site code (https://varunnn.goatcounter.com); empty turns analytics and the reader count off. Setup: docs/analytics.md.
 */
export const GOATCOUNTER = 'varunnn'

/** The masthead shows the reader count only from this many readers up. */
export const COUNTER_MIN = 1
