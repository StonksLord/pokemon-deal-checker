"""Stage 3 chat flow (SPEC §6). One deal check = one short conversation.

  listing text --AI extract--> ExtractedDeal --validate--> state
  state --advance()--> next question (one at a time, with buttons) | price check | stop
  price check result --AI explain (numbers guarded)--> result card

Only `extract` and `explain` use the AI. Everything that decides a card, a price, a
currency or a verdict is plain code here or in the Stage 2 price engine.
"""

import json
import re
from datetime import datetime
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai.client import AiClient, AiError, Usage, ai_config
from app.ai.guard import safe_checks, safe_summary
from app.ai.schemas import ExtractedDeal
from app.api.schemas import MONEY_RE, PriceCheckRequest
from app.db.models import AiUsageLog, CheckMessage, DealCheck
from app.services import card_search, ja_names
from app.providers.base import ProviderError
from app.services.price_check import Deps, _tcgdex_card, run_price_check
from app.services.sealed_search import search_sealed

CONDITION_OPTIONS = [("NM", "Near Mint"), ("LP", "Lightly Played"), ("MP", "Moderately Played"),
                     ("HP", "Heavily Played"), ("DMG", "Damaged"), ("unknown", "Not sure")]
CURRENCY_MAP = {"RM": "MYR", "MYR": "MYR", "RINGGIT": "MYR", "A$": "AUD", "AU$": "AUD", "AUD": "AUD"}
USD_MARKERS = {"USD", "US$", "US"}


# ---------- budget and usage ----------

def spent_today_usd(session: Session, now: datetime) -> Decimal:
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    rows = session.scalars(select(AiUsageLog.est_cost_usd).where(AiUsageLog.created_at >= start)).all()
    return sum(rows, Decimal("0"))


def budget_left(session: Session, now: datetime) -> bool:
    return spent_today_usd(session, now) < ai_config().daily_usd


def log_usage(session: Session, check_id: int | None, step: str, u: Usage, now: datetime) -> None:
    session.add(AiUsageLog(check_id=check_id, step=step, model=u.model, input_tokens=u.input_tokens,
                           cached_tokens=u.cached_tokens, output_tokens=u.output_tokens,
                           reasoning_tokens=u.reasoning_tokens, est_cost_usd=u.cost_usd(ai_config()),
                           created_at=now))


# ---------- helpers ----------

def _msg(d: Deps, check: DealCheck, role: str, kind: str, text: str, payload: dict | None = None) -> None:
    d.session.add(CheckMessage(check_id=check.id, role=role, kind=kind, text=text,
                               payload_json=json.dumps(payload) if payload is not None else None,
                               created_at=d.now))


def _ask(d: Deps, check: DealCheck, field: str, question: str, options: list[dict] | None = None,
         allow_text: bool = False) -> None:
    q = {"field": field, "question": question, "options": options or [], "allow_text": allow_text}
    check.pending_json = json.dumps(q)
    check.status = "awaiting_answer"
    _msg(d, check, "assistant", "question", question, q)


def _finish(d: Deps, check: DealCheck, status: str, text: str, kind: str = "text") -> None:
    check.pending_json = None
    check.status = status
    _msg(d, check, "assistant", kind, text)


def _clean_money(v: str | None) -> str | None:
    if v is None:
        return None
    v = v.strip().replace(",", "")
    m = re.fullmatch(r"(\d+(?:\.\d+)?)\s*[kK]", v)
    if m:
        v = format((Decimal(m.group(1)) * 1000).normalize(), "f")
    return v if MONEY_RE.match(v) else None


def currency_from_marker(marker: str | None) -> str | None:
    """-> 'MYR' | 'AUD' | 'USD' | None (unclear: bare '$' or nothing written). Never guesses."""
    if not marker:
        return None
    m = marker.strip().upper().replace(" ", "")
    if m in CURRENCY_MAP:
        return CURRENCY_MAP[m]
    if m in USD_MARKERS:
        return "USD"
    return None


BARE_DOLLAR = {"$", "DOLLAR", "DOLLARS"}


def deal_currency(marker: str | None, bare_dollar_default: str) -> tuple[str | None, bool]:
    """(currency, assumed). Written markers decide (RM -> MYR, A$ -> AUD). A bare "$" uses the owner's
    default (decision 29) and is flagged as assumed; anything else unclear -> (None, False): ask."""
    c = currency_from_marker(marker)
    if c in ("MYR", "AUD"):
        return c, False
    if c is None and marker and marker.strip().upper() in BARE_DOLLAR and bare_dollar_default in ("MYR", "AUD"):
        return bare_dollar_default, True
    return None, False


def state_from_extraction(x: ExtractedDeal) -> dict:
    """Copy only validated values from the model's reading into the conversation state."""
    number, total = None, None
    if x.card_number:
        m = re.fullmatch(r"\s*#?([A-Za-z]{0,3}\d{1,4})\s*(?:/\s*([A-Za-z]{0,3}\d{1,4}))?\s*", x.card_number)
        if m:
            number, total = m.group(1), m.group(2)
    grade = x.grade if x.grade and re.fullmatch(r"10|[1-9](\.5)?", x.grade.strip()) else None
    qty = x.quantity if isinstance(x.quantity, int) and 1 <= x.quantity <= 100 else None
    return {
        "product_type": x.product_type if x.product_type != "unknown" else None,
        "name": (x.card_or_product_name or "").strip() or None,
        "set_name": x.set_name, "set_code": x.set_code, "number": number, "total": total,
        "rarity": x.rarity,
        "language": x.language if x.language in ("en", "ja") else None,
        "language_other": x.language == "other",
        "condition": x.condition if x.condition != "unknown" else None,
        "grading_company": x.grading_company if x.grading_company not in (None, "other") else None,
        "grade": grade,
        "asking_price": _clean_money(x.asking_price),
        # Only MYR/AUD become the deal currency; USD or unclear markers are handled by a question/stop.
        "currency": c if (c := currency_from_marker(x.currency_as_written)) in ("MYR", "AUD") else None,
        "currency_marker": x.currency_as_written,
        "shipping": _clean_money(x.shipping_cost) or "0",
        "quantity": qty or 1,
        "price_basis": None if (qty or 1) == 1 else ({True: "each", False: "total"}.get(x.price_is_per_item)),
    }


def _title(state: dict, text: str) -> str:
    return (state.get("name") or text.strip().splitlines()[0])[:120]


# ---------- identification ----------

def _rarity_short(rarity: str | None) -> str | None:
    """'Special illustration rare' -> 'SIR' using the collector abbreviations config."""
    if not rarity:
        return None
    for abbr, full in card_search.rarity_abbreviations().items():
        if full.lower() == rarity.lower():
            return abbr
    return rarity


def _candidate_options(d: Deps, lang: str, cands) -> list[dict]:
    # Look-alike names: add the rarity so printings can be told apart (critique F23). Card details come
    # from the same cache the price lookup uses, so this fetch is reused, not wasted. Capped at 8.
    names = [c.name for c in cands]
    rarity: dict[str, str | None] = {}
    lookalikes = [c for c in cands if names.count(c.name) > 1][:8]
    for c in lookalikes:
        try:
            card, _ = _tcgdex_card(d, lang, c.tcgdex_id)
            rarity[c.tcgdex_id] = _rarity_short(card.get("rarity"))
        except ProviderError:
            rarity[c.tcgdex_id] = None
    out = []
    for c in cands:
        r = rarity.get(c.tcgdex_id)
        label = f"{c.name} · {c.set_name} #{c.number}" + (f" · {r}" if r else "")
        out.append({"value": c.tcgdex_id, "label": label, "image_url": c.image_url})
    return out


def card_candidates(d: Deps, st: dict):
    """Deterministic card lookup from the conversation state. -> SearchResult or None (nothing to search with).
    Used by the chat and by the evaluation runner."""
    lang = st["language"]
    res = None
    if st.get("lookup_text"):  # the user typed a name or code in answer to a question
        typed = st.pop("lookup_text")
        res = card_search.search_cards(d, lang, typed)
        # a Japanese card's number typed on its own ("110/080", "#764"): find it by number, to confirm
        m = re.fullmatch(r"\s*#?(\d{1,4})\s*(?:/\s*(\d{1,4}))?\s*", typed)
        if lang == "ja" and not res.candidates and m:
            res = card_search.search_ja_by_number(d, m.group(1), m.group(2))
    elif st.get("set_code") and st.get("number"):
        res = card_search.search_by_code(d, lang, st["set_code"], st["number"], st.get("total"))
    elif st.get("set_name") and st.get("number"):
        set_id = (card_search.en_set_id_by_name(d, st["set_name"]) if lang == "en"
                  else card_search.ja_set_id_by_english_name(d, st["set_name"]))
        if set_id:
            res = card_search.search_in_set_id(d, lang, set_id, st["number"], st.get("total"))
    if res is None and lang == "en" and st.get("name"):
        # A set name or code without a card number still narrows a name search to that set.
        only_set = None
        if st.get("set_name"):
            only_set = card_search.en_set_id_by_name(d, st["set_name"])
        if only_set is None and st.get("set_code"):
            s = card_search._resolve_set(d, "en", st["set_code"])
            only_set = s["id"] if s else None
        # only a known rarity abbreviation joins the search words; "Illustration Rare" spelled out would
        # otherwise be searched as part of the card's name (eval L16)
        q = " ".join(p for p in (st["name"], card_search.rarity_token(st.get("rarity")), st.get("number")) if p)
        if card_search.parse_code(q):
            res = card_search.search_cards(d, "en", q)
        else:
            res = card_search.search_by_name(d, "en", q, only_set_id=only_set)
    if lang == "ja" and (res is None or not res.candidates) and st.get("number"):
        # An English name for a Japanese card: find it by number instead, for the user to confirm (eval L06/L10/L21)
        by_number = card_search.search_ja_by_number(d, st["number"], st.get("total"))
        if by_number.candidates:
            res = by_number
    if lang == "ja" and (res is None or not res.candidates) and st.get("name"):
        # No number either: translate the Pokémon's name and search Japanese cards, within the set if
        # one is named (decision 30). Shown for the user to confirm.
        only_set = None
        if st.get("set_code"):
            s = card_search._resolve_set(d, "ja", st["set_code"])
            only_set = s["id"] if s else None
        if only_set is None and st.get("set_name"):
            only_set = card_search.ja_set_id_by_english_name(d, st["set_name"])
        by_name = ja_names.search_ja_by_english_name(d, st["name"], only_set)
        if by_name.candidates:
            res = by_name
    return res


def _identify_card(d: Deps, check: DealCheck, st: dict) -> bool:
    """Returns True when st['tcgdex_id'] is set; otherwise asks a question and returns False."""
    lang = st["language"]
    res = card_candidates(d, st)
    if res is None or not res.candidates:
        hint = "M2 110/080" if lang == "ja" else "CRI EN 116/086"
        why = " ".join(res.notes) if res and res.notes else ""
        if lang == "ja" and res is None:
            why = "Japanese cards are listed in Japanese, so I need the card number to find it."
        ask = (f"What's the code or number at the bottom of the card (e.g. {hint}, or just 110/080)?" if lang == "ja"
               else f"What's the code at the bottom of the card (e.g. {hint})?")
        _ask(d, check, "lookup_text", f"I couldn't find the card. {why} {ask}".replace("  ", " "), allow_text=True)
        return False
    if len(res.candidates) == 1 and not res.confirm:
        st["tcgdex_id"] = res.candidates[0].tcgdex_id
        st["card_label"] = f"{res.candidates[0].name} · {res.candidates[0].set_name} #{res.candidates[0].number}"
        return True
    st["candidate_ids"] = [c.tcgdex_id for c in res.candidates]
    # allow_text: "not listed? type the code" is always available, so a missing card never strands the check (F9)
    question = ("Which card is it? Tap one, or type the code at the bottom of the card if it isn't here."
                if len(res.candidates) > 1 else
                "Is this the card? Tap it to confirm, or type the code at the bottom of the card if it isn't.")
    _ask(d, check, "tcgdex_id", question, _candidate_options(d, lang, res.candidates), allow_text=True)
    return False


def _identify_sealed(d: Deps, check: DealCheck, st: dict) -> bool:
    query = st.pop("lookup_text", None) or st.get("name")
    if not query:
        _ask(d, check, "lookup_text", "What's the product called (e.g. phantasmal flames ETB)?", allow_text=True)
        return False
    r = search_sealed(d, st["language"], query)
    for n in r.notes:
        _msg(d, check, "assistant", "text", n)
    if not r.candidates:
        _ask(d, check, "lookup_text", "I couldn't find that product. What's its exact name on the box?",
             allow_text=True)
        return False
    if len(r.candidates) == 1:
        st["tcgplayer_id"], st["card_label"] = r.candidates[0].tcgplayer_id, r.candidates[0].name
        return True
    st["candidate_ids"] = [c.tcgplayer_id for c in r.candidates]
    _ask(d, check, "tcgplayer_id", "Which product is it? Tap one, or type its exact name if it isn't here.",
         [{"value": c.tcgplayer_id, "label": c.name, "image_url": None} for c in r.candidates], allow_text=True)
    return False


# ---------- the state machine ----------

def advance(d: Deps, check: DealCheck, ai: AiClient | None, defer_explain: bool = False) -> None:
    st = json.loads(check.state_json or "{}")
    try:
        _advance(d, check, st, ai, defer_explain)
    finally:
        check.state_json = json.dumps(st)
        check.updated_at = d.now
        d.session.commit()


def _advance(d: Deps, check: DealCheck, st: dict, ai: AiClient | None, defer_explain: bool = False) -> None:
    if st.get("not_pokemon"):
        return _finish(d, check, "rejected", "This doesn't look like a Pokémon card listing, so it can't be checked.")
    if st.get("bundle"):
        return _finish(d, check, "rejected",
                       "Bundles of different cards can't be checked yet. Send one card or product from it: "
                       "the listing is in the box below, ready to trim.")
    if not st.get("product_type"):
        return _ask(d, check, "product_type", "What is it?", [
            {"value": "raw", "label": "Raw card"}, {"value": "graded", "label": "Graded card"},
            {"value": "sealed", "label": "Sealed product"}])
    if st.get("language_other"):
        return _finish(d, check, "unpriceable",
                       "This looks like a card in a language other than English or Japanese (for example Thai "
                       "or Korean). I can only price English and Japanese cards for now, so I can't price this one.")
    if not st.get("language"):
        return _ask(d, check, "language", "Is it English or Japanese?", [
            {"value": "en", "label": "English"}, {"value": "ja", "label": "Japanese"}])
    if st["product_type"] == "graded":
        if not st.get("grading_company"):
            return _ask(d, check, "grading_company", "Which grading company?",
                        [{"value": c, "label": c} for c in ("PSA", "CGC", "BGS", "SGC", "TAG", "ACE")])
        if not st.get("grade"):
            return _ask(d, check, "grade", "What grade?", [{"value": g, "label": g} for g in
                                                          ("10", "9.5", "9", "8", "7")], allow_text=True)

    if st["product_type"] == "sealed":
        if not st.get("tcgplayer_id") and not _identify_sealed(d, check, st):
            return
    elif not st.get("tcgdex_id") and not _identify_card(d, check, st):
        return

    if not st.get("asking_price"):
        return _ask(d, check, "asking_price", "What's the asking price? (numbers only, e.g. 130)", allow_text=True)
    if not st.get("currency"):
        if currency_from_marker(st.get("currency_marker")) == "USD":
            return _finish(d, check, "unpriceable",
                           "This listing is in US dollars. I can only check deals in MYR or AUD for now.")
        marker = st.get("currency_marker")
        options = [{"value": "MYR", "label": "MYR (RM)"}, {"value": "AUD", "label": "AUD (A$)"}]
        default, assumed = deal_currency(marker, d.settings.bare_dollar_currency)
        if assumed and not st.get("currency_default_declined"):
            # Decision 29: bare "$" reads as the owner's default. Shown as an answered question, so the
            # usual Change button re-asks it (and the default isn't applied again).
            q = {"field": "currency", "question": f"The listing says \u201c{marker}\u201d. Reading it as {default}.",
                 "options": options, "allow_text": False}
            _msg(d, check, "assistant", "question", q["question"], q)
            _msg(d, check, "user", "text", next(o["label"] for o in options if o["value"] == default))
            st["currency"] = default
        else:
            q = (f"The listing says \u201c{marker}\u201d. Which currency is it?" if marker
                 else "Which currency is the price in?")
            return _ask(d, check, "currency", q, options)
    if st.get("quantity", 1) > 1 and not st.get("price_basis"):
        return _ask(d, check, "price_basis", f"Is {st['asking_price']} the price for each one, or for all "
                    f"{st['quantity']} together?", [{"value": "each", "label": "Each"},
                                                    {"value": "total", "label": "All together"}])
    if st["product_type"] == "raw" and not st.get("condition"):
        return _ask(d, check, "condition", "What condition is it in?",
                    [{"value": v, "label": label} for v, label in CONDITION_OPTIONS])

    # Everything known: price it with the Stage 2 engine.
    req = PriceCheckRequest(
        product_type=st["product_type"], language=st["language"],
        tcgdex_id=st.get("tcgdex_id"), tcgplayer_id=st.get("tcgplayer_id"), variant=st.get("variant"),
        condition=st.get("condition") or "unknown",
        grading_company=st.get("grading_company"), grade=st.get("grade"),
        asking_price=st["asking_price"], price_basis=st.get("price_basis") or "total",
        currency=st["currency"], shipping=st.get("shipping") or "0", extra_fees="0", quantity=st.get("quantity", 1),
    )
    result = run_price_check(req, d)
    if result["status"] == "needs_choice":
        st["variant_options"] = [o["value"] for o in result["options"]]
        return _ask(d, check, "variant", result["question"], result["options"])
    if result["status"] == "unpriceable":
        check.result_json = json.dumps(result)
        return _finish(d, check, "unpriceable", f"{result['message']} {result['reason']}")

    facts = explanation_facts(result, st)
    if defer_explain and ai is not None and budget_left(d.session, d.now):
        # Doherty threshold (2A): show the numbers now; the AI explanation follows via explain_check.
        st["explain_facts"] = facts
        result["explanation"] = {"summary": None, "written_by_ai": False, "pending": True}
        result["checks_before_buying"] = safe_checks([], st["product_type"], result["verdict"]["code"])
        result["not_yet_available"] = ["already_owned"]
        check.result_json = json.dumps(result)
        check.pending_json = None
        check.status = "priced"
        _msg(d, check, "assistant", "result", "", result)
        return
    summary, checks, by_ai = None, None, False
    if ai is not None and budget_left(d.session, d.now):
        try:
            exp, usage = ai.explain(facts)
            log_usage(d.session, check.id, "explain", usage, d.now)
            summary, by_ai = safe_summary(exp.summary, facts)
            checks = safe_checks(exp.checks_before_buying, st["product_type"], result["verdict"]["code"])
        except AiError:
            pass
    if summary is None:
        summary, _ = safe_summary("", facts)
        checks = safe_checks([], st["product_type"], result["verdict"]["code"])
    result["explanation"] = {"summary": summary, "written_by_ai": by_ai}
    result["checks_before_buying"] = checks
    result["not_yet_available"] = ["already_owned"]
    check.result_json = json.dumps(result)
    check.pending_json = None
    check.status = "priced"
    _msg(d, check, "assistant", "result", summary, result)


def explain_check(d: Deps, ai: AiClient | None, check: DealCheck) -> DealCheck:
    """Fill in a deferred explanation (2A). Safe to call twice; the guards apply as before."""
    if check.status != "priced" or not check.result_json:
        return check
    result = json.loads(check.result_json)
    if not result.get("explanation", {}).get("pending"):
        return check
    st = json.loads(check.state_json)
    facts = st.get("explain_facts") or explanation_facts(result, st)
    summary, checks, by_ai = None, None, False
    if ai is not None and budget_left(d.session, d.now):
        try:
            exp, usage = ai.explain(facts)
            log_usage(d.session, check.id, "explain", usage, d.now)
            summary, by_ai = safe_summary(exp.summary, facts)
            checks = safe_checks(exp.checks_before_buying, st["product_type"], result["verdict"]["code"])
        except AiError:
            pass
    if summary is None:
        summary, _ = safe_summary("", facts)
        checks = safe_checks([], st["product_type"], result["verdict"]["code"])
    result["explanation"] = {"summary": summary, "written_by_ai": by_ai}
    result["checks_before_buying"] = checks
    check.result_json = json.dumps(result)
    msg = d.session.scalars(select(CheckMessage).where(CheckMessage.check_id == check.id,
                                                       CheckMessage.kind == "result")
                            .order_by(CheckMessage.id.desc())).first()
    if msg is not None:
        msg.text, msg.payload_json = summary, json.dumps(result)
    check.updated_at = d.now
    d.session.commit()
    return check


def explanation_facts(result: dict, st: dict) -> dict:
    """The ONLY numbers the explanation may use (display strings straight from the backend)."""
    item = result["item"]
    return {
        "item": {k: item.get(k) for k in ("name", "set_name", "number", "language", "variant")},
        "product_type": st["product_type"],
        "grade": f"{st.get('grading_company')} {st.get('grade')}" if st["product_type"] == "graded" else None,
        "condition": st.get("condition"),
        "verdict": result["verdict"]["label"],
        "deal_pct": result["verdict"]["deal_pct_display"],
        "currency": result["currency"],
        "market_price": result["market_price"]["total"],
        "total_cost": result["total_cost"]["total"],
        "quantity": result["market_price"]["quantity"],
        "price_source": result["price_source"]["name"],
        "price_updated": result["price_source"]["updated_at"][:10],
        "confidence": f"{result['confidence']['level']}: {result['confidence']['reason']}",
        "notes": result["notes"],
    }


# ---------- entry points ----------

def start_check(d: Deps, ai: AiClient | None, text: str, defer_explain: bool = False) -> DealCheck:
    check = DealCheck(title=text.strip()[:120] or "Deal check", input_text=text, status="error",
                      state_json="{}", created_at=d.now, updated_at=d.now)
    d.session.add(check)
    d.session.flush()
    _msg(d, check, "user", "text", text)
    if ai is None:
        _finish(d, check, "error", "The OpenAI API key is missing in backend/.env, so I can't read listings yet.",
                kind="error")
        d.session.commit()
        return check
    if not budget_left(d.session, d.now):
        _finish(d, check, "error", "Today's AI budget is used up, so I can't read listings until tomorrow "
                "(midnight UTC). You can still check a price with the manual form at /test.", kind="error")
        d.session.commit()
        return check
    try:
        x, usage = ai.extract(text)
    except AiError as exc:
        _finish(d, check, "error", exc.user_message, kind="error")
        d.session.commit()
        return check
    log_usage(d.session, check.id, "extract", usage, d.now)
    check.extracted_json = x.model_dump_json()
    st = state_from_extraction(x)
    st["not_pokemon"] = not x.is_pokemon_tcg_listing
    st["bundle"] = x.is_bundle_of_different_items
    check.title = _title(st, text)
    check.state_json = json.dumps(st)
    advance(d, check, ai, defer_explain)
    return check


class AnswerError(ValueError):
    pass


def answer(d: Deps, ai: AiClient | None, check: DealCheck, value: str, defer_explain: bool = False) -> DealCheck:
    if not check.pending_json:
        raise AnswerError("This check isn't waiting for an answer.")
    q = json.loads(check.pending_json)
    st = json.loads(check.state_json)
    field, value = q["field"], value.strip()
    allowed = {o["value"] for o in q["options"]}
    # "Not listed": typed text instead of a tapped card/product becomes a fresh lookup (F9).
    if field in ("tcgdex_id", "tcgplayer_id") and value not in allowed:
        field, q = "lookup_text", {**q, "options": []}
    if allowed and value not in allowed and not q["allow_text"]:
        raise AnswerError("Please pick one of the options.")
    if field in ("asking_price",) and _clean_money(value) is None:
        raise AnswerError("Please enter a number like 130 or 130.50.")
    if field == "grade" and not re.fullmatch(r"10|[1-9](\.5)?", value):
        raise AnswerError("Please enter a grade from 1 to 10 (e.g. 9.5).")
    if field == "lookup_text" and len(value) < 2:
        raise AnswerError("Please type a little more.")

    label = next((o["label"] for o in q["options"] if o["value"] == value), value)
    _msg(d, check, "user", "text", label)
    if field == "asking_price":
        value = _clean_money(value)
    if field == "tcgdex_id":
        st["card_label"] = label
    st[field] = value
    if field == "language":
        st.pop("tcgdex_id", None)
    check.pending_json = None
    check.state_json = json.dumps(st)
    advance(d, check, ai, defer_explain)
    return check


# What else must be re-asked when an answer changes (F8). Only fields the app actually asked can change.
CHANGE_CLEARS = {
    "product_type": ["tcgdex_id", "tcgplayer_id", "card_label", "candidate_ids", "grading_company", "grade",
                     "variant", "condition"],
    "language": ["tcgdex_id", "tcgplayer_id", "card_label", "candidate_ids", "variant"],
    "tcgdex_id": ["card_label", "candidate_ids", "variant", "lookup_text"],
    "tcgplayer_id": ["card_label", "candidate_ids", "lookup_text"],
    "lookup_text": ["tcgdex_id", "tcgplayer_id", "card_label", "candidate_ids", "variant"],
    "grading_company": [], "grade": [], "asking_price": [], "currency": [], "price_basis": [],
    "condition": [], "variant": [],
}


def change_answer(d: Deps, ai: AiClient | None, check: DealCheck, field: str,
                  defer_explain: bool = False) -> DealCheck:
    """Re-open one earlier question: clear it (and what depends on it) and ask again."""
    asked = set()
    for m in d.session.scalars(select(CheckMessage).where(CheckMessage.check_id == check.id,
                                                          CheckMessage.kind == "question")):
        if m.payload_json:
            asked.add(json.loads(m.payload_json).get("field"))
    if field not in CHANGE_CLEARS or field not in asked:
        raise AnswerError("That answer can't be changed.")
    st = json.loads(check.state_json)
    for f in [field, *CHANGE_CLEARS[field]]:
        st.pop(f, None)
    if field == "currency":  # don't re-apply the bare-$ default (decision 29): ask properly this time
        st["currency_default_declined"] = True
    if field == "lookup_text":  # a typed card code: re-ask which card instead
        st.pop("tcgdex_id", None)
    check.state_json = json.dumps(st)
    check.result_json = None
    check.pending_json = None
    _msg(d, check, "user", "text", "Change my answer")
    advance(d, check, ai, defer_explain)
    return check


def check_out(session: Session, check: DealCheck) -> dict:
    msgs = session.scalars(select(CheckMessage).where(CheckMessage.check_id == check.id)
                           .order_by(CheckMessage.id)).all()
    return {
        "id": check.id, "title": check.title, "status": check.status,
        "created_at": check.created_at.isoformat(),
        "pending": json.loads(check.pending_json) if check.pending_json else None,
        "messages": [{"id": m.id, "role": m.role, "kind": m.kind, "text": m.text,
                      "payload": json.loads(m.payload_json) if m.payload_json else None} for m in msgs],
    }


def list_checks(session: Session, limit: int = 50) -> list[dict]:
    rows = session.scalars(select(DealCheck).order_by(DealCheck.id.desc()).limit(limit)).all()
    out = []
    for c in rows:
        result = json.loads(c.result_json) if c.result_json else {}
        verdict = result.get("verdict", {}).get("label")
        item = result.get("item") if c.status == "priced" else None
        # The card behind a priced check, so the first screen can show recent cards (critique F24).
        card = ({"name": item.get("name"), "set_name": item.get("set_name"), "number": item.get("number"),
                 "image_url": item.get("image_url"), "verdict_code": result.get("verdict", {}).get("code"),
                 # F14: the history list shows what you'd pay; display strings straight from the price check
                 "total_cost": result.get("total_cost", {}).get("total"), "currency": result.get("currency"),
                 # decision 28: graded checks show as small slabs in History
                 "grading_company": item.get("grading_company"), "grade": item.get("grade")}
                if item else None)
        out.append({"id": c.id, "title": c.title, "status": c.status, "verdict": verdict,
                    "created_at": c.created_at.isoformat(), "card": card})
    return out


def usage_today(session: Session, now: datetime) -> dict:
    n = session.scalar(select(func.count(AiUsageLog.id)).where(
        AiUsageLog.created_at >= now.replace(hour=0, minute=0, second=0, microsecond=0)))
    spent, budget = spent_today_usd(session, now), ai_config().daily_usd
    pct = int(spent / budget * 100) if budget > 0 else 0
    return {"calls": n or 0, "spent_usd": str(spent), "daily_budget_usd": str(budget),
            "percent_used": min(pct, 100)}

