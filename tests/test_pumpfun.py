from dataclasses import replace

import pytest
from solders.pubkey import Pubkey

from grokdesk import pumpfun
from grokdesk.pumpfun import LAMPORTS_PER_SOL, CurveError


def test_discriminator_matches_anchor_account_name():
    assert pumpfun.CURVE_DISCRIMINATOR.hex() == "17b7f83760d8ac60"


def test_encode_decode_round_trip():
    curve = pumpfun.fresh_curve(str(Pubkey.new_unique()))
    assert pumpfun.decode_curve(pumpfun.encode_curve(curve)) == curve


def test_decode_rejects_wrong_account():
    with pytest.raises(CurveError):
        pumpfun.decode_curve(b"\x00" * 81)
    with pytest.raises(CurveError):
        pumpfun.decode_curve(pumpfun.CURVE_DISCRIMINATOR + b"\x00" * 4)


def test_fresh_curve_price_is_about_28_nanosol_per_token():
    price = pumpfun.fresh_curve().spot_price_lamports / LAMPORTS_PER_SOL
    assert 0.000000027 < float(price) < 0.000000029


def test_buy_then_sell_loses_only_fees_and_rounding():
    curve = pumpfun.fresh_curve()
    after, tokens = pumpfun.apply_buy(curve, LAMPORTS_PER_SOL, 100)
    back = pumpfun.sell_quote(after, tokens, 100)
    assert 0.97 * LAMPORTS_PER_SOL < back < LAMPORTS_PER_SOL


def test_zero_fee_round_trip_never_creates_value():
    curve = pumpfun.fresh_curve()
    for sol in (1, 10_000, LAMPORTS_PER_SOL, 50 * LAMPORTS_PER_SOL):
        after, tokens = pumpfun.apply_buy(curve, sol, 0)
        assert pumpfun.sell_quote(after, tokens, 0) <= sol


def test_buy_is_capped_by_real_reserves_and_completes_curve():
    after, tokens = pumpfun.apply_buy(pumpfun.fresh_curve(), 500 * LAMPORTS_PER_SOL, 0)
    assert tokens == pumpfun.INITIAL_REAL_TOKEN_RESERVES
    assert after.complete
    with pytest.raises(CurveError):
        pumpfun.buy_quote(after, LAMPORTS_PER_SOL, 0)


def test_graduation_progress():
    assert pumpfun.fresh_curve().graduation_progress == 0
    half = replace(pumpfun.fresh_curve(), real_token_reserves=pumpfun.INITIAL_REAL_TOKEN_RESERVES // 2)
    assert abs(float(half.graduation_progress) - 0.5) < 1e-9


def test_invalid_mint_is_rejected():
    with pytest.raises(CurveError):
        pumpfun.bonding_curve_address("not-a-mint")


def test_creator_profile_link():
    assert pumpfun.CREATOR_PROFILE_URL == "https://pump.fun/u/Corki_0x"
    assert pumpfun.coin_url("abc") == "https://pump.fun/coin/abc"
