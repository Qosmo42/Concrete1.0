"""Per-stage pipeline timing instrumentation and local CSV storage.

Records millisecond durations across all six stages from end-of-turn detection
to UI display without ever writing raw transcript text to the timing CSV.
"""

from __future__ import annotations

import csv
import math
import threading
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path

from occi.events import FallbackReason

CSV_COLUMNS = [
    "recorded_at_utc",
    "utterance_id",
    "used_cards_only",
    "eot_to_asr_final_ms",
    "asr_to_retrieval_ms",
    "retrieval_to_first_token_ms",
    "first_token_to_complete_ms",
    "complete_to_ui_shown_ms",
    "total_eot_to_ui_ms",
    "card_shown_ms",
    "refined_shown_ms",
    "prompt_tokens",
    "prefill_ms",
    "llm_skipped",
    "cache_hit",
    "timeout_count",
    "fallback_reason",
]


@dataclass(frozen=True)
class TimingRecord:
    """Measured stage durations (ms) for a single recommendation lifecycle."""

    recorded_at_utc: str
    utterance_id: str
    used_cards_only: bool
    eot_to_asr_final_ms: float
    asr_to_retrieval_ms: float
    retrieval_to_first_token_ms: float
    first_token_to_complete_ms: float
    complete_to_ui_shown_ms: float
    total_eot_to_ui_ms: float
    card_shown_ms: float = 0.0
    refined_shown_ms: float = 0.0
    prompt_tokens: int = 0
    prefill_ms: float = 0.0
    llm_skipped: bool = False
    cache_hit: bool = False
    timeout_count: int = 0
    fallback_reason: str | None = None

    @classmethod
    def from_timestamps(
        cls,
        utterance_id: str,
        eot_detected_s: float | None,
        asr_final_s: float | None,
        retrieval_done_s: float,
        llm_first_token_s: float | None,
        llm_complete_s: float,
        ui_shown_s: float,
        used_cards_only: bool,
        trigger_start_s: float | None = None,
        card_shown_s: float | None = None,
        prompt_tokens: int = 0,
        prefill_ms: float | None = None,
        llm_skipped: bool = False,
        cache_hit: bool = False,
        timeout_count: int = 0,
        fallback_reason: FallbackReason | str | None = None,
    ) -> TimingRecord:
        """Build a ``TimingRecord`` from monotonic stage timestamps."""
        base_eot = (
            eot_detected_s
            if eot_detected_s is not None
            else (asr_final_s or trigger_start_s or retrieval_done_s)
        )
        asr_ts = (
            asr_final_s if asr_final_s is not None else (trigger_start_s or base_eot)
        )
        trig_ts = trigger_start_s if trigger_start_s is not None else asr_ts

        eot_to_asr = max(0.0, (asr_ts - base_eot) * 1000.0)
        asr_to_ret = max(0.0, (retrieval_done_s - trig_ts) * 1000.0)

        if used_cards_only or llm_skipped or llm_first_token_s is None:
            ret_to_first = 0.0
            first_to_done = 0.0
        else:
            ret_to_first = max(0.0, (llm_first_token_s - retrieval_done_s) * 1000.0)
            first_to_done = max(0.0, (llm_complete_s - llm_first_token_s) * 1000.0)

        done_to_ui = max(0.0, (ui_shown_s - llm_complete_s) * 1000.0)
        total = eot_to_asr + asr_to_ret + ret_to_first + first_to_done + done_to_ui
        card_shown = (
            max(0.0, (card_shown_s - base_eot) * 1000.0)
            if card_shown_s is not None
            else total
        )
        refined_shown = 0.0 if (used_cards_only or llm_skipped) else total
        effective_prefill_ms = (
            float(prefill_ms)
            if prefill_ms is not None
            else (ret_to_first if (not used_cards_only and not llm_skipped) else 0.0)
        )

        return cls(
            recorded_at_utc=datetime.now(UTC).isoformat(timespec="seconds"),
            utterance_id=utterance_id,
            used_cards_only=used_cards_only,
            eot_to_asr_final_ms=round(eot_to_asr, 2),
            asr_to_retrieval_ms=round(asr_to_ret, 2),
            retrieval_to_first_token_ms=round(ret_to_first, 2),
            first_token_to_complete_ms=round(first_to_done, 2),
            complete_to_ui_shown_ms=round(done_to_ui, 2),
            total_eot_to_ui_ms=round(total, 2),
            card_shown_ms=round(card_shown, 2),
            refined_shown_ms=round(refined_shown, 2),
            prompt_tokens=max(0, int(prompt_tokens)),
            prefill_ms=round(max(0.0, effective_prefill_ms), 2),
            llm_skipped=llm_skipped,
            cache_hit=cache_hit,
            timeout_count=max(0, int(timeout_count)),
            fallback_reason=str(fallback_reason) if fallback_reason else None,
        )

    def format_compact(self) -> str:
        """Format a single-line breakdown for the UI debug timings bar."""
        if self.cache_hit:
            mode = "cache"
        elif self.llm_skipped:
            mode = "card-skip"
        elif self.timeout_count > 0:
            mode = "timeout-card"
        elif self.used_cards_only:
            mode = "cards-only"
        else:
            mode = "llm"
        timeout_part = (
            f" | Timeouts {self.timeout_count}" if self.timeout_count > 0 else ""
        )
        return (
            f"Timings ({mode}): EOT->ASR {self.eot_to_asr_final_ms:.1f}ms | "
            f"Retrieval {self.asr_to_retrieval_ms:.1f}ms | "
            f"1stTok {self.retrieval_to_first_token_ms:.1f}ms | "
            f"LLM {self.first_token_to_complete_ms:.1f}ms | "
            f"UI {self.complete_to_ui_shown_ms:.1f}ms | "
            f"Card {self.card_shown_ms:.1f}ms | "
            f"Refined {self.refined_shown_ms:.1f}ms | "
            f"Total {self.total_eot_to_ui_ms:.1f}ms{timeout_part}"
        )


def compute_percentile(values: list[float], percentile: float) -> float:
    """Compute linear-interpolated percentile ``[0..100]`` over ``values``."""
    if not values:
        return 0.0
    ordered = sorted(values)
    if len(ordered) == 1:
        return float(ordered[0])
    rank = (percentile / 100.0) * (len(ordered) - 1)
    low = math.floor(rank)
    high = math.ceil(rank)
    if low == high:
        return float(ordered[low])
    weight = rank - low
    return float(ordered[low] * (1.0 - weight) + ordered[high] * weight)


def summarize_stage_percentiles(
    records: list[TimingRecord],
) -> dict[str, dict[str, float]]:
    """Return P50 and P95 milliseconds for every instrumented pipeline stage."""
    fields = (
        "eot_to_asr_final_ms",
        "asr_to_retrieval_ms",
        "retrieval_to_first_token_ms",
        "first_token_to_complete_ms",
        "complete_to_ui_shown_ms",
        "total_eot_to_ui_ms",
        "card_shown_ms",
        "refined_shown_ms",
        "prefill_ms",
    )
    summary: dict[str, dict[str, float]] = {}
    for field in fields:
        vals = [float(getattr(r, field)) for r in records]
        summary[field] = {
            "p50_ms": round(compute_percentile(vals, 50.0), 2),
            "p95_ms": round(compute_percentile(vals, 95.0), 2),
        }
    return summary


class TimingRecorder:
    """Appends ``TimingRecord`` rows safely to ``%LOCALAPPDATA%\\OCCI\\logs\\timings.csv``."""

    def __init__(self, csv_path: Path) -> None:
        self.csv_path = csv_path
        self._lock = threading.Lock()
        self._last_record: TimingRecord | None = None
        self._header_checked = False

    @property
    def last_record(self) -> TimingRecord | None:
        """Return the most recently recorded timing entry."""
        with self._lock:
            return self._last_record

    def _rotate_if_schema_changed(self) -> None:
        """Archive legacy timing CSVs cleanly before writing expanded columns."""
        if self._header_checked or not self.csv_path.exists():
            return
        self._header_checked = True
        if self.csv_path.stat().st_size == 0:
            return
        with self.csv_path.open("r", encoding="utf-8") as handle:
            existing_header = handle.readline().strip()
        expected_header = ",".join(CSV_COLUMNS)
        if existing_header and existing_header != expected_header:
            stamp = datetime.now(UTC).strftime("%Y%m%d_%H%M%S")
            backup = self.csv_path.with_name(
                f"{self.csv_path.stem}_legacy_{stamp}{self.csv_path.suffix}"
            )
            counter = 1
            while backup.exists():
                backup = self.csv_path.with_name(
                    f"{self.csv_path.stem}_legacy_{stamp}_{counter}{self.csv_path.suffix}"
                )
                counter += 1
            self.csv_path.replace(backup)

    def record(self, entry: TimingRecord) -> None:
        """Append ``entry`` to the CSV file, creating the header if needed."""
        with self._lock:
            self._last_record = entry
            self.csv_path.parent.mkdir(parents=True, exist_ok=True)
            self._rotate_if_schema_changed()
            write_header = (
                not self.csv_path.exists() or self.csv_path.stat().st_size == 0
            )
            with self.csv_path.open("a", newline="", encoding="utf-8") as handle:
                writer = csv.DictWriter(handle, fieldnames=CSV_COLUMNS)
                if write_header:
                    writer.writeheader()
                writer.writerow(asdict(entry))

    @staticmethod
    def load_csv(csv_path: Path) -> list[TimingRecord]:
        """Read previously saved ``TimingRecord`` entries from ``csv_path``."""
        if not csv_path.is_file():
            return []
        records: list[TimingRecord] = []
        with csv_path.open("r", newline="", encoding="utf-8") as handle:
            reader = csv.DictReader(handle)
            for row in reader:
                total_ms = float(row["total_eot_to_ui_ms"])
                used_cards = row["used_cards_only"].lower() == "true"
                llm_skipped = str(row.get("llm_skipped", "false")).lower() == "true"
                cache_hit = str(row.get("cache_hit", "false")).lower() == "true"
                timeout_count = int(row.get("timeout_count") or 0)
                card_raw = row.get("card_shown_ms")
                refined_raw = row.get("refined_shown_ms")
                fb_raw = str(row.get("fallback_reason") or "").strip()
                card_ms = float(card_raw) if card_raw not in (None, "") else total_ms
                refined_ms = (
                    float(refined_raw)
                    if refined_raw not in (None, "")
                    else (0.0 if (used_cards or llm_skipped) else total_ms)
                )
                records.append(
                    TimingRecord(
                        recorded_at_utc=row["recorded_at_utc"],
                        utterance_id=row["utterance_id"],
                        used_cards_only=used_cards,
                        eot_to_asr_final_ms=float(row["eot_to_asr_final_ms"]),
                        asr_to_retrieval_ms=float(row["asr_to_retrieval_ms"]),
                        retrieval_to_first_token_ms=float(
                            row["retrieval_to_first_token_ms"]
                        ),
                        first_token_to_complete_ms=float(
                            row["first_token_to_complete_ms"]
                        ),
                        complete_to_ui_shown_ms=float(row["complete_to_ui_shown_ms"]),
                        total_eot_to_ui_ms=total_ms,
                        card_shown_ms=card_ms,
                        refined_shown_ms=refined_ms,
                        prompt_tokens=int(row.get("prompt_tokens") or 0),
                        prefill_ms=float(row.get("prefill_ms") or 0.0),
                        llm_skipped=llm_skipped,
                        cache_hit=cache_hit,
                        timeout_count=timeout_count,
                        fallback_reason=fb_raw or None,
                    )
                )
        return records
