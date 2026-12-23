// Automated checks for the owner's DESIGN RULES (docs/DESIGN.md) that a machine can measure.
// Rules that need judgement (hierarchy, "AI-looking", copy voice) are reviewed by eye from screenshots.
// Run: npm run audit
import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const STATES = [
  'chat-empty', 'chat-choose-card', 'chat-currency', 'chat-priced', 'chat-rejected', 'chat-busy', 'chat-error',
  'history', 'history-empty',
  'result-good', 'result-overpriced', 'result-psa', 'result-cgc', 'result-suspicious', 'result-fair-ja-noimage',
]
const VIEWPORTS = { mobile: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } } as const

async function open(page: Page, state: string) {
  await page.goto(`/preview?state=${state}`, { waitUntil: 'networkidle' })
  await page.locator(`[data-preview-state="${state}"]`).waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(400)
}

/** Measurable rule violations on the current page. */
async function violations(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = []
    const visible = (el: Element) => {
      const r = (el as HTMLElement).getBoundingClientRect()
      const cs = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' &&
        !el.closest('[aria-hidden="true"]')
    }
    const short = (el: Element) => (el as HTMLElement).innerText?.trim().slice(0, 50) || el.tagName

    // Layout: never scroll sideways
    const sw = document.documentElement.scrollWidth
    if (sw > window.innerWidth + 1) out.push(`page scrolls sideways: scrollWidth ${sw} > ${window.innerWidth}`)

    // Layout: button labels on one line
    for (const b of document.querySelectorAll('button, [role="button"], a[href]')) {
      if (!visible(b)) continue
      const range = document.createRange()
      range.selectNodeContents(b)
      const tops = new Set(Array.from(range.getClientRects()).filter((r) => r.width > 1).map((r) => Math.round(r.top / 4)))
      // card-choice tiles hold an image plus a label: check only their text leaves
      const leaves = Array.from(b.querySelectorAll('span, strong, small')).filter((s) => s.children.length === 0 && visible(s))
      const wrapped = leaves.length
        ? leaves.some((s) => { const r2 = document.createRange(); r2.selectNodeContents(s); return new Set(Array.from(r2.getClientRects()).map((r) => Math.round(r.top / 4))).size > 1 })
        : tops.size > 1
      if (wrapped && !b.querySelector('img, [role="img"], canvas')) out.push(`button label wraps: "${short(b)}"`)
    }

    // Text: no emoji as icons / in UI copy (the user's own listing text is excluded)
    const emoji = /\p{Extended_Pictographic}/u
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement
      if (!el || !visible(el) || el.closest('[data-user-text]')) continue
      if (emoji.test(n.textContent ?? '')) out.push(`emoji in UI text: "${(n.textContent ?? '').trim().slice(0, 40)}"`)
    }

    // Text: no thin weights for small text
    for (const el of document.querySelectorAll('body *')) {
      if (!visible(el) || !Array.from(el.childNodes).some((c) => c.nodeType === 3 && c.textContent?.trim())) continue
      const cs = getComputedStyle(el)
      if (parseFloat(cs.fontSize) < 14 && Number(cs.fontWeight) < 400) out.push(`thin small text (${cs.fontWeight}): "${short(el)}"`)
    }

    // Text: prices use equal-width digits
    const money = /\b(MYR|AUD|USD|EUR|RM|A\$)\b|\d[\d,]*\.\d{2}\b/
    for (const el of document.querySelectorAll('body *')) {
      if (!visible(el) || el.closest('[data-user-text], blockquote, q, p')) continue
      const own = Array.from(el.childNodes).filter((c) => c.nodeType === 3).map((c) => c.textContent ?? '').join('')
      if (!/\d/.test(own) || !money.test(own)) continue
      if (!getComputedStyle(el).fontVariantNumeric.includes('tabular-nums')) out.push(`price without tabular digits: "${short(el)}"`)
    }
    // Colour: text contrast, WCAG AA (4.5:1, or 3:1 for large text). Disabled controls are exempt.
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const rgba = (css: string): [number, number, number, number] => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = '#000'
      ctx.fillStyle = css
      ctx.fillRect(0, 0, 1, 1)
      const d = ctx.getImageData(0, 0, 1, 1).data
      return [d[0], d[1], d[2], d[3] / 255]
    }
    const lum = ([r, g, b]: number[]) => {
      const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const bgOf = (el: Element): number[] => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const c = rgba(getComputedStyle(e).backgroundColor)
        if (c[3] > 0.5) return c
      }
      return rgba(getComputedStyle(document.body).backgroundColor)
    }
    const contrast = (fg: number[], bg: number[]) => {
      const mix = fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3]))
      const [a, b] = [lum(mix), lum(bg)].sort((x, y) => y - x)
      return (a + 0.05) / (b + 0.05)
    }
    const check = (el: Element, color: string, label: string) => {
      const cs = getComputedStyle(el)
      const size = parseFloat(cs.fontSize)
      const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700)
      const need = large ? 3 : 4.5
      const r = contrast(rgba(color), bgOf(el))
      if (r < need - 0.05) out.push(`low contrast ${r.toFixed(2)}:1 (needs ${need}): ${label}`)
    }
    for (const el of document.querySelectorAll('body *')) {
      if (!visible(el) || el.closest(':disabled, [aria-disabled="true"], .cs, canvas')) continue
      const own = Array.from(el.childNodes).some((c) => c.nodeType === 3 && c.textContent?.trim())
      if (own && getComputedStyle(el).opacity !== '0') check(el, getComputedStyle(el).color, `"${short(el)}"`)
      if ((el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') && (el as HTMLInputElement).placeholder) {
        check(el, getComputedStyle(el, '::placeholder').color, `placeholder "${(el as HTMLInputElement).placeholder.slice(0, 30)}"`)
      }
    }
    return out
  })
}

for (const state of STATES) {
  for (const [vp, viewport] of Object.entries(VIEWPORTS)) {
    for (const scheme of ['dark', 'light'] as const) {
      test(`${state} ${vp} ${scheme}: measurable design rules`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme })
        await page.setViewportSize(viewport)
        await open(page, state)
        expect(await violations(page)).toEqual([])
      })
    }
  }
}

test('keyboard focus ring is visible', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop)
  await open(page, 'chat-currency')
  const seen: string[] = []
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab')
    const ring = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return 'none'
      const cs = getComputedStyle(el)
      return cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 ? 'outline'
        : cs.boxShadow && cs.boxShadow !== 'none' ? 'shadow' : `NONE on ${el.tagName}.${el.className}`
    })
    seen.push(ring)
  }
  expect(seen.filter((s) => s.startsWith('NONE'))).toEqual([])
})

test('source: svh not vh, token colours only, no emoji in UI strings', () => {
  const files: string[] = []
  const walk = (d: string) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name)
      if (f.isDirectory()) walk(p)
      else if (/\.(css|tsx?)$/.test(f.name) && !/\.test\.tsx?$/.test(f.name)) files.push(p)
    }
  }
  walk(path.join(ROOT, 'src'))
  const problems: string[] = []
  for (const f of files) {
    const rel = path.relative(ROOT, f)
    const text = fs.readFileSync(f, 'utf8')
    if (f.endsWith('.css')) {
      if (/\dvh\b/.test(text)) problems.push(`${rel}: uses vh (use svh)`) // "100svh" doesn't match
      // raw colours outside the design system (tokens.css owns them; the 3D card's shader-side CSS is exempt)
      if (!rel.includes('styles/tokens.css') && !rel.includes('components/stage/') && !rel.endsWith('index.css')) {
        const raw = text.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\((?!var)/g)
        if (raw) problems.push(`${rel}: raw colour values (${[...new Set(raw)].slice(0, 4).join(', ')})`)
      }
    }
    if (/\.tsx$/.test(f) && !rel.includes('preview/fixtures')) {
      const m = text.match(/\p{Extended_Pictographic}/u)
      if (m) problems.push(`${rel}: emoji "${m[0]}" in source`)
    }
  }
  expect(problems).toEqual([])
})
