"""
main.py — CLI entry point for the forex paper-trading system.

Run one complete tick:
    1. Load config
    2. Fetch live price data from Twelve Data
    3. Load/restore portfolio state
    4. Check open positions (stop-loss / take-profit)
    5. Run CONFLUENCE engine (5 strategies, regime filter, scoring)
    6. Validate signal through RiskManager
    7. Execute trade(s) via PaperEngine
    8. Log trade to SQLite
    9. Persist portfolio state
   10. Print summary

Usage:
    python main.py                          # run one tick with defaults
    python main.py --config path/to.yaml    # custom config
    python main.py --dry-run                # fetch + evaluate only, no trade
"""

from __future__ import annotations

import argparse
import logging
import sys
from datetime import datetime, timezone
from pathlib import Path

import yaml  # type: ignore[import-untyped]

from data.twelvedata import TwelveDataProvider
from risk.risk_manager import RiskManager
from strategies.confluence import compute_confluence, signal_grade
from storage.trade_log import TradeLogger
from trading.engine import PaperEngine
from trading.portfolio import Portfolio

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

def _setup_logging(level: str = "INFO"):
    logging.basicConfig(
        level=getattr(logging, level.upper(), logging.INFO),
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )


# ---------------------------------------------------------------------------
# Config loader
# ---------------------------------------------------------------------------

def load_config(path: str = "config.yaml") -> dict:
    p = Path(path)
    if not p.exists():
        print(f"❌ Config not found: {p.resolve()}", file=sys.stderr)
        sys.exit(1)
    with open(p) as f:
        cfg = yaml.safe_load(f)
    return cfg


# ---------------------------------------------------------------------------
# Indicator snapshot helper (for the per-tick log)
# ---------------------------------------------------------------------------

def _last_val(arr, nd: int = 6):
    """Last non-None value of an indicator array, rounded."""
    if not arr:
        return None
    for v in reversed(arr):
        if v is not None:
            return round(float(v), nd)
    return None


def _indicator_snapshot(ind: dict) -> dict:
    """Flatten the confluence indicator arrays to a latest-value dict."""
    if not ind:
        return {}
    bb = ind.get("bb") or {}
    macd = ind.get("macd") or {}
    stoch = ind.get("stoch") or {}
    return {
        "atr": _last_val(ind.get("atr")),
        "adx": _last_val(ind.get("adx")),
        "rsi": _last_val(ind.get("rsi")),
        "ema9": _last_val(ind.get("ema9")),
        "ema21": _last_val(ind.get("ema21")),
        "ema50": _last_val(ind.get("ema50")),
        "macd": _last_val(macd.get("macd")),
        "macd_signal": _last_val(macd.get("signal")),
        "macd_hist": _last_val(macd.get("hist")),
        "bb_upper": _last_val(bb.get("upper")),
        "bb_mid": _last_val(bb.get("mid")),
        "bb_lower": _last_val(bb.get("lower")),
        "stoch_k": _last_val(stoch.get("k")),
        "stoch_d": _last_val(stoch.get("d")),
    }


# ---------------------------------------------------------------------------
# Orchestrator — one complete tick
# ---------------------------------------------------------------------------

def run_tick(config: dict, dry_run: bool = False) -> str:
    """
    Execute one full tick of the paper-trading system.

    Returns a human-readable summary string for logging / Telegram.
    """
    tc = config["trading"]
    symbol = tc["symbol"]
    interval = tc.get("timeframe", "1min")
    bars = int(tc.get("bars_to_fetch", 50))

    # ── Initialise components ──
    # Use project-root-absolute paths for ALL state (portfolio + trades.db) so
    # the bot reads/writes ONE canonical location regardless of the process
    # CWD. Fix: cron runs from ~/.hermes/scripts/ (CWD-relative paths there),
    # while manual runs used the project dir — creating two divergent states.
    _project_root = Path(__file__).resolve().parent
    provider = TwelveDataProvider(
        api_key=config["data_provider"]["api_key"],
        base_url=config["data_provider"].get(
            "base_url", "https://api.twelvedata.com"
        ),
    )
    portfolio = Portfolio(config, state_path=str(_project_root / "portfolio_state.json"))
    risk_mgr = RiskManager(config)
    # Resolve the trade-log path against the project root so it can't land in
    # an arbitrary CWD. (config log_file is a bare "trades.db".)
    _log_file = config["logging"].get("log_file", "trades.db")
    if not Path(_log_file).is_absolute():
        _log_file = str(_project_root / _log_file)
    trade_log = TradeLogger(_log_file)
    engine = PaperEngine(config, portfolio, risk_mgr, trade_log)

    summary_parts = [f"🤖 Tick — {symbol} ({interval})"]

    try:
        # ── 1. Fetch live data ──
        quote = provider.get_quote(symbol)
        candles = provider.get_candles(symbol, interval, bars)

        mid_price = quote.mid
        last_candle = candles[-1] if candles else None

        summary_parts.append(
            f"mid={mid_price:.5f} "
            f"bid={quote.bid:.5f} ask={quote.ask:.5f}"
        )
        if last_candle:
            summary_parts.append(
                f"candle={last_candle.timestamp.strftime('%H:%M')} "
                f"O={last_candle.open:.5f} H={last_candle.high:.5f} "
                f"L={last_candle.low:.5f} C={last_candle.close:.5f}"
            )

        # ── 2. Run confluence engine (5 strategies + regime) ──
        # Read min_confluence from config (a single strategy can no longer
        # trade on its own — the engine requires 2 distinct strategies).
        min_conf = float(config.get("strategy", {}).get("min_confluence", 1.4))
        confluence = compute_confluence(
            candles,
            min_confluence=min_conf,
        )

        regime = confluence.regime
        signals = confluence.signals
        ind = confluence.indicators

        # Latest ATR value for position sizing
        atr_arr = ind.get("atr", [])
        atr_value = atr_arr[-1] if atr_arr else None

        # Regime info
        emoji = {"RANGING": "〰️", "TRENDING": "📈", "VOLATILE": "⚠️"}
        regime_str = f"{emoji.get(regime.regime, '')} {regime.regime} ({regime.confidence:.0%})"
        summary_parts.append(f"📊 {regime_str}")

        # Best signal summary
        if signals:
            best = signals[-1]  # most recent
            grade = signal_grade(best.confluence)
            confirmed_flag = best.confirmed
            confirmed = "✅" if confirmed_flag else "🔶"
            strat_list = ", ".join(best.strategies)
            summary_parts.append(
                f"{confirmed} {best.signal_type} "
                f"(grade={grade}, score={best.confluence:.2f}, "
                f"strats=[{strat_list}])"
            )
        else:
            best = None
            confirmed_flag = False
            summary_parts.append("📊 No signal — waiting for confluence")

        # ── 3. Run engine tick ──
        trades_before = portfolio.total_trades
        leverage = float(tc.get("leverage", 30))
        engine_result = ""
        if dry_run:
            engine_result = "DRY RUN — no trades executed"
            summary_parts.append("🔍 DRY RUN — no trades executed")
        else:
            if signals and best:
                engine_result = engine.tick(
                    mid_price=mid_price,
                    candles=candles,
                    signal_direction=best.signal_type,
                    signal_reason=f"{best.signal_type} | "
                                  f"{', '.join(best.strategies)} | "
                                  f"grade={signal_grade(best.confluence)} "
                                  f"score={best.confluence:.2f}",
                    regime_info=regime.regime,
                    atr_value=atr_value,
                    confirmed=confirmed_flag,
                    confluence_score=best.confluence,
                )
            else:
                engine_result = engine.tick(
                    mid_price=mid_price,
                    candles=candles,
                    signal_direction=None,
                    signal_reason=f"No confluence signal | {regime.regime}",
                    regime_info=regime.regime,
                    atr_value=atr_value,
                )
            summary_parts.append(engine_result)

        # ── 3b. Per-tick instrumentation (ticks + candles tables) ──
        # Read-only additions: never touch the trade path or portfolio state.
        traded = 1 if portfolio.total_trades > trades_before else 0
        veto_reason = None
        if "Risk blocked:" in engine_result:
            veto_reason = engine_result.split("Risk blocked:", 1)[1].strip()

        margin_locked = sum(
            p.volume_quote / leverage for p in portfolio.open_positions
        )
        unrealised = sum(
            p.unrealised_pnl(mid_price) for p in portfolio.open_positions
        )
        equity = portfolio.balance + margin_locked + unrealised

        try:
            trade_log.log_candles(symbol, interval, candles)
            trade_log.log_tick({
                "ts": datetime.now(timezone.utc).isoformat(),
                "instance": _project_root.name,
                "pair": symbol,
                "timeframe": interval,
                "bid": quote.bid,
                "ask": quote.ask,
                "mid": mid_price,
                "signal_direction": best.signal_type if (signals and best) else None,
                "score": round(best.confluence, 4) if (signals and best) else None,
                "grade": signal_grade(best.confluence) if (signals and best) else None,
                "strategies": ", ".join(best.strategies) if (signals and best) else None,
                "regime": regime.regime,
                "regime_confidence": round(regime.confidence, 4),
                "raw_signals": confluence.raw_signals,
                **_indicator_snapshot(ind),
                "traded": traded,
                "veto_reason": veto_reason,
                "engine_result": engine_result,
                "balance": portfolio.balance,
                "margin_locked": margin_locked,
                "unrealised_pnl": unrealised,
                "equity": equity,
                "open_positions": len(portfolio.open_positions),
            })
        except Exception as exc:
            logging.getLogger(__name__).warning("tick-log write failed: %s", exc)

        # ── 4. Portfolio summary ──
        summary_parts.append(
            f"💰 equity=${equity:,.2f} "
            f"(free ${portfolio.balance:,.2f}, margin ${margin_locked:,.2f}) "
            f"open={len(portfolio.open_positions)} "
            f"trades={portfolio.total_trades} "
            f"WR={portfolio.win_rate():.1f}%"
        )

    except Exception as exc:
        logger = logging.getLogger(__name__)
        logger.exception("Tick failed")
        summary_parts.append(f"❌ Error: {exc}")
    finally:
        provider.close()
        trade_log.close()

    return " | ".join(summary_parts)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(
        description="Forex Paper-Trading System — one tick"
    )
    parser.add_argument(
        "--config",
        default="config.yaml",
        help="Path to config YAML (default: config.yaml)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Fetch + evaluate only — do not execute trades",
    )
    parser.add_argument(
        "--log-level",
        default="INFO",
        choices=["DEBUG", "INFO", "WARNING", "ERROR"],
        help="Logging verbosity (default: INFO)",
    )
    args = parser.parse_args()

    _setup_logging(args.log_level)
    config = load_config(args.config)
    result = run_tick(config, dry_run=args.dry_run)
    print(f"\n{result}")


if __name__ == "__main__":
    main()
