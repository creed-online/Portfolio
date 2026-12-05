/** The page-wide "jump to search" shortcut: `/` or Ctrl/Cmd+K. Pure. */

export interface ShortcutKey {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
}

export interface ActiveLike {
  tagName: string
  isContentEditable?: boolean
  closest?: (selector: string) => unknown
}

export function isEditable(el: ActiveLike | null): boolean {
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true
}

/**
 * Whether a keydown should jump to the Fig. 1 search. Never while typing in another field or
 * inside a modal dialog. In the search field itself `/` types a slash, Ctrl/Cmd+K still counts.
 */
export function isSearchShortcut(e: ShortcutKey, active: ActiveLike | null, search: unknown): boolean {
  const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey
  const cmdK = e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.altKey
  if (!slash && !cmdK) return false
  if (active && typeof active.closest === 'function' && active.closest('[aria-modal="true"]')) return false
  if (active && search && active === search) return cmdK
  return !isEditable(active)
}
