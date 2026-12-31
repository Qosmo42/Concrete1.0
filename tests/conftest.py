from __future__ import annotations

import base64
from dataclasses import replace
from typing import Any

import pytest
from solders.pubkey import Pubkey

from grokdesk import pumpfun
from grokdesk.config import Settings
from grokdesk.ledger import Ledger
from grokdesk.pumpfun import CurveState


class FakeChain:
    """In-memory stand-in for the Solana RPC. Only read methods exist."""

    def __init__(self) -> None:
        self.mint = str(Pubkey.new_unique())
        self.creator = str(Pubkey.new_unique())
        curve, _ = pumpfun.apply_buy(pumpfun.fresh_curve(self.creator), 5 * pumpfun.LAMPORTS_PER_SOL, 0)
        self.curve: CurveState = curve
        self.mint_authority: str | None = None
        self.freeze_authority: str | None = None
        self.token_program = pumpfun.TOKEN_PROGRAM_ID
        self.extensions: list[dict[str, Any]] = []
        self.supply = 1_000_000_000_000_000
        self.holders: list[tuple[str, int]] = []
        self.fail: set[str] = set()
        self.calls: list[str] = []

    def set_price_factor(self, factor: float) -> None:
        """Scale virtual SOL to move the spot price (and real SOL with it)."""
        c = self.curve
        self.curve = replace(
            c,
            virtual_sol_reserves=int(c.virtual_sol_reserves * factor),
            real_sol_reserves=max(0, int(c.real_sol_reserves * factor)),
        )

    def call(self, method: str, params: list[Any]) -> Any:
        from grokdesk.rpc import READ_METHODS, ForbiddenMethod, RpcError

        self.calls.append(method)
        if method not in READ_METHODS:
            raise ForbiddenMethod(method)
        if method in self.fail:
            raise RpcError(f"{method} unavailable")
        if method == "getSlot":
            return 123
        if method == "getAccountInfo":
            address, opts = params
            if address == self.mint and opts.get("encoding") == "jsonParsed":
                info: dict[str, Any] = {
                    "mintAuthority": self.mint_authority,
                    "freezeAuthority": self.freeze_authority,
                    "supply": str(self.supply),
                    "decimals": 6,
                }
                if self.extensions:
                    info["extensions"] = self.extensions
                return {"value": {"owner": self.token_program, "data": {"parsed": {"info": info}}}}
            if address == pumpfun.bonding_curve_address(self.mint):
                data = base64.b64encode(pumpfun.encode_curve(self.curve)).decode()
                return {"value": {"owner": pumpfun.PUMP_PROGRAM_ID, "data": [data, "base64"]}}
            return {"value": None}
        if method == "getTokenSupply":
            return {"value": {"amount": str(self.supply), "decimals": 6}}
        if method == "getTokenLargestAccounts":
            curve_ata = pumpfun.associated_token_address(
                pumpfun.bonding_curve_address(self.mint), self.mint, self.token_program
            )
            rows = [{"address": curve_ata, "amount": str(self.curve.real_token_reserves)}]
            rows += [{"address": a, "amount": str(n)} for a, n in self.holders]
            return {"value": sorted(rows, key=lambda r: -int(r["amount"]))[:20]}
        raise AssertionError(f"unexpected method {method}")

    def holder_ata(self, owner: str) -> str:
        return pumpfun.associated_token_address(owner, self.mint, self.token_program)


@pytest.fixture
def chain() -> FakeChain:
    return FakeChain()


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(desk_dir=tmp_path / "var", rpc_url="https://rpc.invalid")


@pytest.fixture
def ledger(settings) -> Ledger:
    led = Ledger(settings.ledger_path)
    yield led
    led.close()
