// Screenshot harness + cheap bug detectors for the /preview design page (see e2e/README.md).
// One test per state × viewport × colour scheme, so one failing state doesn't stop the rest.
import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Keep in sync with PREVIEW_STATES in src/preview/PreviewPage.tsx (the "index lists" test checks it).
const STATES = [
  'chat-empty',
  'chat-choose-card',
  'chat-currency',
  'chat-priced',
  'chat-rejected',
  'chat-busy',
  'flow-reveal',
  'flow-answer',
  'chat-error',
  'history',
  'history-empty',
  'result-good',
  'result-overpriced',
  'result-psa',
  'result-cgc',
  'result-psa-reopened',
  'result-suspicious',
  'result-fair-ja-noimage',
  'stage-image',
  'stage-placeholder',
  'stage-sm-grid',
] as const

const REDUCED_MOTION_STATES = ['stage-image', 'result-good'] as const

const VIEWPORTS = {
  mobile: { width: 390, height: 844 },
  desktop: { width: 1440, height: 900 },
} as const

const SCHEMES = ['dark', 'light'] as const

const SHOTS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'screenshots')

/** Collects console.error and uncaught page errors from the moment it's attached. */
function collectErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()} (${msg.location().url})`)
  })
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  return errors
}

async function openState(page: Page, state: string) {
  await page.goto(`/preview?state=${state}`, { waitUntil: 'networkidle' })
  await expect(page.locator(`[data-preview-state="${state}"]`)).toBeVisible()
  // Fonts and every image settled (loaded or failed), then let WebGL scenes render a few frames.
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      Array.from(document.images).map((img) =>
        img.complete ? null : new Promise((r) => { img.addEventListener('load', r); img.addEventListener('error', r) }),
      ),
    )
  })
  const hasCanvas = (await page.locator('canvas').count()) > 0
  await page.waitForTimeout(hasCanvas ? 1500 : 300)
  await page.waitForLoadState('networkidle')
}

/** Best-effort accessibility smoke check via DOM queries (no extra dependencies). */
async function a11yProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = []
    const describe = (el: Element) => {
      const html = el.outerHTML
      return html.length > 160 ? `${html.slice(0, 160)}…` : html
    }
    const hidden = (el: Element) => el.closest('[aria-hidden="true"]') !== null
    const nameOf = (el: Element): string => {
      const label = el.getAttribute('aria-label')?.trim()
      if (label) return label
      const by = el.getAttribute('aria-labelledby')
      if (by) {
        const text = by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim()
        if (text) return text
      }
      const text = (el as HTMLElement).innerText?.trim() || el.textContent?.trim()
      if (text) return text
      const imgAlt = Array.from(el.querySelectorAll('img[alt], [role="img"][aria-label]'))
        .map((i) => i.getAttribute('alt') || i.getAttribute('aria-label') || '')
        .join(' ').trim()
      if (imgAlt) return imgAlt
      if ('labels' in el) {
        const labels = Array.from((el as HTMLInputElement).labels ?? []).map((l) => l.textContent ?? '').join(' ').trim()
        if (labels) return labels
      }
      return el.getAttribute('title')?.trim() || el.getAttribute('placeholder')?.trim() || ''
    }

    for (const el of document.querySelectorAll('button, [role="button"], a[href]')) {
      if (!hidden(el) && !nameOf(el)) problems.push(`control without an accessible name: ${describe(el)}`)
    }
    for (const el of document.querySelectorAll('input:not([type="hidden"]), textarea, select')) {
      if (!hidden(el) && !nameOf(el)) problems.push(`form field without a label: ${describe(el)}`)
    }
    for (const img of document.querySelectorAll('img')) {
      if (!img.hasAttribute('alt') && !hidden(img) && !img.hasAttribute('role')) {
        problems.push(`img without alt, aria-hidden or role: ${describe(img)}`)
      }
    }
    for (const el of document.querySelectorAll('[role="img"]')) {
      if (!hidden(el) && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')) {
        problems.push(`role="img" without aria-label: ${describe(el)}`)
      }
    }
    // Click handlers on non-interactive elements: inline onclick attributes, or a pointer cursor
    // on a div/span/li that has no role and no tabindex and isn't inside a real control.
    const interactive = 'button, a[href], input, select, textarea, label, summary, [role], [tabindex]'
    for (const el of document.querySelectorAll('div, span, li, p, section, article, img')) {
      if (hidden(el) || el.closest(interactive)) continue
      const inlineClick = el.hasAttribute('onclick')
      const pointer = getComputedStyle(el).cursor === 'pointer'
      if (inlineClick || pointer) problems.push(`clickable non-interactive element (use a button): ${describe(el)}`)
    }
    return problems
  })
}

test('index lists every state and is marked as sample data', async ({ page }) => {
  const errors = collectErrors(page)
  await page.goto('/preview', { waitUntil: 'networkidle' })
  await expect(page.getByText('Design preview: sample data, not live prices')).toBeVisible()
  const solo = await page.locator('a.pv-solo-link').evaluateAll((as) =>
    as.map((a) => new URL((a as HTMLAnchorElement).href).searchParams.get('state')),
  )
  expect(solo).toEqual([...STATES])
  expect(errors).toEqual([])
})

for (const state of STATES) {
  for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
    for (const scheme of SCHEMES) {
      test.describe(`${state} ${viewportName} ${scheme}`, () => {
        test.use({ viewport, colorScheme: scheme })

        test('screenshot, no errors, a11y smoke', async ({ page }) => {
          const errors = collectErrors(page)
          await openState(page, state)
          await page.screenshot({ path: path.join(SHOTS_DIR, `${state}--${viewportName}--${scheme}.png`), fullPage: true })
          expect(errors, 'console.error / pageerror during this state').toEqual([])
          expect(await a11yProblems(page), 'accessibility smoke check').toEqual([])
        })
      })
    }
  }
}

for (const state of REDUCED_MOTION_STATES) {
  for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
    test.describe(`${state} ${viewportName} dark reduced-motion`, () => {
      test.use({ viewport, colorScheme: 'dark', reducedMotion: 'reduce' })

      test('screenshot, no errors', async ({ page }) => {
        const errors = collectErrors(page)
        await openState(page, state)
        await page.screenshot({
          path: path.join(SHOTS_DIR, `${state}--${viewportName}--dark--reduced-motion.png`),
          fullPage: true,
        })
        expect(errors, 'console.error / pageerror during this state').toEqual([])
      })
    })
  }
}
