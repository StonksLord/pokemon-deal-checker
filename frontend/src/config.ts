// The API base URL always comes from config (SPEC §12), never hardcoded in components.
const url = import.meta.env.VITE_API_BASE_URL as string | undefined

if (!url) {
  throw new Error('VITE_API_BASE_URL is not set. See frontend/.env.development.')
}

export const API_BASE_URL = url.replace(/\/$/, '')
