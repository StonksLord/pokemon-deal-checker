<div align="center">

<img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/52.gif" alt="Meowth" height="64">
&nbsp;&nbsp;
<img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/25.gif" alt="Pikachu" height="64">
&nbsp;&nbsp;
<img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/6.gif" alt="Charizard" height="72">

# Deal Checker

**Is that Pokémon card listing actually a good deal?**
Paste the listing and find out in a few seconds.

<sub>A just-for-fun personal project. Not a product, not financial advice, not affiliated with anyone.</sub>

</div>

---

## <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/star-piece.png" height="24" alt=""> What it does

Paste a listing as the seller posted it, slang and all:

> `mega greninja ex SIR CRI 116/086 RM385 + 15 postage`

Deal Checker works out which card it is, looks up its market price from free data sources, converts the currency, and tells you:

| | Verdict | Meaning |
|:-:|---|---|
| <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/nugget.png" height="24"> | **Good deal** | 10–40% under the market price |
| <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/amulet-coin.png" height="24"> | **Fair** | within 10% either way |
| <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/poke-ball.png" height="24"> | **Overpriced** | more than 10% over |
| <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/master-ball.png" height="24"> | **Suspiciously cheap** | more than 40% under: check it's real first |

If it isn't sure about something (which printing? which currency is "$"?), it asks you instead of guessing.

<p align="center">
  <img src="docs/images/desktop.png" alt="A checked listing on desktop: the card in 3D, the verdict, prices and a checklist" width="860">
</p>

<p align="center">
  <img src="docs/images/phone.png" alt="The result and the History page on a phone" width="560">
</p>

### <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/shiny-charm.png" height="24" alt=""> Graded cards get slabbed

Check a PSA graded card and a slab builds itself around it, label and all.

<p align="center">
  <img src="docs/images/slab-build.gif" alt="A graded slab assembling around a Mega Charizard X ex card" width="300">
</p>

## <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/exp-share.png" height="24" alt=""> Features

- <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/town-map.png" height="20" alt=""> **Reads messy listings**: set codes, rarity slang (SIR, IR…), "nego", postage, RM / A$
- <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/dowsing-machine.png" height="20" alt=""> **Finds the exact card** by name or the code printed at the bottom of the card, and asks you to tap the right one if a few match
- <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/amulet-coin.png" height="20" alt=""> **Prices in MYR or AUD** using recent market prices and daily exchange rates
- <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/up-grade.png" height="20" alt=""> **Plain maths, no AI guesses**: the AI only reads the listing and writes a short note; every number comes from normal code
- <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/premier-ball.png" height="20" alt=""> **Raw, graded and sealed** products, English and Japanese
- <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/rare-candy.png" height="20" alt=""> **A shiny 3D card** you can tilt, which flips in when your result arrives
- <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/lucky-egg.png" height="20" alt=""> **History** of every check, with your best deals up front

## <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/bicycle.png" height="24" alt=""> Setup

You'll need [uv](https://docs.astral.sh/uv/) (for Python), [Node.js](https://nodejs.org) 22 or newer, and two API keys:
an [OpenAI key](https://platform.openai.com/api-keys) and a free [Pokemon Price Tracker key](https://www.pokemonpricetracker.com).

**1. Backend**

```bash
cd backend
cp .env.example .env              # then paste your two keys into .env
uv run alembic upgrade head       # creates the local database
uv run uvicorn app.main:app --reload
```

**2. Frontend** (in a second terminal)

```bash
cd frontend
npm install
npm run dev
```

**3. Open http://localhost:5173** and paste a listing. That's it!

<details>
<summary>Optional extras</summary>

- **Real card backs and the PSA logo** aren't included (they're other people's artwork). Drop your own images in
  `frontend/public/card-backs/en.jpg`, `frontend/public/card-backs/ja.jpg` and `frontend/public/slab/psa-logo.png`.
  Without them, drawn stand-ins are used.
- **Tests:** `cd backend && uv run pytest` and `cd frontend && npm test`.
- **Cost:** each check costs a tiny fraction of a cent in OpenAI usage, and there's a daily spending cap in `backend/config/ai.toml`.

</details>

## <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/oval-charm.png" height="24" alt=""> Built with

FastAPI · SQLite · React · TypeScript · Vite · three.js

Card data and images from [TCGdex](https://tcgdex.dev), prices from [Pokemon Price Tracker](https://www.pokemonpricetracker.com),
exchange rates from [Frankfurter](https://frankfurter.dev), and the little sprites in this README from [PokéAPI](https://github.com/PokeAPI/sprites).

## <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/potion.png" height="24" alt=""> Good to know

- Prices come from US and EU marketplaces, so local prices can differ. Always check the card yourself before you buy.
- The app never says a card is genuine. It only points out what to check.
- Pokémon and all related names are trademarks of Nintendo, Creatures Inc. and GAME FREAK. PSA is a trademark of
  Collectors Universe. This is an unofficial fan project with no connection to any of them.

<div align="center">

<img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/143.gif" alt="Snorlax" height="56">

<sub>Made for fun, with too many Charizards. Gotta check 'em all.</sub>

</div>
