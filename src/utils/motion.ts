/** True when the visitor asked the OS to reduce motion. Safe outside the browser. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false
}

/** True for touch-first devices or narrow viewports. */
export function isMobileLike(): boolean {
  if (typeof window === 'undefined') return false
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  return coarse || window.innerWidth < 768
}
