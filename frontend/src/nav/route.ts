// Decision 27: pages with real addresses, no router library. `/` checks a deal, `/history` lists past
// checks, `/checks/:id` shows one. Back/forward work through the browser's own history.
import { useSyncExternalStore } from 'react'

export type Route = { name: 'check' } | { name: 'history' } | { name: 'checkId'; id: number } | { name: 'other'; path: string }

export function parseRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/') return { name: 'check' }
  if (path === '/history') return { name: 'history' }
  const m = /^\/checks\/(\d+)$/.exec(path)
  if (m) return { name: 'checkId', id: Number(m[1]) }
  return { name: 'other', path }
}

export const checkPath = (id: number) => `/checks/${id}`

const listeners = new Set<() => void>()
function emit() {
  listeners.forEach((l) => l())
}

/** Go to a page. `replace` swaps the current history entry (used when a page settles on its address). */
export function navigate(to: string, { replace = false } = {}) {
  if (to === window.location.pathname) return
  if (replace) window.history.replaceState(null, '', to)
  else window.history.pushState(null, '', to)
  emit()
}

function subscribe(l: () => void) {
  listeners.add(l)
  window.addEventListener('popstate', l)
  return () => {
    listeners.delete(l)
    window.removeEventListener('popstate', l)
  }
}

/** The current pathname, re-rendering on navigate() and on back/forward. */
export function usePath() {
  return useSyncExternalStore(subscribe, () => window.location.pathname)
}

/** For <a href> links: plain clicks navigate in-app; new-tab clicks (cmd/ctrl/middle) behave normally. */
export function onLinkClick(e: React.MouseEvent<HTMLAnchorElement>, to: string) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  navigate(to)
}
