// Renders the link-preview image and the Apple touch icon with Playwright's Chromium.
// Run: cd frontend && node scripts/og/render.mjs
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const pub = path.resolve(here, '../../public')
const browser = await chromium.launch()
const og = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await og.goto('file://' + path.join(here, 'og.html'))
await og.screenshot({ path: path.join(pub, 'og.png') })
const icon = await browser.newPage({ viewport: { width: 180, height: 180 } })
const svg = fs.readFileSync(path.join(pub, 'favicon.svg'), 'utf8').replace('<svg ', '<svg width="180" height="180" ')
await icon.setContent(`<body style="margin:0;background:#1c1b19">${svg}</body>`)
await icon.screenshot({ path: path.join(pub, 'apple-touch-icon.png') })
await browser.close()
console.log('wrote public/og.png and public/apple-touch-icon.png')
