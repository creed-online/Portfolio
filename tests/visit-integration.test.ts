import { describe, expect, it } from 'vitest'
import { EVENT_EMBED, EVENT_FOCUS, embedDetail, focusDetail } from '../src/figure/you'
import { parseEmbed } from '../src/visit/journal'
import journalSrc from '../src/visit/journal.ts?raw'

describe('the poster journal hears Fig. 1', () => {
  it('listens to the event names the figure fires', () => {
    expect(journalSrc).toContain(`'${EVENT_EMBED}'`)
    expect(journalSrc).toContain(`'${EVENT_FOCUS}'`)
  })
  it('accepts the figure embed detail unchanged', () => {
    const d = embedDetail({
      query: 'I run a clinic and drown in paperwork',
      nearest: [{ id: 'raksh-india-portal', title: 'Raksh India portal', score: 0.54 }] as never,
      position: [0.1, -0.2, 0.3],
    })
    expect(parseEmbed(d)).toEqual({
      query: 'I run a clinic and drown in paperwork',
      nearest: [{ id: 'raksh-india-portal', title: 'Raksh India portal', score: 0.54 }],
      position: [0.1, -0.2, 0.3],
    })
    expect(focusDetail('azure')).toEqual({ id: 'azure' })
  })
})
