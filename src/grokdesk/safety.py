"""RISK audit: fail-closed on-chain checks for a pump.fun coin.

Each check returns PASS, WARN, FAIL or BLIND (no live data). The verdict is
KILL on any FAIL or BLIND, CONDITIONAL on any WARN, otherwise CLEAR.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from typing import Any

from grokdesk import pumpfun
from grokdesk.config import Settings
from grokdesk.pumpfun import CurveState, Rpc
from grokdesk.rpc import RpcError

PASS, WARN, FAIL, BLIND = "PASS", "WARN", "FAIL", "BLIND"
CLEAR, CONDITIONAL, KILL = "CLEAR", "CONDITIONAL", "KILL"

# Token-2022 extensions that can trap a holder (fees on transfer, forced
# transfers, blocked transfers, frozen-by-default accounts, pausing).
DANGEROUS_EXTENSIONS = frozenset(
    {
        "transferFeeConfig",
        "transferHook",
        "permanentDelegate",
        "nonTransferable",
        "defaultAccountState",
        "pausableConfig",
    }
)
HARMLESS_EXTENSIONS = frozenset({"metadataPointer", "tokenMetadata", "groupMemberPointer"})


def utc_now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


@dataclass
class Check:
    name: str
    status: str
    detail: str
    evidence: str = ""


@dataclass
class Audit:
    mint: str
    verdict: str
    checks: list[Check]
    ts_utc: str = field(default_factory=utc_now)

    @property
    def all_checks_completed(self) -> bool:
        return all(c.status != BLIND for c in self.checks)

    def to_json(self) -> dict[str, Any]:
        return {
            "mint": self.mint,
            "pump_fun": pumpfun.coin_url(self.mint),
            "verdict": self.verdict,
            "ts_utc": self.ts_utc,
            "all_checks_completed": self.all_checks_completed,
            "checks": [asdict(c) for c in self.checks],
        }


def verdict_for(checks: list[Check]) -> str:
    statuses = {c.status for c in checks}
    if statuses & {FAIL, BLIND}:
        return KILL
    if WARN in statuses:
        return CONDITIONAL
    return CLEAR


def _mint_checks(mint_info: dict[str, Any] | None) -> list[Check]:
    if not mint_info:
        return [
            Check(n, BLIND, "mint account unavailable")
            for n in ("mint_authority", "freeze_authority", "token_extensions")
        ]
    owner = mint_info.get("owner")
    info = mint_info.get("data", {}).get("parsed", {}).get("info", {})
    checks = []
    for key, name in (("mintAuthority", "mint_authority"), ("freezeAuthority", "freeze_authority")):
        holder = info.get(key)
        if holder:
            checks.append(Check(name, FAIL, f"{key} is still set to {holder}", "getAccountInfo(mint)"))
        else:
            checks.append(Check(name, PASS, f"{key} revoked", "getAccountInfo(mint)"))
    if owner == pumpfun.TOKEN_PROGRAM_ID:
        checks.append(Check("token_extensions", PASS, "classic SPL token, no extensions"))
    elif owner == pumpfun.TOKEN_2022_PROGRAM_ID:
        names = {e.get("extension", "?") for e in info.get("extensions", [])}
        bad = sorted(names & DANGEROUS_EXTENSIONS)
        unknown = sorted(names - DANGEROUS_EXTENSIONS - HARMLESS_EXTENSIONS)
        if bad:
            checks.append(Check("token_extensions", FAIL, f"dangerous Token-2022 extensions: {bad}"))
        elif unknown:
            checks.append(Check("token_extensions", WARN, f"unreviewed Token-2022 extensions: {unknown}"))
        else:
            checks.append(Check("token_extensions", PASS, f"Token-2022 with harmless extensions: {sorted(names)}"))
    else:
        checks.append(Check("token_extensions", FAIL, f"unknown token program {owner}"))
    return checks


def _curve_checks(curve: CurveState | None, size_lamports: int, settings: Settings) -> list[Check]:
    if curve is None:
        return [
            Check("curve_state", BLIND, "bonding curve unavailable"),
            Check("liquidity", BLIND, "bonding curve unavailable"),
        ]
    checks = []
    if curve.complete:
        checks.append(
            Check("curve_state", FAIL, "curve complete: coin has graduated off the bonding curve; out of desk scope")
        )
    else:
        progress = round(float(curve.graduation_progress) * 100, 1)
        checks.append(Check("curve_state", PASS, f"trading on curve, {progress}% to graduation"))
    need = size_lamports * settings.liquidity_multiple
    have = curve.real_sol_reserves
    if have >= need:
        checks.append(Check("liquidity", PASS, f"curve holds {have} lamports, need >= {need}"))
    else:
        checks.append(
            Check(
                "liquidity", FAIL, f"curve holds {have} lamports, need >= {need} ({settings.liquidity_multiple}x size)"
            )
        )
    return checks


def _holder_checks(
    mint: str,
    token_program: str | None,
    largest: list[dict[str, Any]] | None,
    supply: int | None,
    curve: CurveState | None,
    settings: Settings,
) -> list[Check]:
    if largest is None or not supply or token_program is None:
        return [
            Check("top10_concentration", BLIND, "holder data unavailable"),
            Check("creator_holdings", BLIND, "holder data unavailable"),
        ]
    curve_ata = pumpfun.associated_token_address(pumpfun.bonding_curve_address(mint), mint, token_program)
    others = [a for a in largest if a.get("address") != curve_ata]
    top10 = sum(int(a.get("amount", 0)) for a in others[:10]) / supply
    if top10 >= settings.top10_fail_fraction:
        status = FAIL
    elif top10 >= settings.top10_warn_fraction:
        status = WARN
    else:
        status = PASS
    checks = [
        Check(
            "top10_concentration", status, f"top 10 holders (curve excluded) own {top10:.1%}", "getTokenLargestAccounts"
        )
    ]

    if curve is None or curve.creator is None:
        checks.append(Check("creator_holdings", WARN, "creator unknown on this curve version"))
        return checks
    creator_ata = pumpfun.associated_token_address(curve.creator, mint, token_program)
    row = next((a for a in largest if a.get("address") == creator_ata), None)
    share = int(row["amount"]) / supply if row else 0.0
    status = WARN if share >= settings.creator_warn_fraction else PASS
    where = f"{share:.1%}" if row else "below the top-20 list"
    checks.append(Check("creator_holdings", status, f"creator {curve.creator} holds {where}"))
    return checks


def audit(rpc: Rpc, mint: str, size_lamports: int, settings: Settings) -> Audit:
    pumpfun.validate_mint(mint)

    def safe(method: str, params: list[Any]) -> Any:
        try:
            return rpc.call(method, params)
        except RpcError:
            return None

    mint_resp = safe("getAccountInfo", [mint, {"encoding": "jsonParsed"}])
    mint_info = (mint_resp or {}).get("value")
    try:
        curve: CurveState | None = pumpfun.fetch_curve(rpc, mint)
    except (pumpfun.CurveError, RpcError):
        curve = None
    largest_resp = safe("getTokenLargestAccounts", [mint])
    largest = (largest_resp or {}).get("value") if largest_resp else None
    supply_resp = safe("getTokenSupply", [mint])
    supply = int(supply_resp["value"]["amount"]) if supply_resp else None
    token_program = mint_info.get("owner") if mint_info else None

    checks = _mint_checks(mint_info)
    checks += _curve_checks(curve, size_lamports, settings)
    checks += _holder_checks(mint, token_program, largest, supply, curve, settings)
    return Audit(mint, verdict_for(checks), checks)
