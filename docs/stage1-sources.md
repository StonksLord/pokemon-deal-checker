# Stage 1: Data source findings

Docs read on 2026-12-23. Live results are added as each probe runs. Raw responses are saved in `docs/stage1-samples/`.

## Frankfurter (exchange rates): tested and working

- **Version.** The current API is **v2**, at `https://api.frankfurter.dev/v2`. v1 still works but is deprecated. The spec didn't say which version, so we use v2.
- **Endpoint.** `GET /v2/rate/{base}/{quote}` returns `{"date", "base", "quote", "rate"}`. This was confirmed live.
- **Coverage.** USD and EUR to MYR and AUD all return HTTP 200, with date 2026-12-23.
- **How rates are made.** By default, v2 blends rates from many central banks. Blended rates can include weekends and roll over at midnight UTC.
  - Recent blended rates may shift slightly over the next 1 to 2 business days.
  - We store the rate date with each check.
- **Limits.** There are no quotas, only abuse rate-limiting. Caching is encouraged, and keeping cached rates is allowed.
- **Licence.** Commercial use is fine and attribution is optional. We'll show "Exchange rates: Frankfurter".
- **Implementation note.** `rate` is a JSON number. Parse the JSON with `parse_float=Decimal` so the rate never becomes a float.

## TCGdex (catalogue, images, raw prices): docs read, live test pending

- **Base URL.** `https://api.tcgdex.net/v2/{lang}/...`, GET only, with no key.
- **Endpoints.**
  - Card by ID: `/cards/{id}`
  - Card by set and number: `/sets/{setId}/{localId}`
  - Search: `/cards?name=...`, using filter prefixes such as `eq:`, `like:`, `gte:` and `|` for alternatives
  - Pagination is manual, with `pagination:page` and `pagination:itemsPerPage`.
- **Japanese.** Card data exists under `ja`. The docs **do not say** whether Japanese cards have prices.
- **Prices** (`pricing.tcgplayer` and `pricing.cardmarket`, either of which may be null):
  - **TCGplayer:** USD prices for each variant. The variant keys are `normal`, `holofoil`, `reverse-holofoil`, `1st-edition`, `1st-edition-holofoil`, `unlimited` and `unlimited-holofoil`. Each variant has `lowPrice`, `midPrice`, `highPrice`, `marketPrice` and `directLowPrice`.
  - **Cardmarket:** EUR prices `avg`, `low`, `trend`, `avg1`, `avg7` and `avg30`, each with a `-holo` version. There is no separate reverse-holo price.
  - **Timestamps:** each provider has its own `updated` field. TCGplayer updates hourly to daily, and Cardmarket daily.
  - **No condition-specific prices.** Every raw price is a general market price, so the result card must say so.
- **Known problems** (from the FAQ): some cards share a price across rarities, and some marketplace IDs are wrong. The `variants_detailed[].thirdParty` field gives marketplace product IDs, which are useful for the `source_id_map` table.
- **Images.** `{image}/{high|low}.{webp|png|jpg}`, with webp recommended.
- **Sealed and graded:** not in the docs at all.
- **Terms and licence:** not stated in the docs.

## Pokemon Price Tracker (Japanese, graded, sealed): docs and terms read, needs a key

- **Base URL.** `https://www.pokemonpricetracker.com/api/v2`, with the header `Authorization: Bearer <key>`.
- **Endpoints.**
  - `/cards` (`language=japanese` for Japanese cards, `includeEbay=true` for graded sales)
  - `/sealed-products`
  - `/sets`
  - `/parse-title`
- **Credits.** 1 credit for each card returned, plus 1 for each extra (history, eBay/graded, Cardmarket). Sets cost 1 credit per request.
  - The docs don't confirm the cost of sealed products, Japanese cards or `parse-title`.
  - Response headers report the cost, for example `X-RateLimit-Cost`.
- **Free plan.** 100 credits a day, resetting at midnight UTC, and 60 requests a minute. It lists raw and PSA prices, graded sales from eBay and Fanatics Collect, Japanese cards, sealed products, and 3 days of history. Cardmarket data is not included.
- **Data.** All prices are in USD, from TCGplayer, and they refresh daily.
- **Terms** (Terms of Service and Licensing page, both dated 2026-10-13):
  - Personal, non-commercial use is allowed on any plan, including Free.
  - Commercial use, meaning anything that earns money, including ads, needs the Business plan ($99 a month).
  - Raw data must never be redistributed as a data product.
  - Storing and caching data, and showing it to your app's users, is allowed. Attribution is not required.
  - **Its image URLs are not licensed to us, so we use TCGdex images.**
- **Contradictions:**
  - The pricing page lists a "Commercial use license" for the Free and API plans, but its own comparison table and the Terms say this is not included.
  - The number of API keys on the free plan is given as both "up to 2" and "1".
- **Our use.** A free, ad-free app for a few friends fits "personal and non-commercial" as the terms are written. This is my reading, not legal advice.

## Live TCGdex results (2026-12-23, `backend/scripts/probe_tcgdex.py`)

| Test card | TCGdex ID | Image | TCGplayer (USD) | Cardmarket (EUR) |
|---|---|---|---|---|
| EN Mega Charizard X ex #125, Phantasmal Flames | `me02-125` | Yes | holofoil market 521.01 (low 499.31, mid 580). Updated 2026-12-22 | avg 553.83, trend 430.83, avg7 511.50, avg30 542.42. Updated 2026-12-22 |
| JA Mega Charizard X ex #110, Inferno X | `M2-110` | **Missing** | **None** | avg 376.85, trend 279.30, avg7 266.24, avg30 434.08. Updated 2026-12-22 |
| EN #125 PSA 10 | n/a | n/a | not provided by TCGdex | not provided by TCGdex |

What the results show:
- **Japanese cards do get prices**, but only from Cardmarket, and this card had no image. That needs a fallback image or a placeholder.
- **The Cardmarket field mapping is odd.** These cards only exist as holo, yet their prices sit in the *non-holo* fields (`avg`, `trend`), and `trend-holo` is 0. We can't simply read the `-holo` fields for holo cards.
- **Cardmarket's fields disagree a lot.** For the JA card, avg is €376.85 but avg7 is €266.24, a 41% gap. Which field we treat as "market price" changes the verdict.
- **Both sources give marketplace product IDs** (`productId` 662184 and `idProduct` 857700 / 850618), which are useful for `source_id_map`.

## PriceCharting: the owner's preferred price standard (docs supplied as a PDF on 2026-12-23)

Source: PriceCharting's API documentation page, saved by the owner on 23/12/2026.

- **Access.** "You must have a paid subscription to access the API." Auth is a 40-character token sent as `t`. The base URL is `https://www.pricecharting.com`.
- **Endpoints.**
  - `/api/product`: takes `id`, `upc` or `q`, and returns the best single match.
  - `/api/products`: takes `q` and returns the first 20 matches.
- **Prices.** Integer pennies (USD). They are current values only, with no history.
- **Card price fields:**

  | Field | Meaning for cards |
  |---|---|
  | `loose-price` | Ungraded |
  | `graded-price` | Grade 9 |
  | `box-only-price` | 9.5 |
  | `manual-only-price` | **PSA 10** |
  | `bgs-10-price` | BGS 10 |
  | `condition-17-price` | CGC 10 |
  | `condition-18-price` | SGC 10 |
  | `condition-19-price` | CGC 10 Pristine |
  | `condition-20-price` | BGS 10 Black |
  | `condition-21-price` | TAG 10 |
  | `condition-22-price` | ACE 10 |
  | `new-price` | Grade 8 |
  | `cib-price` | Grade 7 |
  | `condition-9`, `-10`, `-13`, `-14`, `-15`, `-16` | Grades 1 to 6 |

- **Other fields.** `tcg-id` gives the TCGplayer product ID, which is useful for `source_id_map`. The response has **no price-updated timestamp**.
- **Not covered by the docs:** no condition split for ungraded cards (NM vs LP), and nothing about Japanese or sealed products.
- **Limits.** 1 call a second, or the account is blocked. CSV download is limited to 1 every 10 minutes and is for "Legendary" subscribers only.
- **Licence (blocking):** "The API and CSV data are licensed for internal use only. Sharing our price data with a third party, or making it available within an application or service used by others, requires a commercial license and express written permission from us."
- **Caching.** Allowed and encouraged, but "All data gathered from the API or CSV must be purged after your subscription has ended."
- **Not stated:** subscription price.

## Live Pokemon Price Tracker results (2026-12-23, `backend/scripts/probe_ppt.py`)

Credits: 14 used of 100 (EN card + eBay: 2; JA search, limit 3: 6; sealed search, limit 5: 5; condition test: 1).
- **Billing.** The JA search returned 1 card but cost 6 credits, which confirms billing is on `limit`, not on results. Always pass `limit=1`, or look cards up by `tcgPlayerId`.
- **Card response fields.**
  - Raw price: `prices.market` and `prices.variants[printing]["Near Mint <printing>"].price`, with `prices.lastUpdated`.
  - Graded: `ebay.salesByGrade.<grade>` (e.g. `psa10`, `cgc10`, `bgs9_5`, `tag10`, `ace10`). Each grade has `averagePrice` (**all-time**), `marketPrice7Day`, `marketPriceMedian7Day`, `smartMarketPrice{price, confidence, method, daysUsed}`, `dailyVolume7Day` and `lastSaleDate`.
  - Sealed: `unopenedPrice`, with `updatedAt` and `lastScrapedAt`. Which of these two is the price date is unconfirmed.
- **`condition` is a filter, not a price selector.** `condition=Lightly Played` returned **0 cards** (1 credit charged). Only Near Mint prices were seen.
- **Images are TCGplayer CDN URLs.** PPT's terms say image URLs are not licensed to us.
- **Sealed search is ambiguous.** It returned both "30th Celebration Elite Trainer Box" ($121.49) and "...Elite Trainer Box **Case**" ($1,189.38). The matcher must ask which one.

## Comparison against PriceCharting (owner's benchmark, A$, looked up 2026-12-23)

Converted at Frankfurter 2026-12-23 rates: 1 USD = 1.5417 AUD, 1 EUR = 1.6493 AUD.

| Item | Source and field | Source A$ | PriceCharting A$ | Difference |
|---|---|---|---|---|
| EN #125 ungraded | TCGdex → TCGplayer `marketPrice` | 803.24 | 829.73 | −3.2% |
| EN #125 ungraded | PPT `prices.market` (NM) | 797.97 | 829.73 | −3.8% |
| EN #125 ungraded | TCGdex → Cardmarket `avg` / `trend` | 913.43 / 710.57 | 829.73 | +10.1% / −14.4% |
| EN #125 PSA 10 | PPT `smartMarketPrice` (7 days) | 1710.52 | 1763.39 | −3.0% |
| EN #125 PSA 10 | PPT `averagePrice` (all-time) | 3026.84 | 1763.39 | **+71.6%** |
| EN #125 PSA 9 | PPT `smartMarketPrice` | 743.87 | 753.61 | −1.3% |
| EN #125 PSA 8 | PPT `smartMarketPrice` | 684.55 | 710.29 | −3.6% |
| JA #110 ungraded | TCGdex → Cardmarket `avg` | 621.54 | 594.54 | +4.5% |
| JA #110 ungraded | TCGdex → Cardmarket `trend` / `avg7` / `avg30` | 460.65 / 439.11 / 715.93 | 594.54 | −22.5% / −26.1% / +20.4% |
| JA #110 ungraded | PPT `prices.market` (TCGplayer JA; 25 sellers, low 0) | 881.56 | 594.54 | **+48.3%** |
| JA #110 PSA 10 | PPT `smartMarketPrice` (7 days) | 913.46 | 931.68 | −2.0% |
| JA #110 PSA 9 | PPT `smartMarketPrice` (14 days) | 602.03 | 585.76 | +2.8% |
| JA #110 PSA 8 | PPT `smartMarketPrice` (30 days, 0 sales/day, "medium" confidence) | 410.09 | 559.64 | −26.7% |
| 30th Celebration ETB (EN) | PPT `unopenedPrice` | 187.30 | 171.07 | +9.5% |

Takeaways:
- **English raw, and graded cards with plenty of recent sales**, land within about 4% of PriceCharting.
- **Never use PPT's `averagePrice`.** It is all-time and badly out of date.
- **Low-volume grades drift.** Use PPT's own `confidence` and volume figures to lower our confidence.
- **Japanese raw is the weak spot.** The sources disagree by tens of percent.
- **Sealed is +9.5% on one sample.**
- This is only 2 cards and 1 sealed product, so it shows a direction, not proof. Stage 3's evaluation set will test it properly.
