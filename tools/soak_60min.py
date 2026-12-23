"""Real 60-minute continuous soak test (V6 / V7) using real VAD, Vosk, LLM, and DPAPI DB.

Feeds two continuous 16 kHz audio streams (operator 'you' and remote 'other')
into real bounded queues, ring buffers, Silero VAD, Vosk ASR, ContextEngine,
RecommenderService + LocalLlmEngine, and WAL/DPAPI SQLite for ``--minutes``
(default 60.0) at 1x real-time pace, sampling Private/USS/RSS RAM and CPU %
every 30 seconds into ``reports/soak_60min.csv``.
"""

from __future__ import annotations

import argparse
import csv
import json
import logging
import os
import queue
import shutil
import subprocess
import sys
import threading
import time
import uuid
import wave
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np
import psutil

APP_DIR = Path(__file__).resolve().parent.parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

from occi.asr.worker import AsrPipelineManager  # noqa: E402
from occi.audio.capture import put_drop_oldest  # noqa: E402
from occi.audio.resample import resample_pcm16  # noqa: E402
from occi.audio.ring_buffer import AudioRingBuffer  # noqa: E402
from occi.config import AppConfig, load_config, resolve_app_path  # noqa: E402
from occi.conversation.context import ContextEngine  # noqa: E402
from occi.conversation.transcript import TranscriptManager  # noqa: E402
from occi.events import AudioFrame, Suggestion, Utterance  # noqa: E402
from occi.intelligence.llm_engine import LocalLlmEngine  # noqa: E402
from occi.intelligence.recommender import RecommenderService, StageTimings  # noqa: E402
from occi.intelligence.retrieval import KnowledgeRetriever  # noqa: E402
from occi.packs.loader import load_all_packs  # noqa: E402
from occi.storage.db import OcciDatabase  # noqa: E402
from occi.system.offline_guard import install_offline_guard  # noqa: E402
from occi.system.timing import TimingRecord, TimingRecorder  # noqa: E402

_LOGGER = logging.getLogger("occi.tools.soak")


def default_soak_output_path(minutes: float, app_dir: Path = APP_DIR) -> Path:
    """Build a dated CSV filename so soak runs never overwrite prior reports."""
    mins_label = (
        str(int(round(minutes)))
        if abs(minutes - round(minutes)) < 1e-6
        else str(minutes).replace(".", "_")
    )
    stamp = datetime.now().strftime("%Y%m%d_%H%M")
    return app_dir / "reports" / f"soak_{mins_label}min_{stamp}.csv"


def _synthesize_wav_via_sapi(text: str, out_wav: Path) -> None:
    """Generate a local offline 16 kHz mono WAV clip via Windows System.Speech."""
    raw_wav = out_wav.with_name(f"{out_wav.stem}_raw.wav")
    escaped = text.replace("'", "''")
    ps_cmd = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        f"$s.SetOutputToWaveFile('{raw_wav}'); "
        f"$s.Speak('{escaped}'); "
        "$s.Dispose()"
    )
    subprocess.run(
        ["powershell", "-NoProfile", "-Command", ps_cmd],
        check=True,
        capture_output=True,
        text=True,
    )
    with wave.open(str(raw_wav), "rb") as wf:
        ch = wf.getnchannels()
        rate = wf.getframerate()
        pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
    mono_16k = resample_pcm16(pcm, in_rate=rate, out_rate=16000, in_channels=ch)
    # Pad with 4 seconds of silence between utterances so VAD cleanly triggers EOT.
    padded = np.concatenate((mono_16k, np.zeros(16000 * 4, dtype=np.int16)))
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        wf.writeframes(padded.astype(np.int16).tobytes())
    raw_wav.unlink(missing_ok=True)


def _load_loop_chunks(wav_path: Path, chunk_samples: int = 512) -> list[np.ndarray]:
    """Load mono 16 kHz PCM16 WAV into fixed 512-sample chunks."""
    with wave.open(str(wav_path), "rb") as wf:
        pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
    chunks: list[np.ndarray] = []
    for start in range(0, pcm.size, chunk_samples):
        piece = pcm[start : start + chunk_samples]
        if piece.size < chunk_samples:
            buf = np.zeros(chunk_samples, dtype=np.int16)
            buf[: piece.size] = piece
            piece = buf
        chunks.append(piece.copy())
    return chunks


def run_soak(
    minutes: float,
    low_memory: bool,
    output_csv: Path,
    sample_interval_s: float = 30.0,
    reset_on_loop: bool = True,
) -> int:
    """Execute the full-pipeline soak test and write sampled telemetry CSV."""
    cfg = load_config()
    if low_memory:
        cfg = AppConfig.model_validate({**cfg.model_dump(), "low_memory_mode": True})

    scratch_dir = APP_DIR / "scratch" / f"soak_{uuid.uuid4().hex[:6]}"
    scratch_dir.mkdir(parents=True, exist_ok=True)
    you_wav = scratch_dir / "soak_you.wav"
    other_wav = scratch_dir / "soak_other.wav"

    _synthesize_wav_via_sapi(
        "I understand your concern. May I check what benefits you value most on your current credit card?",
        you_wav,
    )
    _synthesize_wav_via_sapi(
        "I already have an HDFC credit card and this annual fee looks too expensive for my budget. Also my OTP is 4 8 2 9 1 5.",
        other_wav,
    )

    install_offline_guard(allow_loopback=cfg.system.allow_loopback)

    you_chunks = _load_loop_chunks(you_wav, cfg.audio.chunk_samples)
    other_chunks = _load_loop_chunks(other_wav, cfg.audio.chunk_samples)
    # Add silent cycles between spoken cycles so Qwen3 finishes comfortably at natural pace (~1 req / 40s).
    silent_chunk = np.zeros(cfg.audio.chunk_samples, dtype=np.int16)
    you_cycle = [silent_chunk] * 600 + you_chunks + [silent_chunk] * 250
    other_cycle = other_chunks + [silent_chunk] * 850

    packs = load_all_packs(resolve_app_path(cfg.packs.directory, APP_DIR)).packs
    pack = packs["sales"]
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)

    db_path = scratch_dir / "soak.db"
    db = OcciDatabase(db_path)
    timing_rec = TimingRecorder(scratch_dir / "soak_timings.csv")
    session_id = f"soak-{uuid.uuid4().hex[:8]}"
    db.create_session(session_id, time.time(), "sales", "english")

    llm = LocalLlmEngine(cfg.llm, app_dir=APP_DIR)
    llm_loaded = llm.load()
    if not llm_loaded:
        raise RuntimeError(
            f"Real GGUF LLM failed to load in soak test: {llm.load_error}"
        )

    ctx = ContextEngine(
        competitors=pack.manifest.entities.get("competitors", []),
        products=pack.manifest.entities.get("products", []),
        low_memory_mode=cfg.low_memory_mode,
        llm_summary_enabled=cfg.context.llm_summary_enabled,
    )
    transcript = TranscriptManager()

    stats_lock = threading.Lock()
    counters: dict[str, int] = {
        "utterances": 0,
        "suggestions": 0,
        "fallbacks": 0,
        "fallback_timeout": 0,
        "fallback_invalid_json": 0,
        "fallback_repetition": 0,
        "fallback_banned_phrase": 0,
        "fallback_unverified_number": 0,
        "fallback_no_llm": 0,
        "fallback_cancelled": 0,
        "queue_overflows": 0,
        "errors": 0,
    }

    def on_error(msg: str) -> None:
        _LOGGER.error("Soak worker error: %s", msg)
        with stats_lock:
            counters["errors"] += 1

    def on_suggestion(sug: Suggestion, timings: StageTimings) -> None:
        # Ignore Stage-1 instant preview before Stage-2 AI finishes (still log cards-only fallbacks).
        if sug.stage == "card" and not timings.used_cards_only:
            return
        ui_ts = time.perf_counter()
        db.add_suggestion(
            suggestion_id=sug.id,
            session_id=session_id,
            utterance_id=sug.utterance_id,
            payload={
                "intent": sug.intent,
                "suggested_reply": sug.suggested_reply,
                "reason": sug.reason,
                "strategy": sug.strategy,
                "confidence": sug.confidence,
            },
            shown_at=time.time(),
        )
        timing_rec.record(
            TimingRecord.from_timestamps(
                utterance_id=sug.utterance_id,
                eot_detected_s=timings.eot_detected_s,
                asr_final_s=timings.asr_final_s,
                retrieval_done_s=timings.retrieval_done_s,
                llm_first_token_s=timings.llm_first_token_s,
                llm_complete_s=timings.llm_complete_s,
                ui_shown_s=ui_ts,
                used_cards_only=timings.used_cards_only,
                trigger_start_s=timings.trigger_start_s,
                card_shown_s=getattr(timings, "card_shown_s", None),
                prompt_tokens=int(getattr(timings, "prompt_tokens", 0)),
                prefill_ms=float(getattr(timings, "prefill_ms", 0.0)),
                llm_skipped=bool(getattr(timings, "llm_skipped", False)),
                cache_hit=bool(getattr(timings, "cache_hit", False)),
                timeout_count=int(getattr(timings, "timeout_count", 0)),
            )
        )
        with stats_lock:
            counters["suggestions"] += 1
            if timings.used_cards_only:
                counters["fallbacks"] += 1
                reason_key = f"fallback_{timings.fallback_reason or 'invalid_json'}"
                if reason_key in counters:
                    counters[reason_key] += 1

    recommender = RecommenderService(
        config=cfg,
        system_prompt_path=APP_DIR / "prompts" / "copilot_system.txt",
        retriever=retriever,
        context_engine=ctx,
        llm_engine=llm,
        on_suggestion=on_suggestion,
        on_status=lambda _s: None,
    )
    recommender.set_active_pack(pack)
    recommender.set_recent_finals_provider(lambda: transcript.snapshot()[1])

    def on_utterance(utt: Utterance) -> None:
        safe = transcript.add_utterance(utt)
        if not safe.is_final:
            return
        db.add_utterance(safe)
        ctx.process_utterance(safe)
        recommender.on_final_utterance(safe)
        with stats_lock:
            counters["utterances"] += 1

    you_q: queue.Queue[AudioFrame] = queue.Queue(maxsize=512)
    other_q: queue.Queue[AudioFrame] = queue.Queue(maxsize=512)
    asr = AsrPipelineManager(
        config=cfg,
        app_dir=APP_DIR,
        you_frame_queue=you_q,
        other_frame_queue=other_q,
        on_utterance=on_utterance,
        on_error=on_error,
    )

    you_rb = AudioRingBuffer(int(cfg.audio.sample_rate * cfg.audio.ring_buffer_seconds))
    other_rb = AudioRingBuffer(
        int(cfg.audio.sample_rate * cfg.audio.ring_buffer_seconds)
    )

    proc = psutil.Process(os.getpid())
    proc.cpu_percent(interval=None)  # prime CPU measurement

    recommender.start()
    asr.start(session_id=session_id, language="english")

    output_csv.parent.mkdir(parents=True, exist_ok=True)
    duration_s = minutes * 60.0
    dt = float(cfg.audio.chunk_samples) / float(cfg.audio.sample_rate)

    rows: list[dict[str, Any]] = []
    start_ts = time.monotonic()
    next_sample_ts = start_ts
    next_frame_ts = start_ts
    idx = 0

    def _record_sample(elapsed_s: float, ended_reason: str = "") -> None:
        info = proc.memory_full_info()
        priv_mb = round(float(getattr(info, "private", info.uss)) / (1024**2), 2)
        uss_mb = round(float(info.uss) / (1024**2), 2)
        rss_mb = round(float(info.rss) / (1024**2), 2)
        cpu_pct = round(float(proc.cpu_percent(interval=None)), 1)
        with stats_lock:
            snap = dict(counters)
        row = {
            "elapsed_s": round(elapsed_s, 1),
            "private_mb": priv_mb,
            "uss_mb": uss_mb,
            "rss_mb": rss_mb,
            "cpu_pct": cpu_pct,
            **snap,
            "ended_reason": ended_reason,
        }
        rows.append(row)
        with output_csv.open("w", newline="", encoding="utf-8") as fh:
            writer = csv.DictWriter(fh, fieldnames=list(row.keys()))
            writer.writeheader()
            writer.writerows(rows)
        end_tag = f" end={ended_reason}" if ended_reason else ""
        print(
            f"  [t={elapsed_s:6.1f}s] priv={priv_mb:7.1f}MB uss={uss_mb:6.1f}MB "
            f"rss={rss_mb:7.1f}MB cpu={cpu_pct:5.1f}% utt={snap['utterances']} "
            f"sug={snap['suggestions']} fb={snap['fallbacks']}(rep={snap['fallback_repetition']},"
            f"to={snap['fallback_timeout']},json={snap['fallback_invalid_json']},"
            f"unver={snap['fallback_unverified_number']}) err={snap['errors']}{end_tag}",
            flush=True,
        )

    print(
        f"Starting real-model soak ({minutes:.1f} min, low_memory={low_memory}, "
        f"reset_on_loop={reset_on_loop}, model={llm.resolve_model_path().name})...",
        flush=True,
    )

    ended_reason = "completed"
    cycle_len = max(len(you_cycle), len(other_cycle))
    try:
        _record_sample(0.0)
        next_sample_ts = start_ts + sample_interval_s

        while True:
            now = time.monotonic()
            elapsed = now - start_ts
            if elapsed >= duration_s:
                break

            if reset_on_loop and idx > 0 and idx % cycle_len == 0:
                recommender.reset_session()

            y_pcm = you_cycle[idx % len(you_cycle)]
            o_pcm = other_cycle[idx % len(other_cycle)]
            idx += 1

            you_rb.append(y_pcm)
            other_rb.append(o_pcm)

            y_frame = AudioFrame(
                speaker="you",
                pcm16=y_pcm,
                timestamp_s=elapsed,
                sample_rate=cfg.audio.sample_rate,
            )
            o_frame = AudioFrame(
                speaker="other",
                pcm16=o_pcm,
                timestamp_s=elapsed,
                sample_rate=cfg.audio.sample_rate,
            )
            if put_drop_oldest(you_q, y_frame, _LOGGER, "soak_you_q"):
                with stats_lock:
                    counters["queue_overflows"] += 1
            if put_drop_oldest(other_q, o_frame, _LOGGER, "soak_other_q"):
                with stats_lock:
                    counters["queue_overflows"] += 1

            if now >= next_sample_ts:
                _record_sample(elapsed)
                next_sample_ts += sample_interval_s

            next_frame_ts += dt
            sleep_for = next_frame_ts - time.monotonic()
            if sleep_for > 0:
                time.sleep(min(0.05, sleep_for))
    except KeyboardInterrupt:
        ended_reason = "ctrl_c"
        return 130
    except Exception as exc:
        ended_reason = f"error:{type(exc).__name__}"
        raise
    finally:
        # Always persist a final sample row with ended_reason even on Ctrl+C or exception.
        try:
            _record_sample(time.monotonic() - start_ts, ended_reason=ended_reason)
        except Exception:
            _LOGGER.exception("Failed writing final soak row")
        db.end_session(session_id, time.time())
        asr.stop()
        recommender.stop()
        asr.unload_models()
        llm.unload()
        retriever.close()
        db.close()
        shutil.rmtree(scratch_dir, ignore_errors=True)

        if rows:
            privs = [r["private_mb"] for r in rows]
            usss = [r["uss_mb"] for r in rows]
            rsss = [r["rss_mb"] for r in rows]
            summary = {
                "minutes": minutes,
                "low_memory": low_memory,
                "reset_on_loop": reset_on_loop,
                "ended_reason": ended_reason,
                "model": llm.resolve_model_path().name,
                "samples": len(rows),
                "start_rss_mb": rsss[0],
                "peak_rss_mb": max(rsss),
                "end_rss_mb": rsss[-1],
                "start_uss_mb": usss[0],
                "peak_uss_mb": max(usss),
                "end_uss_mb": usss[-1],
                "start_private_mb": privs[0],
                "peak_private_mb": max(privs),
                "end_private_mb": privs[-1],
                **counters,
            }
            sum_path = output_csv.with_suffix(".summary.json")
            sum_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
            print(f"Soak complete ({ended_reason})! Summary -> {sum_path}", flush=True)
            print(json.dumps(summary, indent=2), flush=True)
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="OCCI V6/V7 Real-Model Soak Test")
    parser.add_argument("--minutes", type=float, default=60.0)
    parser.add_argument("--low-memory", action="store_true")
    parser.add_argument("--interval", type=float, default=30.0)
    parser.add_argument(
        "--reset-on-loop",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Clear shown replies/session state when audio loop restarts",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Optional CSV path (defaults to dated reports/soak_<minutes>min_<YYYYMMDD_HHMM>.csv)",
    )
    args = parser.parse_args()
    output_csv = (
        args.output
        if args.output is not None
        else default_soak_output_path(args.minutes)
    )
    return run_soak(
        minutes=args.minutes,
        low_memory=args.low_memory,
        output_csv=output_csv,
        sample_interval_s=args.interval,
        reset_on_loop=args.reset_on_loop,
    )


if __name__ == "__main__":
    raise SystemExit(main())
