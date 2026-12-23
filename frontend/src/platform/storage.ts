// Small key-value storage wrapper (SPEC §12): the browser uses localStorage; the iOS app (Stage 7)
// can swap in Capacitor Preferences without touching components. Failures are silent (private mode).
const PREFIX = 'deal-checker:'

export const storage = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = window.localStorage.getItem(PREFIX + key)
      return raw === null ? fallback : (JSON.parse(raw) as T)
    } catch {
      return fallback
    }
  },
  set(key: string, value: unknown): void {
    try {
      window.localStorage.setItem(PREFIX + key, JSON.stringify(value))
    } catch {
      /* storage full or unavailable: ticks just won't persist */
    }
  },
}
