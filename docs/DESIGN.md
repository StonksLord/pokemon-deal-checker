# Design brief v2

Owner feedback on v1 (2026-12-23): **"I love the card display, it's super clean. The rest of the app
looks way too AI and generic."** The 3D card (`src/components/stage/`) stays. Everything around it is
rebuilt to the owner's rules below, using the v2 tokens in `src/styles/tokens.css`
(one warm-graphite neutral hue, one brass accent, solid surfaces, small radii, 4px spacing).

## Owner's design rules (verbatim)

Identity
- Use the project's design system for every colour, font and spacing value.
- Keep the background neutral with one accent colour. Card art brings the colour.
- Avoid purple/blue gradients, glowing blobs, glassy cards and emoji as icons.
- Don't put every element in the same rounded box with the same shadow.
- On a deal result, make the card image and verdict stand out most.

Layout
- Use as few alignment lines as possible. Line things up to shared edges.
- Keep button labels on one line.
- The page must never scroll sideways, including on a 390px wide phone.
- Size full-screen sections in svh, not vh, so mobile browser bars don't cut them off.
- Let hover and selected backgrounds extend past the text, so the text stays aligned.

Colour and depth
- Keep all neutral shades in the same hue family.
- Use eased gradients with several stops, so there are no harsh edges.
- On coloured backgrounds, tint shadows with that colour instead of using grey or black.
- When overlapping items fade, fade them as one group.

Text
- Don't use thin font weights for small text.
- Use slashed zeros in code and certificate numbers.
- Use equal-width digits for prices so they line up.
- Hang opening quote marks outside the text edge.
- Say urgency in words, not just colour: "Suspiciously cheap, check authenticity".
- Write like a collector, with no marketing fluff.

Motion and accessibility
- Animations should aim for 60 fps and never drop below 24.
- Only animate when it helps, and respect the reduced motion setting.
- Keep a visible focus ring for keyboard users.

Before publishing
- Add a page title, description, icon and link preview image.
- Design the empty, loading and error screens properly.
- Check every rule above on mobile and desktop, then list anything that fails.

---

# v1 brief (superseded where it conflicts with the rules above)

# Design brief: "Display case"

The owner found the first UI "meh: no different from a chatbot". Goal: the app should feel like
a collector's tool, with the card art as the star (SPEC §2), and look impressive.

## Concept
The app is a lit **display case**. When a deal is checked, the card rises into a spotlight as
a real 3D object, with a holographic foil sheen that follows the pointer (or phone tilt). Everything
else is quiet, precise and premium, like a museum label next to the exhibit: big tabular numbers,
a clear verdict, details on demand.

## Rules (non-negotiable, from SPEC)
- Mobile first at **390px**, then desktop. On desktop (≥1024px): two columns, with the conversation
  on the left and the **card stage** on the right (sticky). The binder will join later.
- Light and dark mode (follow `prefers-color-scheme`). **Dark is the hero look**; light must also be good.
- Touch targets ≥ 44px. Text contrast WCAG AA.
- Verdicts always show **text + icon**, never colour alone.
- Proper loading, empty and error states.
- `prefers-reduced-motion`: no auto-animation, no pointer-driven 3D motion; show a still, lit card.
- Respect iPhone safe areas (`env(safe-area-inset-*)`).
- No new runtime dependencies beyond `three` (already installed). No CSS frameworks, no web fonts
  from CDNs (privacy + iOS later). System font stack.
- Never show a number the backend didn't send. Components render API fields as-is.

## Visual language (tokens in `src/styles/tokens.css`)
- Background: near-black with a soft radial "spotlight" behind the card stage. Light mode: warm
  gallery white.
- Surfaces: subtle glass panels (translucent surface + 1px hairline border + soft shadow).
- Verdict colours (always paired with icon + label): good = green, fair = slate/neutral,
  suspicious = amber, overpriced = rose. Used as accents/glows, not big fills.
- Numbers: `font-variant-numeric: tabular-nums`, large and confident.
- Radius 16–24px. Motion 180–450ms, ease-out (`--ease-out`), with springy card entrances.

## Performance
- `three` is code-split (`React.lazy`) and only loaded when a card is shown.
- One WebGL canvas, devicePixelRatio capped at 2, everything disposed on unmount,
  render loop paused when off-screen or tab hidden.
- If WebGL is unavailable: CSS 3D tilt fallback with the same look.
- Card images come from `assets.tcgdex.net`, which sends `Access-Control-Allow-Origin: *`
  (checked 2026-12-23), so they can be WebGL textures (use `crossOrigin = "anonymous"`).

## Component contracts (keep these props; agents own their folders)
| Component | File | Owner |
|---|---|---|
| `CardStage({ imageUrl, name, setName, number, verdict?, size? })` | `src/components/stage/CardStage.tsx` | 3D agent |
| `ResultView({ result })` (result = `ChatResult`) | `src/components/result/ResultView.tsx` | Result agent |
| `ChatView(props: ChatViewProps)`: pure view, no fetching | `src/components/chat/ChatView.tsx` | Chat agent |
| `Chat` container (fetching, state) renders `ChatView` | `src/screens/Chat.tsx` | Chat agent |
| `/preview` page with every state, plus screenshot harness | `src/preview/*`, `e2e/*` | Preview agent |

Shared files (`src/styles/tokens.css`, `src/styles/base.css`, `src/api/*`, `src/preview/fixtures.ts`)
belong to the lead. Agents read them but don't edit them; request changes in their report.

## Graded slab (decision 28)

PSA results show the card inside a 3D slab that builds itself around it; other graders get the same clear case with no label. Code: `frontend/src/components/stage/slab3d.ts` (3D), `slabLabel.ts` (label text), `slabGeometry.ts` (shared measurements), `SlabThumb.tsx` (History thumbnails, on trial).

- **Look:** taken from the owner's reference photos in `docs/reference/psa/` (kept out of git) and close-ups of real labels. A clear shell with a bevelled edge; a light grey insert framing the card and the label pocket; a white label with an orange-red border (thin sides, thicker top and bottom) and regular-weight black capitals at normal width; a silver badge centred over the bottom border carrying the PSA logo. The logo is the owner-supplied file `frontend/public/slab/psa-logo.png`, kept out of git as PSA artwork; without it, a drawn stand-in (blue P and A, red S) is used. Label measurements live in `LABEL_SPEC` (`slabGeometry.ts`), and one drawing (`slabLabelCanvas.ts`) serves both the 3D and CSS slabs. No cert number, barcode or QR code (owner's request). Front only.
- **Proportions:** measured from straight-on photos. The slab is about 0.62 as wide as it is tall; the card sits low with even side and bottom margins; the label pocket runs across the top.
- **Label text:** built from our card data in PSA's layout, e.g. "2026 POKEMON ASC EN / MEGA DRAGONITE ex / MEGA ATTACK RARE" with "#271 / GEM MT / 10" on the right. Modern sets (2023 on) print the set code + EN (TCGdex `abbreviation.official`, e.g. PFL); older sets print the set name, though PSA's older wording ("2013 POKEMON B & W / CHARIZARD - HOLO / LEGENDARY TREASURES") can't be reproduced from our data. Card names are capitals except a lowercase "ex". Japanese cards: "P.M. JPN." + the printed set code; their names stay Japanese. Without the cert we can't know PSA's exact words, so small differences from a real slab are possible.
- **Grade words:** GEM MT (10) from the photos. MINT 9, NM-MT 8, NM 7, EX-MT 6, EX 5, VG-EX 4, VG 3, GOOD 2 and PR-FR 1 from secondary references (BaseballCardPedia, PreGradeCards, a search summary), because psacard.com refuses automated reading. Half grades and 1.5 weren't confirmed anywhere, so they show the number with no word rather than a guess.
- **Build (about 2.6 s after the card lands):** the insert grows out from behind the card; the label slides into its pocket; the shell closes from the camera, with its edges glowing while it moves; a soft press as it seals; light runs once round the edge; one sheen crosses the face. Every fresh graded result plays the full build, however many results came before: it's a reward, so it doesn't shrink with use like the rest of the reveal. Reopened checks show it finished. Reduced motion shows it finished and still. Without WebGL, a CSS slab with the same label fades in.
- **Glass:** the shell is almost invisible except at its edges and in one small glare spot, so the card stays vivid. No floor reflection under a slab.

## Card backs

The 3D card shows the real printed back while it flips in: English (blue swirl) or Japanese (gold border), chosen by the card's language in `cardBackUrl()` (`frontend/src/components/stage/cardMeta.ts`). The images are the owner's photos, cropped to the card edge, in `frontend/public/card-backs/` and kept out of git; without them, the drawn back stands in. Later: some vintage cards have different backs, and they'll be added in the same function, chosen by era.
