# Screenshot harness

`npm run shots` (from `frontend/`) runs `e2e/screenshots.spec.ts` with Playwright (Chromium).
It starts its own Vite dev server on port 5199 (it fails if that port is taken), opens every
state of the design preview page and writes full-page PNGs to:

```
frontend/screenshots/<state>--<viewport>--<scheme>.png
frontend/screenshots/<state>--<viewport>--dark--reduced-motion.png   (stage-image, result-good)
```

- viewports: `mobile` 390×844, `desktop` 1440×900
- schemes: `dark`, `light` (`prefers-color-scheme`)
- 14 states × 2 × 2 = 56 shots, plus 4 reduced-motion shots = 60 files

The folder is git-ignored. Card images come from `assets.tcgdex.net`, so you need a network connection.

## What each test also checks

Each state × viewport × scheme is its own test, so one broken state doesn't stop the rest.
A test fails if, while that state is shown:

- anything logs `console.error` or throws an uncaught error (`pageerror`), including failed image loads;
- the accessibility smoke check finds a button/link without an accessible name, a form field without
  a label, an `img` without `alt`/`aria-hidden`/`role`, a `role="img"` without a label, or a
  non-interactive element that looks clickable (inline `onclick`, or `cursor: pointer` on a
  div/span/li/p without a role or tabindex). This is best-effort, not a full audit.

One extra test checks that the `/preview` index lists exactly the states in the spec's `STATES`
list (keep it in sync with `PREVIEW_STATES` in `src/preview/PreviewPage.tsx`) and shows the
"Design preview: sample data, not live prices" banner.

## The preview page

- `http://localhost:5173/preview`: index of every state plus a gallery (sample data, never fetched).
- `http://localhost:5173/preview?state=<name>`: just that state, full page. Screenshots use this.

Useful flags: `npm run shots -- -g "stage-image"` (only matching tests), `npm run shots -- --headed`.
Failure traces and diffs go to `frontend/test-results/` (also git-ignored).
