// Clipboard wrapper (SPEC §12): the browser's async clipboard now; Capacitor's plugin in Stage 7.
export const canReadClipboard = () =>
  typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function'

/** Returns the clipboard text, or null if the browser refuses (permission denied, insecure page). */
export async function readClipboard(): Promise<string | null> {
  if (!canReadClipboard()) return null
  try {
    return await navigator.clipboard.readText()
  } catch {
    return null
  }
}
