# Evaluation set (Stage 3 text, Stage 4 screenshots)

1. Save listing screenshots in `eval/screenshots/` (this folder is git-ignored because
   screenshots show sellers' names and photos).
2. Claude transcribes each listing's text into `listings.csv` as a new row.
3. You fill in or confirm the `expected_*` columns: the correct answer.

Columns:
- `expected_card_code_or_product`: the code at the bottom of the card (e.g. `CRI EN 116/086`)
  or the exact sealed product name.
- `expected_currency`: `MYR`, `AUD`, or `unclear` if the listing is ambiguous (e.g. a bare `$`).
- `expected_behaviour`: what the bot should do if it isn't a straight price check, e.g.
  "ask which card", "ask for the price", "refuse: bundle".
- Leave a cell empty when the listing doesn't say it.

Rows starting with `EXAMPLE-` are made-up examples showing the format. They are not real listings
and are excluded from accuracy numbers.
