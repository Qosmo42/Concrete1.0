"""pump.fun bonding-curve reads and constant-product math.

Everything here is read-only or pure arithmetic. Nothing builds, signs or
sends a transaction. Amounts are integers in base units: lamports for SOL
(1 SOL = 10**9) and raw token units (pump.fun tokens use 6 decimals).
"""

from __future__ import annotations

import base64
import hashlib
import struct
from dataclasses import asdict, dataclass, replace
from decimal import Decimal
from typing import Any, Protocol

from solders.pubkey import Pubkey

PUMP_FUN_URL = "https://pump.fun"
CREATOR_PROFILE_URL = "https://pump.fun/u/Corki_0x"
PUMP_PROGRAM_ID = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P"
TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"  # noqa: S105 - public program address
TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"  # noqa: S105
ASSOCIATED_TOKEN_PROGRAM_ID = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"  # noqa: S105

LAMPORTS_PER_SOL = 1_000_000_000
TOKEN_DECIMALS = 6

# Launch parameters of a fresh pump.fun curve (base units).
INITIAL_VIRTUAL_TOKEN_RESERVES = 1_073_000_000_000_000
INITIAL_VIRTUAL_SOL_RESERVES = 30_000_000_000
INITIAL_REAL_TOKEN_RESERVES = 793_100_000_000_000

CURVE_DISCRIMINATOR = hashlib.sha256(b"account:BondingCurve").digest()[:8]
_CURVE_CORE = struct.Struct("<QQQQQ?")


class Rpc(Protocol):
    def call(self, method: str, params: list[Any]) -> Any: ...


class CurveError(ValueError):
    """The account is missing or is not a pump.fun bonding curve."""


@dataclass(frozen=True)
class CurveState:
    virtual_token_reserves: int
    virtual_sol_reserves: int
    real_token_reserves: int
    real_sol_reserves: int
    token_total_supply: int
    complete: bool
    creator: str | None = None

    @property
    def spot_price_lamports(self) -> Decimal:
        """Lamports per whole token (10**6 raw units) at the current curve point."""
        if self.virtual_token_reserves == 0:
            return Decimal(0)
        return Decimal(self.virtual_sol_reserves) * Decimal(10**TOKEN_DECIMALS) / Decimal(self.virtual_token_reserves)

    @property
    def graduation_progress(self) -> Decimal:
        """0 at launch, 1 when every curve token has been bought."""
        if self.complete:
            return Decimal(1)
        sold = INITIAL_REAL_TOKEN_RESERVES - self.real_token_reserves
        progress = Decimal(sold) / Decimal(INITIAL_REAL_TOKEN_RESERVES)
        return max(Decimal(0), min(Decimal(1), progress))

    def to_json(self) -> dict[str, Any]:
        data = asdict(self)
        data["spot_price_sol_per_token"] = str((self.spot_price_lamports / LAMPORTS_PER_SOL).normalize())
        data["graduation_progress"] = str(round(self.graduation_progress, 4))
        return data


def coin_url(mint: str) -> str:
    return f"{PUMP_FUN_URL}/coin/{mint}"


def validate_mint(mint: str) -> str:
    try:
        Pubkey.from_string(mint)
    except ValueError as exc:
        raise CurveError(f"not a valid Solana address: {mint!r}") from exc
    return mint


def bonding_curve_address(mint: str) -> str:
    pda, _ = Pubkey.find_program_address(
        [b"bonding-curve", bytes(Pubkey.from_string(validate_mint(mint)))],
        Pubkey.from_string(PUMP_PROGRAM_ID),
    )
    return str(pda)


def associated_token_address(owner: str, mint: str, token_program: str) -> str:
    pda, _ = Pubkey.find_program_address(
        [
            bytes(Pubkey.from_string(owner)),
            bytes(Pubkey.from_string(token_program)),
            bytes(Pubkey.from_string(mint)),
        ],
        Pubkey.from_string(ASSOCIATED_TOKEN_PROGRAM_ID),
    )
    return str(pda)


def decode_curve(data: bytes) -> CurveState:
    if len(data) < 8 + _CURVE_CORE.size:
        raise CurveError(f"curve account too short: {len(data)} bytes")
    if data[:8] != CURVE_DISCRIMINATOR:
        raise CurveError("account discriminator is not BondingCurve")
    vt, vs, rt, rs, supply, complete = _CURVE_CORE.unpack_from(data, 8)
    creator = None
    start = 8 + _CURVE_CORE.size
    if len(data) >= start + 32:
        raw = data[start : start + 32]
        if any(raw):
            creator = str(Pubkey.from_bytes(raw))
    return CurveState(vt, vs, rt, rs, supply, bool(complete), creator)


def encode_curve(state: CurveState) -> bytes:
    """Inverse of decode_curve. Used by tests and replay fixtures."""
    body = _CURVE_CORE.pack(
        state.virtual_token_reserves,
        state.virtual_sol_reserves,
        state.real_token_reserves,
        state.real_sol_reserves,
        state.token_total_supply,
        state.complete,
    )
    creator = bytes(Pubkey.from_string(state.creator)) if state.creator else bytes(32)
    return CURVE_DISCRIMINATOR + body + creator


def fetch_curve(rpc: Rpc, mint: str) -> CurveState:
    address = bonding_curve_address(mint)
    result = rpc.call("getAccountInfo", [address, {"encoding": "base64"}])
    value = (result or {}).get("value")
    if not value:
        raise CurveError(f"no bonding curve account for {mint} (not a pump.fun coin?)")
    if value.get("owner") != PUMP_PROGRAM_ID:
        raise CurveError("curve account is not owned by the pump.fun program")
    return decode_curve(base64.b64decode(value["data"][0], validate=True))


def _net_of_fee(amount: int, fee_bps: int) -> int:
    if not 0 <= fee_bps < 10_000:
        raise ValueError("fee_bps must be in [0, 10000)")
    return amount * (10_000 - fee_bps) // 10_000


def buy_quote(curve: CurveState, sol_in: int, fee_bps: int) -> int:
    """Raw tokens received for `sol_in` lamports, after the trading fee."""
    if curve.complete:
        raise CurveError("curve is complete (graduated); it no longer trades on the curve")
    if sol_in <= 0:
        raise ValueError("sol_in must be positive")
    net = _net_of_fee(sol_in, fee_bps)
    k = curve.virtual_sol_reserves * curve.virtual_token_reserves
    new_vt = -(-k // (curve.virtual_sol_reserves + net))  # ceil: rounds against the buyer
    return min(curve.virtual_token_reserves - new_vt, curve.real_token_reserves)


def sell_quote(curve: CurveState, tokens_in: int, fee_bps: int) -> int:
    """Lamports received for selling `tokens_in` raw tokens, after the trading fee."""
    if curve.complete:
        raise CurveError("curve is complete (graduated); it no longer trades on the curve")
    if tokens_in <= 0:
        raise ValueError("tokens_in must be positive")
    k = curve.virtual_sol_reserves * curve.virtual_token_reserves
    new_vs = -(-k // (curve.virtual_token_reserves + tokens_in))  # ceil: rounds against the seller
    gross = min(curve.virtual_sol_reserves - new_vs, curve.real_sol_reserves)
    return _net_of_fee(gross, fee_bps)


def apply_buy(curve: CurveState, sol_in: int, fee_bps: int) -> tuple[CurveState, int]:
    tokens = buy_quote(curve, sol_in, fee_bps)
    net = _net_of_fee(sol_in, fee_bps)
    new = replace(
        curve,
        virtual_token_reserves=curve.virtual_token_reserves - tokens,
        virtual_sol_reserves=curve.virtual_sol_reserves + net,
        real_token_reserves=curve.real_token_reserves - tokens,
        real_sol_reserves=curve.real_sol_reserves + net,
    )
    return replace(new, complete=new.real_token_reserves == 0), tokens


def fresh_curve(creator: str | None = None) -> CurveState:
    """A curve exactly as pump.fun launches it. Useful for tests and examples."""
    return CurveState(
        INITIAL_VIRTUAL_TOKEN_RESERVES,
        INITIAL_VIRTUAL_SOL_RESERVES,
        INITIAL_REAL_TOKEN_RESERVES,
        0,
        1_000_000_000_000_000,
        False,
        creator,
    )
