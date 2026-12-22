"""
llm_validator.py — Run the Qwen2.5-1.5B LLM alongside the confluence engine
as a second-opinion signal validator.

Flow:
    1. Fetch live candles (same provider as the bot).
    2. Run the confluence engine → get the bot's signal + full indicator snapshot.
    3. Build a concise prompt: regime, indicators, bot's signal.
    4. Run llama-cli (Qwen2.5-1.5B) to produce a short independent assessment.
    5. Print the combined result: bot decision + LLM second opinion.

Usage:
    python llm_validator.py [--config config.yaml] [--dry-run]
"""
from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

import yaml  # type: ignore[import-untyped]

from data.twelvedata import TwelveDataProvider
from strategies.confluence import compute_confluence, signal_grade

MODEL = "/home/ubuntu/models/qwen2.5-1.5b-q4_k_m.gguf"
LLAMA_CLI = "/home/ubuntu/models/llama-cli"

SYSTEM_PROMPT = (
    "You are a senior forex technical analyst validating an algorithmic "
    "trading signal on EUR/USD. You are given the current market regime, key "
    "technical indicators, and the bot's proposed trade. Give a SHORT, decisive "
    "second opinion in at most 3 sentences. State whether you AGREE or DISAGREE "
    "with the signal and why, citing specific indicator values. Be concrete and "
    "numerical, never vague. Do not hedge excessively."
)


def build_prompt(regime, ind, bot_signal: str) -> str:
    """Build a compact, numeric prompt from the indicator snapshot."""
    def last(arr, nd=2):
        vals = [v for v in arr if v is not None]
        return round(vals[-1], nd) if vals else "n/a"

    bb = ind.get("bb", {})
    macd = ind.get("macd", {})
    stoch = ind.get("stoch", {})
    adx = ind.get("adx", [])
    rsi = ind.get("rsi", [])
    atr = ind.get("atr", [])
    ema9 = ind.get("ema9", [])
    ema21 = ind.get("ema21", [])
    ema50 = ind.get("ema50", [])

    lines = [
        "MARKET REGIME: " + f"{regime.regime} ({regime.confidence:.0%})",
        "RSI(14): " + str(last(rsi)),
        "EMA9: " + str(last(ema9, 5)),
        "EMA21: " + str(last(ema21, 5)),
        "EMA50: " + str(last(ema50, 5)),
        "MACD line: " + str(last(macd.get("macd", []), 5)),
        "MACD signal: " + str(last(macd.get("signal", []), 5)),
        "MACD hist: " + str(last(macd.get("hist", []), 5)),
        "BB upper: " + str(last(bb.get("upper", []), 5)),
        "BB mid: " + str(last(bb.get("mid", []), 5)),
        "BB lower: " + str(last(bb.get("lower", []), 5)),
        "Stoch %K: " + str(last(stoch.get("k", []))),
        "Stoch %D: " + str(last(stoch.get("d", []))),
        "ADX(14): " + str(last(adx)),
        "ATR(14): " + str(last(atr, 6)),
        "BOT'S SIGNAL: " + bot_signal,
        "Give your independent technical assessment. AGREE or DISAGREE?",
    ]
    # Single-line prompt (pipe-separated) — parses cleanly from llama-cli output.
    return " | ".join(lines)


def run_llm(prompt: str, max_tokens: int = 220) -> str:
    """Run llama-cli with the model and return generated text."""
    cmd = [
        LLAMA_CLI,
        "-m", MODEL,
        "-sys", SYSTEM_PROMPT,
        "-p", prompt,
        "-n", str(max_tokens),
        "--temp", "0.3",
        "--top-k", "40",
        "--top-p", "0.9",
        "--simple-io",
        "--single-turn",
        "-no-cnv",
        "--no-display-prompt",
    ]
    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=300,
        stdin=subprocess.DEVNULL,
    )
    out = proc.stdout
    return parse_generation(out)


def parse_generation(raw: str) -> str:
    """Extract just the model's generated text from llama-cli output.

    Structure of stdout:
        <banner / log lines>
        > <prompt echo>
        <generated text>
        [ Prompt: ... | Generation: ... ]
        Exiting...

    We take the block between the last `> ` prompt-echo line and the
    stats line (or end).
    """
    lines = raw.splitlines()

    # Find the last line that is a prompt echo (starts with '> ').
    prompt_idx = None
    for i, line in enumerate(lines):
        if line.startswith("> "):
            prompt_idx = i
    start = (prompt_idx + 1) if prompt_idx is not None else 0

    # Cut off trailing stats / exit lines.
    end = len(lines)
    for i in range(start, len(lines)):
        low = lines[i].strip()
        if low.startswith("[ Prompt:") or low.startswith("Exiting") \
                or low == "" and i > start and i == len(lines) - 1:
            end = i
            break

    body = [ln.rstrip() for ln in lines[start:end] if ln.strip()]
    return "\n".join(body).strip()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", default=str(_HERE / "config.yaml"))
    args = parser.parse_args()

    with open(args.config) as f:
        config = yaml.safe_load(f)

    tc = config["trading"]
    symbol = tc["symbol"]
    interval = tc.get("timeframe", "15min")
    bars = int(tc.get("bars_to_fetch", 100))

    provider = TwelveDataProvider(config["data_provider"]["api_key"])
    try:
        candles = provider.get_candles(symbol, interval, bars)
    finally:
        provider.close()

    confluence = compute_confluence(candles, min_confluence=1.4)
    regime = confluence.regime

    if confluence.signals:
        best = confluence.signals[-1]
        grade = signal_grade(best.confluence)
        bot_signal = (
            f"{best.signal_type} | grade={grade} score={best.confluence:.2f} "
            f"confirmed={'yes' if best.confirmed else 'no'} "
            f"strategies=[{', '.join(best.strategies)}]"
        )
    else:
        bot_signal = "NO TRADE (no confluence signal)"

    prompt = build_prompt(regime, confluence.indicators, bot_signal)

    print("=" * 60)
    print("🤖 BOT DECISION (confluence engine)")
    print("=" * 60)
    print(f"  Regime : {regime.regime} ({regime.confidence:.0%})")
    print(f"  Signal : {bot_signal}")
    print(f"  Raw signals: {confluence.raw_signals}")
    print()
    print("=" * 60)
    print("🧠 LLM SECOND OPINION (Qwen2.5-1.5B)")
    print("=" * 60)
    print(prompt)
    print()
    print("--- model output ---")
    llm_text = run_llm(prompt)
    print(llm_text)


if __name__ == "__main__":
    main()
