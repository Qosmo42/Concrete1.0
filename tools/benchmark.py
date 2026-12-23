"""Benchmark tool reporting stage P50/P95 timings, memory usage, and optional WER."""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

import jiwer

APP_DIR = Path(__file__).resolve().parent.parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from occi.config import (  # noqa: E402
    AppConfig,
    get_data_dir,
    load_config,
    resolve_app_path,
)
from occi.conversation.context import ContextEngine  # noqa: E402
from occi.events import Utterance  # noqa: E402
from occi.intelligence.llm_engine import LocalLlmEngine  # noqa: E402
from occi.intelligence.recommender import RecommenderService  # noqa: E402
from occi.intelligence.retrieval import KnowledgeRetriever  # noqa: E402
from occi.packs.loader import load_all_packs  # noqa: E402
from occi.system.monitor import ProcessMonitor  # noqa: E402
from occi.system.offline_guard import install_offline_guard  # noqa: E402
from occi.system.timing import (  # noqa: E402
    TimingRecord,
    TimingRecorder,
    summarize_stage_percentiles,
)


def compute_wer_report(pairs: list[dict[str, str]]) -> dict[str, Any]:
    """Compute per-sample and overall Word Error Rate using ``jiwer``."""
    if not pairs:
        return {"sample_count": 0, "overall_wer": None, "items": []}

    refs: list[str] = []
    hyps: list[str] = []
    items: list[dict[str, Any]] = []
    for item in pairs:
        ref = item.get("reference", "").strip()
        hyp = item.get("hypothesis", "").strip()
        if not ref:
            continue
        sample_wer = float(jiwer.wer(ref, hyp)) if hyp else 1.0
        refs.append(ref)
        hyps.append(hyp)
        items.append(
            {
                "id": item.get("id", f"sample-{len(items) + 1}"),
                "reference": ref,
                "hypothesis": hyp,
                "wer": round(sample_wer, 4),
            }
        )

    overall = float(jiwer.wer(refs, hyps)) if refs else None
    return {
        "sample_count": len(items),
        "overall_wer": round(overall, 4) if overall is not None else None,
        "items": items,
    }


def run_benchmark(
    low_memory: bool = False,
    timings_csv: Path | None = None,
    wer_manifest: Path | None = None,
    app_dir: Path = APP_DIR,
    profile: str | None = None,
    snippets_path: Path | None = None,
    replay_you: Path | None = None,
    replay_other: Path | None = None,
    replay_pack: str = "sales",
    replay_language: str = "english",
    replay_only: bool = False,
    process_llm: bool = False,
) -> dict[str, Any]:
    """Execute intelligence pipeline benchmark and summarize P50/P95, RAM, and WER."""
    cfg = load_config()
    if profile == "low_memory" or low_memory:
        cfg = AppConfig.model_validate({**cfg.model_dump(), "low_memory_mode": True})
    elif profile is not None:
        data = cfg.model_dump()
        data["low_memory_mode"] = False
        data["llm"]["active_profile"] = profile
        cfg = AppConfig.model_validate(data)

    monitor = ProcessMonitor()
    baseline_stats = monitor.sample()

    replay_report: dict[str, Any] | None = None
    if replay_you is not None or replay_other is not None:
        from tools.replay import (
            run_replay,
        )  # local import avoids test-time circular deps

        replay_report = run_replay(
            wav_you=replay_you,
            wav_other=replay_other,
            pack_id=replay_pack,
            language=replay_language,
            config=cfg,
            app_dir=app_dir,
        )

    historical_summary: dict[str, dict[str, float]] = {}
    if timings_csv is not None and timings_csv.is_file():
        csv_records = TimingRecorder.load_csv(timings_csv)
        historical_summary = summarize_stage_percentiles(csv_records)

    wer_report: dict[str, Any] = {
        "sample_count": 0,
        "overall_wer": None,
        "items": [],
    }
    if wer_manifest is not None and wer_manifest.is_file():
        wer_pairs = json.loads(wer_manifest.read_text(encoding="utf-8"))
        if isinstance(wer_pairs, list):
            wer_report = compute_wer_report(wer_pairs)

    if replay_only and replay_report is not None:
        rep_mem = replay_report.get("memory", {})
        return {
            "low_memory_mode": cfg.low_memory_mode,
            "llm_profile": cfg.llm.active_profile,
            "n_ctx": cfg.llm.get_active_profile().n_ctx,
            "llm_loaded": bool(replay_report.get("llm_loaded", False)),
            "snippet_count": 0,
            "replay_suggestion_count": len(replay_report.get("suggestions", [])),
            "memory": {
                "baseline_ram_mb": round(baseline_stats.ram_mb, 2),
                "after_load_ram_mb": round(
                    float(
                        rep_mem.get("after_load", {}).get(
                            "rss_mb", baseline_stats.ram_mb
                        )
                    ),
                    2,
                ),
                "peak_ram_mb": round(
                    float(rep_mem.get("peak_rss_mb", baseline_stats.ram_mb)), 2
                ),
                "peak_private_mb": round(float(rep_mem.get("peak_private_mb", 0.0)), 2),
                "peak_uss_mb": round(float(rep_mem.get("peak_uss_mb", 0.0)), 2),
                "peak_rss_mb": round(float(rep_mem.get("peak_rss_mb", 0.0)), 2),
            },
            "stage_timings_ms": replay_report.get("timing_summary", {}),
            "historical_timings_csv_ms": historical_summary,
            "replay": {
                "session_id": replay_report.get("session_id"),
                "pack_id": replay_report.get("pack_id"),
                "language": replay_report.get("language"),
                "transcript_count": len(replay_report.get("transcript", [])),
                "suggestion_count": len(replay_report.get("suggestions", [])),
                "asr_metrics": replay_report.get("asr_metrics", {}),
                "suggestions": replay_report.get("suggestions", []),
            },
            "wer": wer_report,
        }

    packs_dir = resolve_app_path(cfg.packs.directory, app_dir=app_dir)
    packs = load_all_packs(packs_dir).packs
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)

    from occi.intelligence.process_llm import ProcessLlmEngine

    llm: LocalLlmEngine | ProcessLlmEngine = (
        ProcessLlmEngine(
            cfg.llm,
            app_dir=app_dir,
            allow_loopback=cfg.system.allow_loopback,
        )
        if process_llm
        else LocalLlmEngine(cfg.llm, app_dir=app_dir)
    )
    llm_loaded = llm.load()
    after_load_stats = monitor.sample()

    resolved_snippets = snippets_path or (
        app_dir / "tests" / "fixtures" / "llm_snippets_30.json"
    )
    snippets = json.loads(resolved_snippets.read_text(encoding="utf-8"))

    records: list[TimingRecord] = []
    peak_ram_mb = after_load_stats.ram_mb
    peak_parent_rss_mb = after_load_stats.parent_rss_mb
    peak_worker_rss_mb = after_load_stats.worker_rss_mb
    peak_parent_priv_mb = after_load_stats.parent_private_mb
    peak_worker_priv_mb = after_load_stats.worker_private_mb
    peak_total_priv_mb = after_load_stats.total_private_mb

    try:
        for item in snippets:
            pack = packs[item["pack"]]
            ctx = ContextEngine(
                competitors=pack.manifest.entities.get("competitors", []),
                products=pack.manifest.entities.get("products", []),
                low_memory_mode=cfg.low_memory_mode,
                llm_summary_enabled=cfg.context.llm_summary_enabled,
            )
            svc = RecommenderService(
                config=cfg,
                system_prompt_path=app_dir / "prompts" / "copilot_system.txt",
                retriever=retriever,
                context_engine=ctx,
                llm_engine=llm,
            )
            utts: list[Utterance] = []
            for t_idx, turn in enumerate(item["turns"]):
                now_s = time.perf_counter()
                u = Utterance(
                    id=(
                        f"{item['id']}-t{t_idx}"
                        if len(item["turns"]) > 1
                        else item["id"]
                    ),
                    session_id="bench",
                    speaker=turn["speaker"],
                    start_time=float(t_idx),
                    end_time=float(t_idx + 1),
                    text=turn["text"],
                    normalized_text=turn["text"],
                    language=item["language"],
                    is_final=True,
                    eot_detected_s=now_s,
                    asr_final_s=now_s,
                )
                ctx.process_utterance(u)
                utts.append(u)

            captured_card_s: float | None = None

            def _capture_card(_sug: Any, _t: Any) -> None:
                nonlocal captured_card_s
                captured_card_s = time.perf_counter()

            sug, timings = svc.generate_suggestion_sync(
                pack=pack,
                recent_utterances=utts,
                trigger_utterance=utts[-1],
                force=True,
                on_card_ready=_capture_card,
            )
            shown_s = time.perf_counter()
            records.append(
                TimingRecord.from_timestamps(
                    utterance_id=sug.utterance_id,
                    eot_detected_s=timings.eot_detected_s,
                    asr_final_s=timings.asr_final_s,
                    retrieval_done_s=timings.retrieval_done_s,
                    llm_first_token_s=timings.llm_first_token_s,
                    llm_complete_s=timings.llm_complete_s,
                    ui_shown_s=shown_s,
                    used_cards_only=timings.used_cards_only,
                    trigger_start_s=timings.trigger_start_s,
                    card_shown_s=(
                        captured_card_s
                        if captured_card_s is not None
                        else getattr(timings, "card_shown_s", None)
                    ),
                    prompt_tokens=int(getattr(timings, "prompt_tokens", 0)),
                    prefill_ms=float(getattr(timings, "prefill_ms", 0.0)),
                    llm_skipped=bool(getattr(timings, "llm_skipped", False)),
                    cache_hit=bool(getattr(timings, "cache_hit", False)),
                    timeout_count=int(getattr(timings, "timeout_count", 0)),
                )
            )
            sample = monitor.sample()
            peak_ram_mb = max(peak_ram_mb, sample.ram_mb)
            peak_parent_rss_mb = max(peak_parent_rss_mb, sample.parent_rss_mb)
            peak_worker_rss_mb = max(peak_worker_rss_mb, sample.worker_rss_mb)
            peak_parent_priv_mb = max(peak_parent_priv_mb, sample.parent_private_mb)
            peak_worker_priv_mb = max(peak_worker_priv_mb, sample.worker_private_mb)
            peak_total_priv_mb = max(peak_total_priv_mb, sample.total_private_mb)

        from occi.system.timing import compute_percentile

        stage_summary = summarize_stage_percentiles(records)
        prompt_tok_vals = [float(r.prompt_tokens) for r in records]
        prefill_vals = [float(r.prefill_ms) for r in records]
        result: dict[str, Any] = {
            "low_memory_mode": cfg.low_memory_mode,
            "llm_profile": cfg.llm.active_profile,
            "n_ctx": cfg.llm.get_active_profile().n_ctx,
            "n_batch": cfg.llm.get_active_profile().n_batch,
            "llm_loaded": llm_loaded,
            "process_llm": process_llm,
            "snippet_count": len(records),
            "memory": {
                "baseline_ram_mb": round(baseline_stats.ram_mb, 2),
                "after_load_ram_mb": round(after_load_stats.ram_mb, 2),
                "peak_ram_mb": round(peak_ram_mb, 2),
                "peak_parent_rss_mb": round(peak_parent_rss_mb, 2),
                "peak_worker_rss_mb": round(peak_worker_rss_mb, 2),
                "peak_parent_private_mb": round(peak_parent_priv_mb, 2),
                "peak_worker_private_mb": round(peak_worker_priv_mb, 2),
                "peak_total_private_mb": round(peak_total_priv_mb, 2),
            },
            "card_shown_ms": stage_summary.get(
                "card_shown_ms", {"p50_ms": 0.0, "p95_ms": 0.0}
            ),
            "prompt_tokens": {
                "p50": round(compute_percentile(prompt_tok_vals, 50.0), 1),
                "p95": round(compute_percentile(prompt_tok_vals, 95.0), 1),
            },
            "prefill_ms": {
                "p50_ms": round(compute_percentile(prefill_vals, 50.0), 2),
                "p95_ms": round(compute_percentile(prefill_vals, 95.0), 2),
            },
            "stage_timings_ms": stage_summary,
            "historical_timings_csv_ms": historical_summary,
            "wer": wer_report,
        }
        if replay_report is not None:
            result["replay"] = {
                "session_id": replay_report.get("session_id"),
                "pack_id": replay_report.get("pack_id"),
                "language": replay_report.get("language"),
                "transcript_count": len(replay_report.get("transcript", [])),
                "suggestion_count": len(replay_report.get("suggestions", [])),
                "asr_metrics": replay_report.get("asr_metrics", {}),
                "timing_summary": replay_report.get("timing_summary", {}),
                "memory": replay_report.get("memory", {}),
            }
        return result
    finally:
        llm.unload()
        retriever.close()


def main() -> int:
    """CLI entry point generating P50/P95 stage timings, memory, and optional WER report."""
    parser = argparse.ArgumentParser(description="OCCI Benchmark Report Generator")
    parser.add_argument(
        "--low-memory",
        action="store_true",
        help="Benchmark using low_memory_mode settings",
    )
    parser.add_argument(
        "--profile",
        choices=["normal", "low_memory"],
        default=None,
        help="Optional LLM profile override ('normal' or 'low_memory')",
    )
    parser.add_argument(
        "--snippets",
        type=Path,
        default=None,
        help="Optional scripted snippets JSON path (defaults to 30-case fixture)",
    )
    parser.add_argument(
        "--replay-you",
        type=Path,
        default=None,
        help="Optional path to operator WAV for fixed replay timing",
    )
    parser.add_argument(
        "--replay-other",
        type=Path,
        default=None,
        help="Optional path to other-party WAV for fixed replay timing",
    )
    parser.add_argument(
        "--replay-pack",
        type=str,
        default="sales",
        help="Pack ID to use for fixed replay benchmark",
    )
    parser.add_argument(
        "--replay-language",
        choices=["english", "hindi_hinglish"],
        default="english",
        help="ASR language to use for fixed replay benchmark",
    )
    parser.add_argument(
        "--replay-only",
        action="store_true",
        help="Only run the fixed WAV replay benchmark without loading the LLM twice",
    )
    parser.add_argument(
        "--process-llm",
        action="store_true",
        help="Run the GGUF LLM inside the spawned multiprocessing worker process",
    )
    parser.add_argument(
        "--timings-csv",
        type=Path,
        default=get_data_dir() / "logs" / "timings.csv",
        help="Optional timings CSV log to also summarize",
    )
    parser.add_argument(
        "--wer-manifest",
        type=Path,
        default=None,
        help="Optional JSON list of {id, reference, hypothesis} for WER calculation",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("benchmark_report.json"),
        help="Destination JSON benchmark report path",
    )
    args = parser.parse_args()

    cfg = load_config()
    install_offline_guard(allow_loopback=cfg.system.allow_loopback)

    report = run_benchmark(
        low_memory=args.low_memory,
        timings_csv=args.timings_csv,
        wer_manifest=args.wer_manifest,
        profile=args.profile,
        snippets_path=args.snippets,
        replay_you=args.replay_you,
        replay_other=args.replay_other,
        replay_pack=args.replay_pack,
        replay_language=args.replay_language,
        replay_only=args.replay_only,
        process_llm=args.process_llm,
    )
    args.output.write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    print(
        f"Benchmark complete | mode={'low_memory' if report['low_memory_mode'] else 'normal'} "
        f"| llm_loaded={report['llm_loaded']} | peak_ram={report['memory']['peak_ram_mb']:.1f} MB"
    )
    for stage, vals in report["stage_timings_ms"].items():
        print(f"  {stage}: P50={vals['p50_ms']:.2f} ms, P95={vals['p95_ms']:.2f} ms")
    if report["wer"]["overall_wer"] is not None:
        print(
            f"  WER: {report['wer']['overall_wer']:.4f} ({report['wer']['sample_count']} items)"
        )
    print(f"Wrote report to {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
