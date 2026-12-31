"""Desk settings. Defaults are conservative; override with GROKDESK_* env vars."""

from __future__ import annotations

import os
from dataclasses import dataclass, fields
from pathlib import Path

DEFAULT_RPC_URL = "https://api.mainnet-beta.solana.com"


@dataclass(frozen=True)
class Settings:
    rpc_url: str = DEFAULT_RPC_URL
    desk_dir: Path = Path("var")

    # Paper account
    paper_start_sol: float = 1.0
    fee_bps: int = 125  # pump.fun trading fee assumption; check the current schedule

    # Risk limits (fractions of equity)
    max_trade_fraction: float = 0.02
    max_open_positions: int = 3
    max_trades_per_day: int = 20
    daily_loss_halt_fraction: float = 0.05
    drawdown_halt_fraction: float = 0.15

    # Safety thresholds
    top10_warn_fraction: float = 0.20
    top10_fail_fraction: float = 0.25
    creator_warn_fraction: float = 0.05
    liquidity_multiple: int = 10  # curve SOL must be >= this many times the trade size

    # Exit rules
    stop_loss_pct: float = 30.0
    take_profit_pct: float = 120.0
    trailing_stop_pct: float = 35.0
    max_hold_seconds: int = 3600

    @property
    def ledger_path(self) -> Path:
        return self.desk_dir / "ledger.sqlite"

    @property
    def kill_file(self) -> Path:
        return self.desk_dir / "KILL"

    @classmethod
    def from_env(cls, environ: dict[str, str] | None = None) -> Settings:
        env = os.environ if environ is None else environ
        values: dict[str, object] = {}
        for f in fields(cls):
            raw = env.get(f"GROKDESK_{f.name.upper()}")
            if raw is None or raw == "":
                continue
            default = getattr(cls, f.name)
            if isinstance(default, Path):
                values[f.name] = Path(raw)
            elif isinstance(default, bool):
                values[f.name] = raw.lower() in {"1", "true", "yes"}
            elif isinstance(default, int):
                values[f.name] = int(raw)
            elif isinstance(default, float):
                values[f.name] = float(raw)
            else:
                values[f.name] = raw
        settings = cls(**values)  # type: ignore[arg-type]
        settings.validate()
        return settings

    def validate(self) -> None:
        if not 0 < self.max_trade_fraction <= 0.10:
            raise ValueError("max_trade_fraction must be in (0, 0.10]")
        if not 0 < self.daily_loss_halt_fraction <= 0.20:
            raise ValueError("daily_loss_halt_fraction must be in (0, 0.20]")
        if not 0 <= self.fee_bps < 1000:
            raise ValueError("fee_bps must be in [0, 1000)")
        if self.top10_warn_fraction > self.top10_fail_fraction:
            raise ValueError("top10_warn_fraction must not exceed top10_fail_fraction")
        if self.max_open_positions < 1 or self.max_trades_per_day < 1:
            raise ValueError("position and trade limits must be at least 1")
