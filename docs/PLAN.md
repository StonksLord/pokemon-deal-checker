# Deal Checker: Stage 0 Plan

Working name: **Deal Checker** (placeholder). Full requirements: `docs/SPEC.md`.

## 1. Decisions log

| # | Question | Decision | Date |
|---|---|---|---|
| 1 | OpenAI model | `gpt-6-luna` for every step, set in config. If an evaluation shows it can't cope, upgrade that step only. | 2026-12-23 |
| 2 | Budget | OpenAI about US$4–5 a month. Price data $0 (free tiers only) unless Stage 1 shows we need more. | 2026-12-23 |
| 3 | Login | ~~Invite code plus password, with bearer tokens~~ Superseded by decision 11 | 2026-12-23 |
| 4 | Hosting | Deferred to Stage 6 | 2026-12-23 |
| 5 | Binder visibility | ~~Private only for v1~~ Superseded by decision 11 | 2026-12-23 |
| 6 | Name and style | Placeholder name. Clean, neutral gallery style where the card art provides the colour. Frontend polish comes later. | 2026-12-23 |
| 7 | Tooling | `uv` for Python (uv 0.14.0 installed via Homebrew), `npm` for Node | 2026-12-23 |
| 9 | Plan approval | Stage 0 plan approved | 2026-12-23 |
| 8 | Lead price source for English singles | TCGdex → TCGplayer `marketPrice` (see decision 14) | 2026-12-23 |
| 10 | PriceCharting | Not used in the app (its licence forbids showing its data to other users). It is the owner's **benchmark**: our prices are compared against the PriceCharting website by hand. Personal project with no release plans. | 2026-12-23 |
| 11 | Users | **Single user: only the owner.** All friends and multi-user features removed. The login design and the PriceCharting decision are being reconsidered as a result. | 2026-12-23 |
| 12 | Login (single user) | One password, set from the command line and stored as an argon2 hash. Short-lived access token plus rotating refresh token, sent as a bearer token, so it works in both the browser and Capacitor. | 2026-12-23 |
| 13 | PriceCharting in the app? | Decide with data: compare the free sources with PriceCharting's prices for the test items at the end of Stage 1. If the free sources are off, especially for PSA 10, add PriceCharting behind `PriceProvider`. A single-user app fits its "internal use only" licence (owner's reading, not legal advice). | 2026-12-23 |
| 13b | PriceCharting subscription | **Not subscribing.** The API costs US$50 a month, about 10x the AI budget. The free sources were within ~4% of PriceCharting for EN raw and liquid graded cards. PriceCharting remains the owner's manual benchmark. | 2026-12-23 |
| 14 | Price source per product type (Stage 1 result) | **EN raw:** TCGdex → TCGplayer `marketPrice` (fallback: PPT `prices.market`). **Graded:** PPT `ebay.salesByGrade.<grade>.smartMarketPrice`. Never `averagePrice` (all-time, +72% in testing). Confidence comes from PPT's confidence rating and sales volume. **Sealed:** PPT `unopenedPrice`. **JA raw:** TCGdex → Cardmarket `avg`, always marked low confidence ("Japanese prices vary a lot between sources"). PPT calls always use `tcgPlayerId` or `limit=1`, because billing is on `limit`. | 2026-12-23 |
| 15 | Missing card images | Card-shaped placeholder showing name, set and number. The weekly catalogue refresh fills in images when TCGdex adds them. No Google or TCGplayer images. (Recent JA Mega-era sets have 0 images on TCGdex as of 2026-12-23.) | 2026-12-23 |
| 16 | Stage 1 | Complete | 2026-12-23 |
| 17 | Stage 2 test form | A bare page in a new Vite + React frontend. The API base URL comes from config. | 2026-12-23 |
| 18 | Confidence rules (starting point) | **Low:** JA raw; PPT confidence low; grade sells less than once a week; price over 7 days old; condition "not sure". **Medium:** PPT confidence medium; price 2–7 days old. **High:** everything else. | 2026-12-23 |
| 19 | Very old cached prices | Over 30 days old: "I can't price this one", explaining that the stored price is too old. | 2026-12-23 |
| 20 | Shipping currency | Assumed to be the asking price's currency. Ask the user if the listing shows otherwise. | 2026-12-23 |
| 21 | Limitations policy | The only hard constraint is **no paid API subscriptions**. Data limitations are stated openly to the user (in results and in this file), never worked around with guesses or grey-area sources. | 2026-12-23 |
| 22 | Card lookup (pulled forward from Stage 3) | Find cards by the printed code (`CRI EN 116/086` → set by `abbreviation.official`, then card number, checking the /total against the set's official count) or by name plus optional rarity abbreviation and number. Deterministic, with no AI. The user taps to confirm. The rarity shorthand lives in `config/rarity_abbreviations.toml`; ambiguous ones (UR, SR) are left unmapped. JA codes use the set ID (e.g. `M2`); JA names must be in Japanese. | 2026-12-23 |
| 23 | Sealed lookup by name | PPT `/sealed-products?search=` with `limit` = `ppt_sealed_search_limit` (10), so each new search costs 10 credits. Searches are cached 24h, and each returned product is cached under its own ID, so the price check after picking is free. Shorthand (ETB, BB, UPC, SPC) is expanded from `config/sealed_abbreviations.toml`. When more products match than are returned, the user is told to add words. Sealed items show a placeholder (no licensed images). | 2026-12-23 |
| 24 | Stage 2 | Complete, approved by owner. Sealed search limit stays at 10 (default; owner didn't choose another option). | 2026-12-23 |
| 25 | Stage 3 answers | OpenAI key added. Eval listings come as screenshots in `eval/screenshots/` (git-ignored, since they show sellers' details); Claude transcribes the text into `eval/listings.csv`. Facebook links are not fetched (login wall; SPEC §9: no bypassing). Test form kept at `/test`; chat becomes the main screen. | 2026-12-23 |
| 26 | JA English set names | PPT `/sets?language=japanese` (3 pages, 3 credits, cached 7 days) maps English names like "M2: Inferno X" to codes that match TCGdex JA set IDs (119 of 442 sets). **PPT's JA set list ends at Dec 2025** (no M3, M4, M5, M6, M6a), so for newer sets the app asks for the code on the card. | 2026-12-23 |
| 27 | Navigation (after critique round 2) | Split the one page into pages: **Check** (`/`: box, Paste, examples for the first checks, Good deals shelf), **History** (`/history`: Recent shelf, full list by day, AI budget) and **a check** (`/checks/:id`, two columns, back button works). Left sidebar on desktop, bottom tab bar on phones. Tabs only for what works today (Check, History); Binder and Wishlist get tabs when built. Replaces the history rail and drawer. | 2026-12-23 |
| 28 | Graded slab display | PSA results: a 3D PSA-style slab (clear shell, grey insert, red-bordered label) builds itself around the card. Label text is built from our card data in PSA's style (year + set, name, variety, #, grade words, grade); no cert number, barcode or QR, and exact PSA wording isn't guaranteed. Other graders get the same plastic case and animation without a label. Front only. Slabs also show as small thumbnails in History (on trial; revert to plain cards if it looks bad). Update (same day): label remeasured from the owner's close-ups (set code + EN for 2023+ sets, lowercase "ex", regular-weight text, orange-red border, silver badge over the bottom border); the owner supplied the PSA logo, which is used from a local file kept out of git, with a drawn stand-in if missing. Reference photos are the owner's, kept out of git (`docs/reference/`). | 2026-12-23 |
| 29 | Bare "$" currency | The owner's listings are mostly Australian, so a bare "$" reads as AUD. It's shown in the chat as an answered question ("The listing says “$”. Reading it as AUD.") with a Change button; changing it asks properly and doesn't re-apply the default. Written markers still decide (RM → MYR, A$ → AUD), and US$ stays unsupported. Setting: `BARE_DOLLAR_CURRENCY` (AUD, MYR, or empty to always ask). | 2026-12-23 |
| 30 | Japanese cards from English names | TCGdex names Japanese cards in Japanese, so an English name ("mega charizard x ex japanese inferno x") found nothing without a card number. The Pokémon's Japanese name now comes from PokéAPI's species-names data file (`pokemon_species_names.csv` from its GitHub repository; BSD licence; one ~400 KB download, cached a week; no calls to its live API. Its docs page was unreachable on 2026-12-23, so no fair-use terms were confirmed and the static file is used instead). The app searches TCGdex's Japanese cards by that name, narrowed to the named set, and always shows them for the owner to tap. No Pokémon name found: nothing is guessed and the chat asks for the number. | 2026-12-23 |

Model facts were checked on developers.openai.com on 2026-12-23. `gpt-6-luna` costs $0.10 per 1M input tokens, $0.01 per 1M cached input tokens and $0.50 per 1M output tokens. It supports image input and structured outputs. It is a reasoning model, and reasoning tokens are billed as output. Re-check before Stage 3.

### Usage limits that follow from the budget (stored in config, tunable)

- **App-wide AI spending limit:** US$0.15 a day. That is about $4.50 a month at most.
- **Cost logging:** each AI call logs its model, token counts and estimated cost. The daily limit is enforced from that log.

## 2. Architecture

```
React + Vite SPA (static)          FastAPI backend (/api/v1, JSON)
  screens/  components/             api/        routers, auth dependency
  api/client.ts  (base URL from     services/   check flow orchestration
    VITE_API_BASE_URL)              ai/         OpenAI client, strict schemas, prompts
  platform/  camera, files,         matching/   catalogue search → candidates
    storage, share wrappers         providers/  PriceProvider + FxProvider implementations
        |                           core/       verdict.py, money.py  (pure, no I/O)
        |  Authorization: Bearer    db/         SQLAlchemy models, Alembic
        +-------------------------> security/   passwords, tokens, URL fetch guard, image sanitiser
```

### Check flow (one "deal check" is one short conversation)

1. **Input.** Text, an image or a link comes in. Images are sanitised first: the format is checked, the image is resized and EXIF/GPS data is stripped. Links are fetched through an SSRF-guarded fetcher.
2. **`ai.extract`.** A strict JSON schema produces `ExtractedDeal`, and Pydantic validates it before anything else uses it.
3. **`matching.find_candidates`.** Searches the catalogue for matching cards or products. If there are 0 candidates, or more than 1, the app asks a follow-up question with images.
4. **Follow-ups.** The app checks each required field in turn (card, currency, price, language, condition) and returns one `Question` with tappable `choices` for the first one that is missing.
5. **`PriceProvider.get_price(item, condition, grade)`.** Returns a `PriceQuote`: the amount, currency, source, source update time, whether the price is condition-specific, and whether it came from a stale cache.
6. **`FxProvider.get_rate(from, to)`.** Gets the exchange rate.
7. **`core.verdict.evaluate(...)`.** A pure function that returns `Verdict`: label, deal %, totals and confidence.
8. **`ai.explain(verdict_facts)`.** The model gets only the computed facts and returns a short explanation plus a checklist. A guard rejects any explanation that contains a number not in the facts and falls back to a template.
9. **Result card.** Every number in the card is rendered from backend fields, never from model text.

### Key design choices

- **Money handling.** All money is `Decimal`. SQLite has no real decimal type, and SQLAlchemy's `Numeric` on SQLite goes through float. So a custom `DecimalString` column type stores money as text on SQLite and maps to `NUMERIC` on Postgres.
- **Rounding.** The cutoffs are compared against the unrounded deal %. Values are rounded only for display: 2 decimal places for money and 1 for the percentage.
- **Verdict cutoffs** live in `backend/config/verdict.toml`, along with the confidence rules.
- **Treating input as untrusted.** Listing text, images and pages are passed to the model as data inside delimited fields, never as instructions. The model has no tools, so it cannot take actions. Its output is only schema data.
- **Auth.** Passwords are hashed with argon2. On login, the server issues a short-lived access token (15 minutes) and a long-lived refresh token (30 days, rotated on each use). Only the refresh token's hash is stored in the database.
  - **Browser:** the access token is kept in memory and the refresh token in `localStorage`, behind `platform/storage.ts`.
  - **iOS:** the same wrapper uses the Keychain instead.
  - **Cross-origin requests:** no cookies are used, so CSRF and third-party cookie issues don't apply. CORS allows only the configured origins, including `capacitor://localhost` in Stage 7.
- **Access control.** Every route except login requires a valid token (decision 12).

### Proposed cache times (to be confirmed with real data in Stage 1)

| Data | Time to live | Reason |
|---|---|---|
| Catalogue: sets, cards, images | 7 days | Rarely changes |
| Raw prices from TCGdex | 24 hours | The sources update about daily |
| Pokemon Price Tracker prices | 24 hours | Saves credits (100 a day on the free plan) |
| Exchange rates from Frankfurter | Until the next published rate, about 24 hours | Rates are daily |

- If a refresh fails, we serve the stale cached value and show its age.
- If there is no cached value at all, the app says "I can't price this one."

## 3. Database tables (first draft)

### Accounts
- **`users`:** id, username (unique), password_hash, default_currency (`MYR` or `AUD`), is_admin, created_at
- **`refresh_tokens`:** id, user_id, token_hash, expires_at, revoked_at, replaced_by, created_at

### Catalogue and price data
- **`catalog_sets`:** id, name, language, series, total_cards, release_date, logo_url, fetched_at
- **`catalog_items`:** id, kind (`card` or `sealed`), set_id, name, number, language, rarity, image_base_url, fetched_at. This is our own internal ID.
- **`item_variants`:** id, item_id, variant (`normal`, `holo`, `reverse`, `1st_ed` and so on). Each printing gets its own row.
- **`source_id_map`:** id, variant_id, source (`tcgdex`, `ppt`, `tcgplayer`, `cardmarket`), source_id, confidence (`verified` or `auto`), notes. It is unique on (source, source_id, variant_id), and nothing is matched on name alone.
- **`price_cache`:** id, source, source_id, variant, condition (nullable), grade_company (nullable), grade (nullable), currency, amount, is_condition_specific, source_updated_at, fetched_at, raw_json
- **`fx_rates`:** base, quote, rate, rate_date, fetched_at

### Deal checks
- **`deal_checks`:** id, user_id, input_type, status (`awaiting_answer`, `priced`, `unpriceable` or `rejected_bundle`), extracted_json, chosen_variant_id, deal_currency, asking_price, shipping, extra_fees, quantity, condition_used, assumed_nm, market_price_source_ccy, market_price_deal_ccy, fx_rate, price_source, price_updated_at, deal_pct, verdict, confidence, confidence_reason, explanation, created_at
- **`check_messages`:** id, check_id, role (`user`, `assistant` or `question`), text, choices_json, answer_value, created_at
- **`ai_usage_log`:** id, user_id, check_id, step (`extract` or `explain`), model, input_tokens, cached_tokens, output_tokens, reasoning_tokens, est_cost_usd, created_at

### Collection
- **`collection_items`:** id, user_id, variant_id, condition, grade_company, grade, cert_number, price_paid, paid_currency, acquired_on, notes, source_check_id, image_path (only if you chose to save the photo), created_at
- **`wishlist_items`:** id, user_id, variant_id, target_price, target_currency, notes, created_at
- **`tracked_sets`:** user_id, set_id. These are the sets whose missing cards appear greyed out in your binder.

## 4. Folder structure

```
pokemon-deal-checker/
├── CLAUDE.md
├── .gitignore
├── docs/
│   ├── SPEC.md            requirements (source of truth)
│   ├── PLAN.md            this file and the decisions log
│   └── stage1-sources.md  (Stage 1) what each API really returned
├── backend/
│   ├── pyproject.toml     uv-managed
│   ├── .env.example
│   ├── alembic/
│   ├── config/verdict.toml
│   ├── app/
│   │   ├── main.py  config.py
│   │   ├── api/  services/  ai/  matching/  providers/  core/  db/  security/
│   ├── scripts/           Stage 1 probe scripts
│   └── tests/
│       ├── unit/  integration/
│       └── fixtures/      LABELLED test fixtures only
├── frontend/
│   ├── package.json  vite.config.ts
│   ├── src/
│   │   ├── api/           typed client, base URL from env
│   │   ├── platform/      camera.ts files.ts storage.ts share.ts
│   │   ├── screens/       Chat Binder CardDetail Wishlist Settings
│   │   └── components/
│   └── tests/             Vitest, plus Playwright in e2e/
└── eval/                  (Stage 3+) listings and expected answers
```

## 5. Known data limitations (shown to the user, not worked around)

| Limitation | How the app handles it |
|---|---|
| No source has condition-specific raw prices (NM, LP and so on) | The result says the price is a general or NM market price. No invented condition discounts. |
| Japanese raw prices disagree a lot between sources | Cardmarket average, always low confidence with the reason stated |
| Recent JA sets have no images on TCGdex | Card-shaped placeholder. Fills in when TCGdex adds images. |
| No licensed source of sealed product images | Placeholder showing the product name |
| JA cards can't be found by English name; English set names only map for JA sets released up to Dec 2025 | Ask for the code at the bottom of the card |
| A sealed search with only a set name can match more products than are returned (e.g. 23 for "Phantasmal Flames", 10 shown) | Tell the user how many matched and ask for more words |
| All prices come from US or EU marketplaces | Note on every result that local MY/AU prices can differ |
| Free PPT plan: 100 credits a day | `limit=1` for lookups. Sealed name searches cost 10 credits each (repeat searches are free for 24h), and the user is told the cost. If credits run out, say so. |
| PPT sealed responses have two dates (`updatedAt`, `lastScrapedAt`), and it is unconfirmed which is the price date | Use the older of the two, so freshness is never overstated |
| Graded and sealed lookups in PPT need a TCGplayer ID. TCGdex gives one in `thirdParty.tcgplayer` / `variants_detailed[].thirdParty.tcgplayer`, including for JA (#110 → 655886, matching PPT; corrected 2026-12-23) | If a card has no TCGplayer ID on TCGdex: "I can't price this one", with no name matching |
| Japanese XY promos (e.g. Magikarp Poncho Pikachu 150/XY-P) aren't in TCGdex: it has no Japanese XY-P set (checked 2026-12-23, Stage 3 evaluation L14) | The card can't be found, so the chat asks for the code and then says it can't price it. No workaround |

## 6. Open items for later stages

- **Vintage card backs** (owner, 2026-12-23): some vintage cards have different backs from today's English and Japanese ones. Add them in `cardBackUrl()`, chosen by era, once the owner supplies references.

- **Before Stage 1:** install `uv` with Homebrew. The only Python on this machine is the system Python 3.9, and uv will manage Python 3.13 for the project.
- **Stage 1:** check TCGdex, Pokemon Price Tracker and Frankfurter against their real docs, read Pokemon Price Tracker's terms, and pick the lead price source for English singles.
- **Stage 3:** about 30 real listings from you for the evaluation set.
