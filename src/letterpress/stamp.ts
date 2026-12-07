/** Wording of the impression stamped into the paper by the footer's Copy button. */
export function stampText(ok: boolean): string {
  return ok ? 'Copied' : 'Not copied'
}

/** How long the impression stays before it is removed (the CSS fade runs inside this). */
export const STAMP_MS = 2600
