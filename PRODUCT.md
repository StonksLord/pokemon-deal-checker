# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

(A static React single-page app. It will later be wrapped as an iOS app with Capacitor, which stays `web`.)

## Users
One user: the owner, a Pokémon TCG collector based in Malaysia who also buys in Australia. It is a personal app, not shared and not public. The owner checks deals **equally on a phone while browsing marketplaces** (Carousell, Facebook Marketplace, eBay), where decisions are quick, **and on a desktop while researching** more carefully before messaging a seller.

## Product Purpose
The owner pastes a listing they found (text now; screenshots, card photos and links later). The app identifies the exact card or product, works out the real total cost, compares it with today's market price in MYR or AUD, and gives a verdict: good deal, fair, overpriced, or suspiciously cheap. The second part is a collection binder: a visual gallery of the cards they own, filled straight from a deal check (Stage 5, not built yet).

**What matters most to the owner: building the collection.** The deal check exists to feed the binder. Enjoying and tracking the cards is the point, so card art should be the star. Success means trusting a verdict enough to buy, then seeing the card land in the binder.

## Positioning
Unlike asking a general AI chatbot, the numbers here are not guessed. The exact printing is matched by set and number, and its image is shown. The market price comes from live sources (TCGplayer, Cardmarket, eBay graded sales) with the date, and is converted at the day's exchange rate. The verdict is plain arithmetic with fixed cutoffs, so the same listing always gets the same answer. The AI only reads messy listings and writes explanations; it never supplies a price, rate or percentage.

## Operating Context
- Listings are messy: slang, typos, Manglish ("zard ex 151 NM RM130 nego"), bare "$" signs, missing prices.
- The owner's personal benchmark is PriceCharting, checked manually. The app does not use its data (licence and cost).
- The owner uses card codes printed at the bottom of cards (e.g. "CRI EN 116/086") to identify printings.

## Capabilities and Constraints
- Product types: English and Japanese raw singles, graded cards (PSA, CGC, BGS, SGC, TAG, ACE), sealed products. Currencies: MYR and AUD.
- Free data sources only (TCGdex, Pokemon Price Tracker free plan, Frankfurter). No paid API subscriptions.
- Known data limits are stated to the user, never worked around: no condition-specific raw prices, Japanese raw prices vary a lot between sources (always low confidence), recent Japanese sets have no images on TCGdex, all prices come from US/EU marketplaces.
- The app never says a card is authentic.
- One deal check is a short conversation: when something is unclear (which printing, which currency, condition), it asks one question at a time with tappable answers.
- Daily AI budget about US$0.15; the app stops reading listings when it's reached.
- Not built yet: screenshot/photo/link input (Stage 4), login, binder and wishlist (Stage 5), hosting (Stage 6), iOS (Stage 7).
- **Undecided:** the app's name. "Deal Checker" is a placeholder.

## Brand Commitments
- Name: undecided ("Deal Checker" placeholder). Avoid "Pokémon" in the name (trademark).
- Voice: like a collector talking to a collector. Short and plain, no marketing fluff.
- The 3D holographic card display is loved by the owner and must be kept.

## Evidence on Hand
- Real card images from TCGdex (`assets.tcgdex.net`).
- Recorded real API responses in `backend/tests/fixtures/recorded_2026-12-23/` (labelled test fixtures).
- Owner's test cards: Mega Charizard X ex #125 (Phantasmal Flames, EN and PSA 10), Mega Charizard X ex #110 (Inferno X, JA), Mega Greninja ex #116 (Chaos Rising), 30th Celebration ETB.
- No real user listings yet: the ~30-listing evaluation set is still to be collected. Do not invent listings, prices or testimonials.

## Product Principles
1. The collection is the point: every deal check should feel like it leads to a card worth owning, with the card itself front and centre.
2. Numbers are earned, not guessed: every price, rate and percentage comes from a named source with a date, and code does the maths.
3. Honest about limits: say clearly when a price is weak, old or missing, and never claim authenticity.
4. Ask instead of assuming, one question at a time, with tappable answers.
5. Works the same on a phone in a hurry and on a desktop at leisure.

## Accessibility & Inclusion
Touch targets of at least 44px; verdicts always shown with words and an icon, never colour alone; respects reduced motion; visible keyboard focus; light and dark mode; iPhone safe areas.
