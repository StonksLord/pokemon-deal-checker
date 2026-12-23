// Frequency of use: the more results you've seen, the less the reveal animates.
// full (first 3) -> short (next 7) -> minimal (after 10). Counted on this device only.
import { storage } from '../../platform/storage'

export type Entrance = 'full' | 'short' | 'minimal' | 'none'

const KEY = 'results-seen'

/** Call once per freshly arrived result (not for reopened checks). */
export function nextEntrance(): Entrance {
  const seen = storage.get<number>(KEY, 0)
  storage.set(KEY, seen + 1)
  return seen < 3 ? 'full' : seen < 10 ? 'short' : 'minimal'
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
