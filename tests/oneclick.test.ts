import { describe, expect, it } from 'vitest'
import rawText from '../public/data/projects.embedded.json?raw'
import { linkKind, projectUrl, urlHost } from '../src/data/links'
import { validateEmbeddedData } from '../src/data/projects'
import { searchState } from '../src/figure/styles'
import { launchHint, launchTarget, parseLaunch, PLAY_TARGET } from '../src/latent/launch'
import { panelLaunchLabel } from '../src/ui/panel'
import { anchorBeside, clampPreview, figLetter, PREVIEW_MARGIN, PREVIEW_OFFSET } from '../src/ui/preview'
import { isEditable, isSearchShortcut } from '../src/ui/shortcut'

const links = (demo: string, github: string) => ({ links: { demo, github } })

describe('projectUrl / linkKind / urlHost', () => {
  it('prefers the live demo, then the repo, else null', () => {
    expect(projectUrl(links('https://argoes.app', 'https://github.com/x/y'))).toBe('https://argoes.app')
    expect(projectUrl(links('', 'https://github.com/x/y'))).toBe('https://github.com/x/y')
    expect(projectUrl(links('', ''))).toBeNull()
  })
  it('names the kind of link', () => {
    expect(linkKind(links('https://a.b', 'https://github.com/x/y'))).toBe('live')
    expect(linkKind(links('', 'https://github.com/x/y'))).toBe('repo')
    expect(linkKind(links('', ''))).toBeNull()
  })
  it('reduces a URL to its host', () => {
    expect(urlHost('https://argoes.app')).toBe('argoes.app')
    expect(urlHost('https://www.hireturant.com/jobs?x=1')).toBe('hireturant.com')
    expect(urlHost('https://github.com/creed-online/spok1')).toBe('github.com')
    expect(urlHost('not a url')).toBe('not a url')
  })
  it('has a URL for every shipped project and none for skills and tools', () => {
    const data = validateEmbeddedData(JSON.parse(rawText))
    for (const it of data.items) {
      if (it.kind === 'project') expect(projectUrl(it)).toMatch(/^https:\/\//)
      else expect(projectUrl(it)).toBeNull()
    }
  })
})

describe('clampPreview', () => {
  const W = 280
  const H = 210
  it('sits to the lower right of the cursor when there is room', () => {
    expect(clampPreview(100, 100, W, H, 1440, 900)).toEqual({ x: 100 + PREVIEW_OFFSET, y: 100 + PREVIEW_OFFSET })
  })
  it('flips left and up near the right and bottom edges', () => {
    const b = clampPreview(1400, 880, W, H, 1440, 900)
    expect(b.x).toBe(1400 - PREVIEW_OFFSET - W)
    expect(b.y).toBe(880 - PREVIEW_OFFSET - H)
  })
  it('always stays inside the viewport', () => {
    for (const [px, py] of [
      [0, 0],
      [5, 895],
      [1439, 2],
      [200, 450],
      [300, 120],
    ]) {
      const b = clampPreview(px, py, W, H, 400, 500)
      expect(b.x).toBeGreaterThanOrEqual(PREVIEW_MARGIN)
      expect(b.y).toBeGreaterThanOrEqual(PREVIEW_MARGIN)
      expect(b.x + W).toBeLessThanOrEqual(400 - PREVIEW_MARGIN)
      expect(b.y + H).toBeLessThanOrEqual(500 - PREVIEW_MARGIN)
    }
  })
  it('pins to the margin when the viewport is smaller than the card', () => {
    expect(clampPreview(50, 50, W, H, 200, 150)).toEqual({ x: PREVIEW_MARGIN, y: PREVIEW_MARGIN })
  })
  it('anchors beside a focused row, centred on it and clamped', () => {
    const row = { left: 64, top: 400, width: 1300, height: 90 }
    const b = anchorBeside(row, W, H, 1440, 900)
    expect(b.y).toBe(400 + 45 - H / 2)
    expect(b.x).toBeGreaterThan(64)
    expect(b.x + W).toBeLessThanOrEqual(1440 - PREVIEW_MARGIN)
    expect(anchorBeside({ left: 0, top: 880, width: 300, height: 60 }, W, H, 390, 900).y).toBe(900 - H - PREVIEW_MARGIN)
  })
  it('letters figure captions 1a, 1b, …', () => {
    expect([0, 1, 4].map(figLetter)).toEqual(['1a', '1b', '1e'])
  })
})

describe('parseLaunch', () => {
  it('strips a leading "open " in any case', () => {
    expect(parseLaunch('open argoes')).toEqual({ query: 'argoes', explicitOpen: true, play: false })
    expect(parseLaunch('  OPEN   Spok1 ')).toEqual({ query: 'Spok1', explicitOpen: true, play: false })
    expect(parseLaunch('Open arg')).toEqual({ query: 'arg', explicitOpen: true, play: false })
  })
  it('leaves other queries alone', () => {
    expect(parseLaunch('argoes')).toEqual({ query: 'argoes', explicitOpen: false, play: false })
    expect(parseLaunch('open')).toEqual({ query: 'open', explicitOpen: false, play: false })
    expect(parseLaunch('opensource')).toEqual({ query: 'opensource', explicitOpen: false, play: false })
    expect(parseLaunch('')).toEqual({ query: '', explicitOpen: false, play: false })
  })
})

describe('launchTarget / launchHint', () => {
  const items = [
    { id: 'argoes', kind: 'project', ...links('https://argoes.app', 'https://github.com/a/b') },
    { id: 'spok1', kind: 'project', ...links('', 'https://github.com/creed-online/spok1') },
    { id: 'draft', kind: 'project', ...links('', '') },
    { id: 'rag', kind: 'skill', ...links('', '') },
  ]
  it('opens the best project with a URL', () => {
    expect(launchTarget({ best: 'argoes' }, items)).toEqual({ kind: 'open', url: 'https://argoes.app' })
    expect(launchTarget({ best: 'spok1' }, items)).toEqual({ kind: 'open', url: 'https://github.com/creed-online/spok1' })
  })
  it('turns to skills, tools and link-less projects', () => {
    expect(launchTarget({ best: 'rag' }, items)).toEqual({ kind: 'focus', id: 'rag' })
    expect(launchTarget({ best: 'draft' }, items)).toEqual({ kind: 'focus', id: 'draft' })
  })
  it('does nothing without a match', () => {
    expect(launchTarget({ best: null }, items)).toBeNull()
    expect(launchTarget({ best: 'missing' }, items)).toBeNull()
  })
  it('words the hint', () => {
    expect(launchHint({ kind: 'open', url: 'https://argoes.app' })).toBe('open argoes.app')
    expect(launchHint({ kind: 'focus', id: 'rag' })).toBe('show in figure')
    expect(launchHint(null)).toBe('')
  })
  it('"open arg" launches ARGOES on the shipped data', () => {
    const data = validateEmbeddedData(JSON.parse(rawText))
    const state = searchState(parseLaunch('open arg').query, data.items)
    const target = launchTarget(state, data.items)
    expect(target).toEqual({ kind: 'open', url: 'https://argoes.app' })
    expect(launchHint(target)).toBe('open argoes.app')
  })
})

describe('search shortcut', () => {
  const key = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}) => ({
    key: k,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    ...mods,
  })
  const body = { tagName: 'BODY', closest: () => null }
  const other = { tagName: 'INPUT', closest: () => null }
  const search = { tagName: 'INPUT', closest: () => null }
  const inDialog = { tagName: 'BUTTON', closest: (s: string) => (s.includes('aria-modal') ? {} : null) }

  it('fires on / and Ctrl/Cmd+K', () => {
    expect(isSearchShortcut(key('/'), body, search)).toBe(true)
    expect(isSearchShortcut(key('k', { ctrlKey: true }), body, search)).toBe(true)
    expect(isSearchShortcut(key('K', { metaKey: true }), body, search)).toBe(true)
    expect(isSearchShortcut(key('/'), null, null)).toBe(true)
  })
  it('ignores other keys and modified slashes', () => {
    expect(isSearchShortcut(key('k'), body, search)).toBe(false)
    expect(isSearchShortcut(key('/', { ctrlKey: true }), body, search)).toBe(false)
    expect(isSearchShortcut(key('k', { ctrlKey: true, altKey: true }), body, search)).toBe(false)
  })
  it('never fires while typing in another field or inside a dialog', () => {
    expect(isSearchShortcut(key('/'), other, search)).toBe(false)
    expect(isSearchShortcut(key('k', { ctrlKey: true }), other, search)).toBe(false)
    expect(isSearchShortcut(key('/'), { tagName: 'TEXTAREA' }, search)).toBe(false)
    expect(isSearchShortcut(key('/'), { tagName: 'DIV', isContentEditable: true }, search)).toBe(false)
    expect(isSearchShortcut(key('/'), inDialog, search)).toBe(false)
  })
  it('in the search field, / types a slash and Ctrl+K still counts', () => {
    expect(isSearchShortcut(key('/'), search, search)).toBe(false)
    expect(isSearchShortcut(key('k', { ctrlKey: true }), search, search)).toBe(true)
  })
  it('knows editable elements', () => {
    expect(isEditable({ tagName: 'SELECT' })).toBe(true)
    expect(isEditable({ tagName: 'A' })).toBe(false)
    expect(isEditable(null)).toBe(false)
  })
})

describe('panelLaunchLabel', () => {
  it('names the prominent panel link', () => {
    expect(panelLaunchLabel('live')).toBe('Open live ↗')
    expect(panelLaunchLabel('repo')).toBe('View repo ↗')
    expect(panelLaunchLabel(null)).toBe('')
  })
})

describe('play command', () => {
  it('parses "play" and "> play" in any case, with spaces', () => {
    for (const q of ['play', '> play', '>play', '  PLAY ', '> Play']) expect(parseLaunch(q).play, q).toBe(true)
  })

  it('does not treat other queries as play', () => {
    for (const q of ['player', 'play argoes', 'open play', '>> play', '', 'replay']) expect(parseLaunch(q).play, q).toBe(false)
  })

  it('hints the game', () => {
    expect(launchHint(PLAY_TARGET)).toBe('play nearest neighbour')
  })
})
