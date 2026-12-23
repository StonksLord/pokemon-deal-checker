from datetime import timedelta
from decimal import Decimal as D

import pytest

from app.core.confidence import ConfidenceInput, Level, assess
from app.core.money import loads_decimal, money_display, pct_display, to_decimal
from app.core.verdict import default_config

CFG = default_config()
FRESH = timedelta(hours=12)


def c(**kw):
    base = dict(product_type="raw", language="en", price_age=FRESH)
    return assess(ConfidenceInput(**(base | kw)), CFG)


def test_en_raw_fresh_is_high():
    assert c().level is Level.HIGH


def test_ja_raw_is_always_low():
    r = c(language="ja")
    assert r.level is Level.LOW
    assert "Japanese" in r.reason


def test_ja_graded_not_automatically_low():
    assert c(product_type="graded", language="ja", source_confidence="high", weekly_sales=D("5")).level is Level.HIGH


def test_condition_unknown_is_low():
    assert c(condition_unknown=True).level is Level.LOW


@pytest.mark.parametrize("hours, level", [(48, Level.HIGH), (49, Level.MEDIUM), (24 * 7, Level.MEDIUM), (24 * 7 + 1, Level.LOW)])
def test_age_boundaries(hours, level):
    assert c(price_age=timedelta(hours=hours)).level is level


@pytest.mark.parametrize("sc, level", [("high", Level.HIGH), ("medium", Level.MEDIUM), ("low", Level.LOW), ("weird", Level.LOW)])
def test_source_confidence(sc, level):
    assert c(product_type="graded", source_confidence=sc, weekly_sales=D("10")).level is level


def test_low_volume_grade_is_low():
    r = c(product_type="graded", source_confidence="high", weekly_sales=D("0.5"))
    assert r.level is Level.LOW
    assert "once a week" in r.reason


def test_worst_reason_wins():
    r = c(product_type="graded", source_confidence="medium", weekly_sales=D("0"))
    assert r.level is Level.LOW
    assert len(r.reasons) == 2


def test_to_decimal_rejects_float():
    with pytest.raises(TypeError):
        to_decimal(0.1)
    assert to_decimal("0.1") + to_decimal("0.2") == D("0.3")


def test_display_rounding_half_up():
    assert money_display(D("1.005")) == "1.01"
    assert pct_display(D("18.75")) == "18.8"
    assert pct_display(D("9.996")) == "10.0"


def test_json_parses_to_decimal():
    assert loads_decimal('{"rate": 4.1801}')["rate"] == D("4.1801")
