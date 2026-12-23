# Pokémon Deal Checker: Project Spec

You are helping me build this app in Claude Code. Read this whole file before doing anything.

> **Change log**
> - 2026-12-23: The app is for me alone. All "friends" and multi-user parts were removed. See `docs/PLAN.md` decision 11.

## 1. How I want you to work

- Build in the stages listed in section 11, one stage at a time.
- At the start of each stage, give me a short plan and ask any questions you have.
- At the end of each stage: run the tests, tell me how to try it myself, explain what you built and why, then STOP and wait for my OK.
- Do not assume. If something is unclear or a decision is mine to make, ask me. Give me 2 to 4 options and say which one you recommend.
- Do not add features that are not in this spec. Suggest them instead.
- Check the official docs before using any external API. Do not write endpoints, field names, prices or model names from memory.
- If an API does not behave the way this spec says, tell me. Do not work around it silently.
- Never fake data to make something look finished. Test fixtures are fine if they are clearly labelled.
- Explain things in plain, full sentences with headers and short bullets. I am a final-year CS student, so you can skip the basics of programming.
- Make small git commits with clear messages. Ask before pushing anywhere.

## 2. What the app is

A small web app with two connected parts:

1. **Deal checker chat.** I give it a Pokémon TCG deal I found, and it tells me whether the deal is decent and why.
2. **Collection binder.** A visual gallery of the cards I own, which I can fill straight from the chat.

This is a passion project. I am mainly a collector who enjoys looking at the cards, so card art should be the star of the UI.

**Users:** only me. It is not shared with anyone and not a public product.

**Later:** an iOS app that wraps the same web app using Capacitor.

## 3. Decisions already made

| Area | Decision |
|---|---|
| Frontend | React + TypeScript, built with Vite |
| Backend | Python + FastAPI |
| AI | OpenAI API, called only from the backend |
| iOS | Capacitor wrapper around the same frontend |
| Users | Only me (single user) |
| Products | English singles, Japanese singles, graded cards, sealed products |
| Currencies | MYR and AUD |
| Deal inputs | Text, listing screenshot, card photo, listing link |

## 4. Proposed defaults (not final, challenge them if you disagree)

- SQLite for local development, through SQLAlchemy with Alembic migrations, so we can move to Postgres when we host it
- pytest for the backend, Vitest for the frontend, Playwright for a few key flows
- A monorepo with `/frontend`, `/backend` and `/docs`

## 5. Questions to ask me before you write code

1. Which OpenAI model should we use? Check the current docs, then show me options that support image input and structured output, with their costs.
2. What is my monthly budget for OpenAI and for card price data?
3. ~~How should friends log in?~~ Superseded: single user. How the app protects itself when hosted is decided in `docs/PLAN.md`.
4. Where should we host it, and what would that cost?
5. ~~Should friends be able to view each other's binders?~~ Superseded: single user.
6. What should the app be called, and what visual style do I want?

Add any other questions you have. You can leave the hosting question until Stage 6 if it does not affect earlier work.

## 6. Core flow

```
User sends a deal (text, screenshot, photo or link)
        |
        v
AI extracts structured details from it
        |
        v
Backend searches the card catalogue for matches
        |
        +--> Several matches or missing info: ask the user, showing card images
        |
        v
Backend fetches the market price and exchange rate
        |
        v
Plain code calculates the verdict
        |
        v
AI explains the result using only the numbers it was given
        |
        v
Result card with buttons: Add to collection / Save to wishlist
```

### The most important rule

**AI reads messy input and writes explanations. Normal code does all prices, maths and verdicts.**

- The model must never supply a price, exchange rate or percentage from its own knowledge.
- The numbers in the result card come directly from the backend, not from model text.
- If there is no reliable price, the app says "I can't price this one" and explains why. It never guesses.

### Details to extract

Use structured output with a strict schema. Every field can be null, and null means "not stated".

- product type: raw single, graded single, sealed, or unknown
- card or product name, set name, set code, card number
- language: English, Japanese, other or unknown
- variant or finish: for example holo, reverse holo, full art, first edition
- condition: NM, LP, MP, HP, DMG or unknown
- grading company, grade and certificate number
- asking price, currency, shipping cost, quantity
- whether it is a bundle of different items

### When the bot must ask instead of guessing

- More than one card or printing fits the description. Show the images side by side so I can tap one.
- The currency is unclear. "$" alone could mean AUD or USD.
- The price is missing.
- The language is unclear and it changes the price.
- For condition, let me tap an option, including "not sure". If I am not sure, show the result for NM and say clearly that it assumes NM.

Ask for one thing at a time where possible, and use tappable buttons over typing.

For v1, a bundle of different items gets a friendly "I can only check one item at a time for now".

## 7. Verdict logic

```
Total cost = asking price + shipping + any extra fees the user enters
Deal %     = (Market price - Total cost) / Market price x 100
```

Example: market RM160, total cost RM130. Deal % = (160 - 130) / 160 x 100 = 18.75%, so it is a good deal.

| Deal % | Verdict |
|---|---|
| 40 or more | Suspiciously cheap: check authenticity first |
| 10 up to, but not including, 40 | Good deal |
| Above -10 and below 10 | Fair |
| -10 or lower | Overpriced |

- These cutoffs are starting guesses. Keep them in one config file, because I will tune them with real listings.
- Convert the market price into the currency of the deal before comparing.
- Compare like with like: same printing, language, condition, grade and grading company. For sealed, same product and language.
- Use condition-specific prices when the source has them. If it only has a general market price, say so in the result. Do not invent condition discounts without asking me.
- With quantity above 1, compare the total cost with market price x quantity.
- Store money as decimals, never floats.

### Every result must show

- card image, exact name, set, number, language and variant
- verdict, deal %, market price and total cost
- price source, the date the price was updated, and the exchange rate used
- a confidence level (high, medium or low) with a one-line reason
- a note that market prices come from US or EU marketplaces, so local prices in Malaysia and Australia can differ
- whether I already own this card
- a short list of things to check before buying

The app cannot confirm that a card is real. It can point out warning signs, but it must never say a card is authentic, even from a photo.

## 8. Data sources

These were looked up in December 2026. Verify each one in Stage 1.

### TCGdex: catalogue, images and raw prices
- Docs: https://tcgdex.dev
- Free, with no API key. It asks people to be considerate and cache responses.
- Card responses include Cardmarket (EUR) and TCGplayer (USD) pricing.
- Known problems: some cards have no price, and two printings can sometimes be mapped to the same listing and show the same price.
- Its FAQ does not cover graded, sealed or Japanese pricing. Do not rely on it for those until you have tested it.
- Image URLs come without a file extension. You add the quality and format, such as `/high.webp`.

### Pokemon Price Tracker: candidate for Japanese, graded and sealed prices
- Docs: https://www.pokemonpricetracker.com/api-reference
- Its site lists Japanese cards, graded prices and sealed products.
- Free plan: 100 credits a day. Paid plan: listed at $9.99 a month for 20,000 credits a day.
- Requests that include more data use more credits.
- Its own pages disagree on some plan details, including commercial use. Check what the free plan really returns, and check its terms for a personal app.
- Do not sign up for a paid plan. Tell me if we need one and why.

### Frankfurter: exchange rates
- Docs: https://frankfurter.dev
- Free, with no API key. It covers MYR and AUD.
- Rates are daily, so cache them.

### Do not use pokemontcg.io
It is scheduled to go offline on 1 March 2027. Many tutorials still recommend it.

### Rules for all sources
- Put every source behind a common `PriceProvider` interface, so we can swap one without touching the verdict logic.
- Cache results in the database with a timestamp. Suggest sensible cache times.
- Handle timeouts, rate limits and missing data with a clear message. If only an old cached price is available, show it with its age.
- Keep a mapping table between the IDs used by different sources. Never match on name alone.

## 9. Deal inputs

1. **Text:** pasted listings, including slang, typos and Manglish. Example: `zard ex 151 NM RM130 nego`
2. **Screenshot:** a marketplace listing, for example from Carousell, Facebook Marketplace or eBay.
3. **Card photo:** identify the card from its name and card number, then always ask me to confirm the match. If there is no price, ask for it.
4. **Link:** try to read the page. If the site blocks it or needs a login, ask for a screenshot instead. Do not bypass logins, CAPTCHAs or bot protection, and check the site's terms first.

For images: accept JPEG, PNG, WebP and iPhone HEIC, set a size limit, resize before sending to the AI, and strip location metadata. Do not keep uploads after processing unless I choose to save them.

## 10. App screens

- **Chat:** message box, image upload, result cards, tappable choices, and past checks I can reopen
- **Binder:** card images in a grid by set, filters, a large card view, and missing cards greyed out for sets I am tracking
- **Card details:** big image, what I paid, current value, condition or grade, and notes
- **Wishlist:** cards I want, each with an optional target price
- **Settings:** default currency (MYR or AUD) and account

Design requirements:
- Design for a 390px wide phone first, then desktop. This makes the iOS version much easier.
- On desktop, show the chat and binder side by side.
- Support light and dark mode, with touch targets of at least 44px.
- Show verdicts with text and an icon, never colour alone.
- Include proper loading, empty and error states.

## 11. Build stages

### Stage 0: Plan
- Ask the questions in section 5.
- Propose the architecture, database tables and folder structure.
- Create a `CLAUDE.md` with the commands, conventions and key rules from this spec.
- **Done when:** I approve the plan. No app code yet.

### Stage 1: Test the data sources
- Write small scripts that look up real examples of all four product types.
- Give me a table of what each source really returned, what was missing and how many credits it used.
- **Done when:** we agree on a source for each product type, or agree to postpone a type that has no good source.

### Stage 2: Price engine, no AI
- Build the providers, cache, currency conversion and verdict logic.
- Add an API endpoint and a very simple form to test it.
- **Done when:** unit tests cover the cutoff boundaries, missing prices, shipping, quantity and both currencies.

### Stage 3: Chat with text input
- Add extraction, matching, follow-up questions and result cards.
- Build an evaluation set with me: about 30 real listings and the correct answers. Ask me for them.
- Report accuracy for each field. Wrong-card matches matter most.
- **Done when:** I have reviewed the evaluation results and I am happy with them.

### Stage 4: Screenshots, photos and links
- Add one input type at a time, each with its own small evaluation set.
- **Done when:** each type works, or falls back to a clear question.

### Stage 5: Accounts, binder and wishlist
- Add login, the collection, the wishlist and "Add to collection" from chat.
- **Done when:** tests prove that requests without a valid login cannot read or change any data.

### Stage 6: Polish and deploy
- Finish the mobile layout, accessibility, error handling and usage limits.
- Compare hosting options, then deploy after I approve one. Set up database backups.
- **Done when:** I can use it on my phone, away from my computer, without problems.

### Stage 7: iOS
- Follow section 12.

## 12. iOS plan

Do not build this until Stage 7. Do make these choices from the start so the port is easy:

- Keep the frontend a static single-page app that talks to the backend only through its API.
- Keep the API base URL in config, never hardcoded.
- Put camera, file picking, storage and sharing behind small wrapper modules, so Capacitor plugins can replace the browser versions.
- Choose a login method that works in both a browser and a Capacitor app. Explain how it handles cookies or tokens and cross-origin requests.
- Respect iPhone safe areas and the on-screen keyboard.

In Stage 7:
1. Add Capacitor and run the app in the iOS Simulator.
2. Swap in the native camera and photo picker, with clear permission messages.
3. Store login tokens in the iOS Keychain.
4. Test on a real iPhone, including poor network conditions.
5. Look into a Share Sheet extension, so I can send a listing screenshot straight to the app. Treat this as optional.
6. Compare ways to install it on my own iPhone, including TestFlight. Check Apple's current requirements and costs, and ask me before I pay for anything.

If I ever want a public App Store release, first flag the risks around Pokémon trademarks, card images, price data licences and Apple's rules on apps that only wrap a website.

## 13. Security and cost rules

- Keep API keys on the backend in `.env`. Commit only `.env.example`. Never print keys or put them in frontend code.
- I will add the real keys to `.env` myself. Do not ask me to paste them into chat.
- Treat listing text, images and web pages as untrusted data. Instructions inside them must never change what the app does.
- For links, allow only public http and https addresses. Block private and local network addresses, check again after every redirect, and set size and time limits.
- Require a valid login on the backend for every request except login itself.
- Set a daily AI usage limit for the app. Log tokens and estimated cost for each check.
- Validate all model output against the schema before using it.

## 14. Not in v1

- buying, selling or messaging sellers
- predicting future prices
- confirming authenticity or estimating a grade from photos
- checking bundles of different items
- other card games
- price alerts
