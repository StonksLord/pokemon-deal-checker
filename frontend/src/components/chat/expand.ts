// "Expand the same element": a recent card grows into the result's card using the View Transitions
// API. Falls back to an instant update where unsupported or when reduced motion is on.
import { flushSync } from 'react-dom'
import { prefersReducedMotion } from './motion'

let source: HTMLElement | null = null

/** Mark the element the next result should grow out of (e.g. a recent-card tile's image). */
export function expandFrom(el: HTMLElement | null) {
  source = el
}

type DocWithVT = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } }

/** Run a state update; if a source was marked, morph it into the result card. */
export function applyWithExpand(update: () => void) {
  const el = source
  source = null
  const doc = document as DocWithVT
  if (!el || !doc.startViewTransition || prefersReducedMotion()) {
    update()
    return
  }
  el.style.viewTransitionName = 'dc-expand-card'
  document.documentElement.dataset.expanding = ''
  const vt = doc.startViewTransition(() => {
    el.style.viewTransitionName = ''
    flushSync(update)
  })
  vt.finished.finally(() => delete document.documentElement.dataset.expanding)
}
