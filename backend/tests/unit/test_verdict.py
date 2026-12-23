from decimal import Decimal as D

import pytest

from app.core.verdict import Cutoffs, Verdict, classify, default_config, evaluate, load_config

CUT = Cutoffs(suspicious_min=D("40"), good_min=D("10"), overpriced_max=D("-10"))


def run(market, asking, shipping="0", fees="0", qty=1):
    return evaluate(
        market_unit_price=D(market), quantity=qty, asking_total=D(asking),
        shipping=D(shipping), extra_fees=D(fees), cutoffs=CUT,
    )


def test_spec_example():
    # SPEC §7: market RM160, total cost RM130 -> 18.75%, good deal
    r = run("160", "130")
    assert r.deal_pct == D("18.75")
    assert r.verdict is Verdict.GOOD


@pytest.mark.parametrize(
    "pct, expected",
    [
        ("40", Verdict.SUSPICIOUS),       # 40 or more
        ("39.999", Verdict.GOOD),         # just below 40
        ("10", Verdict.GOOD),             # 10 is good, not fair
        ("9.999", Verdict.FAIR),          # just below 10
        ("0", Verdict.FAIR),
        ("-9.999", Verdict.FAIR),         # above -10
        ("-10", Verdict.OVERPRICED),      # -10 or lower
        ("-10.001", Verdict.OVERPRICED),
        ("100", Verdict.SUSPICIOUS),
    ],
)
def test_cutoff_boundaries(pct, expected):
    assert classify(D(pct), CUT) is expected


def test_cutoffs_use_unrounded_pct():
    # 9.996% would display as "10.0" but must still be Fair
    assert classify(D("9.996"), CUT) is Verdict.FAIR


def test_exact_boundary_through_maths():
    # market 100, cost 90 -> exactly 10% -> good
    assert run("100", "90").verdict is Verdict.GOOD
    # market 100, cost 110 -> exactly -10% -> overpriced
    assert run("100", "110").verdict is Verdict.OVERPRICED
    # market 100, cost 60 -> exactly 40% -> suspicious
    assert run("100", "60").verdict is Verdict.SUSPICIOUS


def test_shipping_and_fees_are_added():
    r = run("200", "150", shipping="20", fees="10")
    assert r.total_cost == D("180")
    assert r.deal_pct == D("10")
    assert r.verdict is Verdict.GOOD


def test_shipping_can_flip_verdict():
    assert run("100", "89").verdict is Verdict.GOOD
    assert run("100", "89", shipping="2").verdict is Verdict.FAIR


def test_quantity_multiplies_market():
    # 3 cards at market 50 each = 150; paying 120 total -> 20%
    r = run("50", "120", qty=3)
    assert r.market_total == D("150")
    assert r.deal_pct == D("20")


def test_decimal_precision_no_float_drift():
    r = run("0.30", "0.10", shipping="0.20")
    assert r.total_cost == D("0.30")
    assert r.deal_pct == D("0")


@pytest.mark.parametrize("bad", [{"qty": 0}, {"market": "0"}, {"market": "-5"}, {"shipping": "-1"}, {"asking": "-1"}])
def test_invalid_inputs_rejected(bad):
    args = {"market": "100", "asking": "50", "shipping": "0", "qty": 1} | bad
    with pytest.raises(ValueError):
        run(args["market"], args["asking"], shipping=args["shipping"], qty=args["qty"])


def test_config_file_loads_and_is_ordered():
    cfg = default_config()
    assert cfg.cutoffs.suspicious_min == D("40")
    assert cfg.cutoffs.good_min == D("10")
    assert cfg.cutoffs.overpriced_max == D("-10")


def test_misordered_cutoffs_rejected(tmp_path):
    p = tmp_path / "v.toml"
    p.write_text(
        '[cutoffs]\nsuspicious_min="10"\ngood_min="40"\noverpriced_max="-10"\n'
        "[freshness]\nhigh_max_hours=48\nmedium_max_days=7\nunpriceable_after_days=30\n"
        '[volume]\nmin_weekly_sales="1"\n'
    )
    with pytest.raises(ValueError):
        load_config(p)
