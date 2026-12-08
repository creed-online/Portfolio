import { describe, expect, it } from 'vitest'
import { NUDGE_DELAY_MS, NUDGE_SNOOZE_MS, readLastShown, shouldNudge, type NudgeState } from '../src/reviews/nudge'

const base: NudgeState = { upwork: false, configured: true, sent: false, lastShown: null, now: 1_800_000_000_000, reviewsInView: false }

describe('review nudge: when it appears', () => {
  it('waits 10 seconds', () => {
    expect(NUDGE_DELAY_MS).toBe(10_000)
  })
  it('shows to a first-time visitor', () => {
    expect(shouldNudge(base)).toBe(true)
  })
  it('never on the Upwork build, without Supabase, or after this browser sent a review', () => {
    expect(shouldNudge({ ...base, upwork: true })).toBe(false)
    expect(shouldNudge({ ...base, configured: false })).toBe(false)
    expect(shouldNudge({ ...base, sent: true })).toBe(false)
  })
  it('not while the reviews (or their form) are already on screen', () => {
    expect(shouldNudge({ ...base, reviewsInView: true })).toBe(false)
  })
  it('once per 30 days per browser', () => {
    expect(shouldNudge({ ...base, lastShown: base.now - 1000 })).toBe(false)
    expect(shouldNudge({ ...base, lastShown: base.now - NUDGE_SNOOZE_MS + 1 })).toBe(false)
    expect(shouldNudge({ ...base, lastShown: base.now - NUDGE_SNOOZE_MS })).toBe(true)
  })
  it('reads the stored time defensively', () => {
    expect(readLastShown(null)).toBe(null)
    expect(readLastShown('junk')).toBe(null)
    expect(readLastShown('-5')).toBe(null)
    expect(readLastShown('1700000000000')).toBe(1_700_000_000_000)
  })
})
