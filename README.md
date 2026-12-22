# Forex Paper-Trading Bot

An automated **EUR/USD paper-trading bot** — it pulls live prices from Twelve Data, runs a confluence of five technical strategies, filters by market regime, enforces hard risk rules, and simulates trades against a virtual balance. No real money, no broker account, no orders leave the machine.

Written in plain Python (`requests` + `pyyaml` only). Designed to run as a single "tick" from cron: fetch → evaluate → execute → log.

## How it works

```
fetch candles (Twelve Data, 15min)
  → compute indicators (EMA 9/21/50, RSI, MACD, Bollinger Bands, Stochastic, ATR, ADX)
    → classify market regime (RANGING / TRENDING / VOLATILE)
      → run 5 strategies, filter by regime, score confluence
        → risk manager gates (position cap, SL, daily loss, cooldown)
          → simulate the trade (spread, ATR-based SL/TP, trailing stop)
            → log to SQLite (trades.db) + persist state (portfolio_state.json)
```

## Strategies

| Strategy | Logic | Confidence |
|---|---|---|
| EMA Cross | EMA9/21 crossover + ADX trend gate + RSI filter | 0.65–0.85 |
| MACD | MACD line/signal crossover + momentum filter | 0.70–0.90 |
| BB Bounce | Bollinger Band touch + RSI extreme (no squeeze) | 0.80 |
| RSI Reversal | RSI exits overbought/oversold + EMA bias | 0.78 |
| Stochastic | K/D crossover at extremes + BB midline bias | 0.68–0.82 |

Signals in the same direction within a 2-bar window are grouped and their confidence scores summed. If the total meets `strategy.min_confluence` (default `0.85`), it becomes a trade signal. Signals are filtered to strategies that suit the detected regime; **VOLATILE** blocks trading entirely.

## Risk management

Every signal passes hard checks before a trade can open:

- Max position — never more than `max_position_pct` (5%) of balance per trade
- Mandatory stop-loss — every position has one (1.5% or 15 pips, whichever is set)
- Daily loss limit — no new trades after 3% drawdown (or the currency equivalent)
- Max open positions — 1 at a time
- Cooldown — minimum ticks between same-direction trades

Entries/exits model a configurable spread (1.5 pips by default). SL = 1.5×ATR, TP = 2.2×ATR (2.8×ATR for confirmed multi-strategy signals), with a trailing stop that activates after 1.5×ATR of profit.

There is also an optional **LLM validator** (`llm_validator.py`) that asks a local llama.cpp model to AGREE/DISAGREE with a signal using a strict two-line format — it's a self-contained gate, disabled unless configured.

## Setup

```bash
git clone https://github.com/Mickey254-0/forex-paper-trading.git
cd forex-paper-trading
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

cp config.example.yaml config.yaml
# then edit config.yaml: set data_provider.api_key to your Twelve Data key
# (free tier: https://twelvedata.com/pricing — 800 calls/day)
```

## Usage

```bash
# one full tick (fetches live candles, may "open" a simulated trade)
python3 main.py

# evaluate only, no trades
python3 main.py --dry-run

# custom config / more logs
python3 main.py --config config.yaml --log-level DEBUG
```

`hermes_cron.py` is a thin entry point with the same behaviour, meant to be called by a scheduler (cron, systemd timer) and print a one-line summary.

## Project layout

```
main.py                 one full tick (fetch → evaluate → execute → log)
hermes_cron.py          scheduler-friendly entry point
llm_validator.py        optional llama.cpp second-opinion gate
data/                   Twelve Data client (base + provider)
strategies/             indicators + 5 strategies + confluence engine
risk/                   risk manager
trading/                engine, portfolio, models
storage/                SQLite trade log
config.example.yaml     configuration template (copy to config.yaml)
```

## Disclaimer

This is a **paper-trading / backtesting research toy**, not financial advice or a production trading system. It never places real orders. Swap in your own data provider and risk limits before trusting any numbers it prints.
