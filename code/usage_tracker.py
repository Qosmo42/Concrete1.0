"""Thread-safe LLM token and cost tracker for usage_report.md."""

from __future__ import annotations

import json
import threading
from collections import defaultdict
from dataclasses import dataclass, asdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from config import MODEL_PRICING_PER_1M


@dataclass
class UsageEvent:
    timestamp: str
    phase: str  # "agent", "vision", "evaluator"
    case_id: str
    provider: str
    model: str
    input_tokens: int
    cached_tokens: int
    output_tokens: int
    estimated_cost_usd: float


def estimate_cost(model: str, input_tokens: int, output_tokens: int, cached_tokens: int = 0) -> float:
    rates = MODEL_PRICING_PER_1M.get(model)
    if not rates:
        # Match prefix if dated snapshot
        for prefix, r in MODEL_PRICING_PER_1M.items():
            if model.startswith(prefix):
                rates = r
                break
    if not rates:
        rates = (0.40, 0.10, 1.60)
    in_rate, cached_rate, out_rate = rates
    non_cached = max(0, input_tokens - cached_tokens)
    cost = (
        non_cached * in_rate
        + cached_tokens * cached_rate
        + output_tokens * out_rate
    ) / 1_000_000.0
    return cost


class UsageTracker:
    def __init__(self, log_path: Path | None = None) -> None:
        self._lock = threading.Lock()
        self._events: list[UsageEvent] = []
        self._log_path = log_path
        if self._log_path is not None:
            self._log_path.parent.mkdir(parents=True, exist_ok=True)

    def reset(self) -> None:
        with self._lock:
            self._events.clear()
            if self._log_path is not None and self._log_path.exists():
                self._log_path.unlink()

    def record_openai_usage(self, phase: str, case_id: str, model: str, usage: Any) -> UsageEvent:
        if usage is None:
            in_tok, cached_tok, out_tok = 0, 0, 0
        else:
            in_tok = int(getattr(usage, "prompt_tokens", 0) or 0)
            out_tok = int(getattr(usage, "completion_tokens", 0) or 0)
            details = getattr(usage, "prompt_tokens_details", None)
            cached_tok = int(getattr(details, "cached_tokens", 0) or 0) if details else 0

        cost = estimate_cost(model, in_tok, out_tok, cached_tok)
        ev = UsageEvent(
            timestamp=datetime.now(timezone.utc).isoformat(),
            phase=phase,
            case_id=case_id,
            provider="OpenAI",
            model=model,
            input_tokens=in_tok,
            cached_tokens=cached_tok,
            output_tokens=out_tok,
            estimated_cost_usd=cost,
        )
        with self._lock:
            self._events.append(ev)
            if self._log_path is not None:
                with self._log_path.open("a", encoding="utf-8", newline="\n") as f:
                    f.write(json.dumps(asdict(ev), ensure_ascii=False) + "\n")
        return ev

    def record_ollama_usage(
        self, phase: str, case_id: str, model: str, prompt_tokens: int, completion_tokens: int
    ) -> UsageEvent:
        ev = UsageEvent(
            timestamp=datetime.now(timezone.utc).isoformat(),
            phase=phase,
            case_id=case_id,
            provider="Ollama (local)",
            model=model,
            input_tokens=int(prompt_tokens or 0),
            cached_tokens=0,
            output_tokens=int(completion_tokens or 0),
            estimated_cost_usd=0.0,
        )
        with self._lock:
            self._events.append(ev)
            if self._log_path is not None:
                with self._log_path.open("a", encoding="utf-8", newline="\n") as f:
                    f.write(json.dumps(asdict(ev), ensure_ascii=False) + "\n")
        return ev

    def load_from_log(self, log_path: Path) -> None:
        events: list[UsageEvent] = []
        if log_path.exists():
            with log_path.open("r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if line:
                        events.append(UsageEvent(**json.loads(line)))
        with self._lock:
            self._events = events

    def build_markdown_report(
        self,
        num_requests: int,
        run_label: str = "Full Scored Dataset Run (`dataset/marketing_requests.csv`)",
        phases: tuple[str, ...] = ("agent", "vision"),
    ) -> str:
        with self._lock:
            events = [e for e in self._events if e.phase in phases]

        by_model: dict[tuple[str, str], dict[str, Any]] = defaultdict(
            lambda: {
                "calls": 0,
                "input_tokens": 0,
                "cached_tokens": 0,
                "output_tokens": 0,
                "cost_usd": 0.0,
            }
        )
        for ev in events:
            bucket = by_model[(ev.provider, ev.model)]
            bucket["calls"] += 1
            bucket["input_tokens"] += ev.input_tokens
            bucket["cached_tokens"] += ev.cached_tokens
            bucket["output_tokens"] += ev.output_tokens
            bucket["cost_usd"] += ev.estimated_cost_usd

        total_calls = sum(v["calls"] for v in by_model.values())
        total_in = sum(v["input_tokens"] for v in by_model.values())
        total_cached = sum(v["cached_tokens"] for v in by_model.values())
        total_out = sum(v["output_tokens"] for v in by_model.values())
        total_tokens = total_in + total_out
        total_cost = sum(v["cost_usd"] for v in by_model.values())

        req_denom = max(1, num_requests)
        avg_tokens = total_tokens / req_denom
        avg_cost = total_cost / req_denom

        lines = [
            "# Token Usage and Cost Report",
            "",
            f"- **Run:** {run_label}",
            f"- **Requests in Run:** {num_requests}",
            f"- **Generated (UTC):** {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC')}",
            "",
            "## Breakdown by Provider and Model",
            "",
            "| Provider | Model | Model Calls | Input Tokens | Cached Input Tokens | Output Tokens | Total Tokens | Estimated Cost (USD) |",
            "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
        ]
        for (prov, mod), stats in sorted(by_model.items()):
            tot = stats["input_tokens"] + stats["output_tokens"]
            lines.append(
                f"| {prov} | `{mod}` | {stats['calls']} | {stats['input_tokens']:,} | "
                f"{stats['cached_tokens']:,} | {stats['output_tokens']:,} | {tot:,} | "
                f"${stats['cost_usd']:.4f} |"
            )

        lines.extend(
            [
                "",
                "## Overall Totals and Per-Request Averages",
                "",
                "| Metric | Value |",
                "| --- | ---: |",
                f"| Total Model Calls | {total_calls:,} |",
                f"| Total Input Tokens | {total_in:,} |",
                f"| Total Cached Input Tokens | {total_cached:,} |",
                f"| Total Output Tokens | {total_out:,} |",
                f"| Total Tokens | {total_tokens:,} |",
                f"| Average Tokens per Request | {avg_tokens:,.1f} |",
                f"| Estimated Total Cost (USD) | ${total_cost:.4f} |",
                f"| Estimated Cost per Request (USD) | ${avg_cost:.6f} |",
                "",
                "## Pricing Basis",
                "",
                "Estimated costs use published per-1M token rates configured in `code/config.py` "
                "(accounting for cached vs. non-cached input tokens and output tokens).",
                "",
            ]
        )
        return "\n".join(lines)
