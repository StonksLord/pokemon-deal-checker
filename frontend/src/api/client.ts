import { API_BASE_URL } from '../config'
import type {
  CardSearchResult,
  CheckList,
  DealCheck,
  PriceCheckRequest,
  PriceCheckResult,
  SealedSearchResult,
} from './types'

export class ApiError extends Error {}

/** Thrown when the user pressed Stop (F10); not an error to show. */
export class StoppedError extends Error {}

// Turn FastAPI validation errors into sentences that name the field.
const FIELD_HINTS: Record<string, string> = {
  tcgdex_id: 'TCGdex card ID: use the ID format, e.g. me02-125 (set ID, a dash, then the card number). Not the card name.',
  tcgplayer_id: 'TCGplayer product ID: digits only, e.g. 704143.',
  asking_price: 'Asking price: a number like 130 or 130.50, with no currency sign.',
  shipping: 'Shipping: a number like 15 or 15.50, with no currency sign.',
  extra_fees: 'Extra fees: a number like 5 or 5.50, with no currency sign.',
  grade: 'Grade: 1 to 10, with .5 allowed (e.g. 9.5).',
  quantity: 'Quantity: a whole number from 1 to 100.',
}

type Detail = { loc?: (string | number)[]; msg?: string }

export function describe422(detail: unknown): string {
  if (!Array.isArray(detail)) return ''
  return (detail as Detail[])
    .map((d) => {
      const field = String(d.loc?.[d.loc.length - 1] ?? '')
      return FIELD_HINTS[field] ?? (d.msg ?? '').replace(/^Value error, /, '')
    })
    .filter(Boolean)
    .join(' ')
}

export async function postPriceCheck(body: PriceCheckRequest): Promise<PriceCheckResult> {
  let resp: Response
  try {
    resp = await fetch(`${API_BASE_URL}/api/v1/price-check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new ApiError("Couldn't reach the price checker. Check your connection, then try again.")
  }
  if (resp.status === 422) {
    const data = await resp.json().catch(() => null)
    throw new ApiError(`Please check the form. ${describe422(data?.detail) || 'Some input is invalid.'}`)
  }
  if (!resp.ok) throw new ApiError(`The price checker hit a problem (error ${resp.status}). Try again in a moment.`)
  return (await resp.json()) as PriceCheckResult
}

async function getSearch<T>(path: string, q: string, language: 'en' | 'ja'): Promise<T> {
  const params = new URLSearchParams({ q, language })
  let resp: Response
  try {
    resp = await fetch(`${API_BASE_URL}${path}?${params}`)
  } catch {
    throw new ApiError("Couldn't reach the price checker. Check your connection, then try again.")
  }
  if (resp.status === 422) throw new ApiError('Type at least 2 characters.')
  if (!resp.ok) throw new ApiError(`The price checker hit a problem (error ${resp.status}). Try again in a moment.`)
  return (await resp.json()) as T
}

export const searchCards = (q: string, language: 'en' | 'ja') =>
  getSearch<CardSearchResult>('/api/v1/cards/search', q, language)

export const searchSealed = (q: string, language: 'en' | 'ja') =>
  getSearch<SealedSearchResult>('/api/v1/sealed/search', q, language)


async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let resp: Response
  try {
    resp = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    })
  } catch (e) {
    if (init?.signal?.aborted) throw new StoppedError('stopped', { cause: e })
    throw new ApiError("Couldn't reach the price checker. Check your connection, then try again.")
  }
  if (!resp.ok) {
    const data = await resp.json().catch(() => null)
    const detail = typeof data?.detail === 'string' ? data.detail : null
    throw new ApiError(detail ?? `The price checker hit a problem (error ${resp.status}). Try again in a moment.`)
  }
  return (await resp.json()) as T
}

export const startCheck = (text: string, signal?: AbortSignal) =>
  call<DealCheck>('/api/v1/checks', { method: 'POST', body: JSON.stringify({ text }), signal })

export const answerCheck = (id: number, value: string, signal?: AbortSignal) =>
  call<DealCheck>(`/api/v1/checks/${id}/answer`, { method: 'POST', body: JSON.stringify({ value }), signal })

export const changeAnswer = (id: number, field: string, signal?: AbortSignal) =>
  call<DealCheck>(`/api/v1/checks/${id}/change`, { method: 'POST', body: JSON.stringify({ field }), signal })

export const getCheck = (id: number) => call<DealCheck>(`/api/v1/checks/${id}`)

/** The AI explanation for a priced check, requested after the numbers are already shown (2A). */
export const explainCheck = (id: number) => call<DealCheck>(`/api/v1/checks/${id}/explain`, { method: 'POST' })

export const listChecks = () => call<CheckList>('/api/v1/checks')
