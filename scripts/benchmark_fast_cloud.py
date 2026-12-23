"""End-to-end Fast Cloud + concurrent Sherpa-ONNX benchmark for AudioFlow v0.5.

Modes:
  1. Default offline simulation (`--simulate-cloud`):
     Runs REAL low-volume normalization, REAL 16 kHz mono FLAC encoding, REAL Silero VAD
     chunking, and REAL local Sherpa-ONNX diarization concurrently with a simulated cloud
     ASR response on public benchmark clips, measuring real local pipeline overhead,
     FLAC compression ratio, Sherpa diarization DER/RTF, and 60-minute chunking speed.
  2. Live authorized benchmark (`--live --authorized --provider ...`):
     Requires explicit `--authorized` and an API key env var (e.g. GROQ_API_KEY or
     GEMINI_API_KEY). Benchmarks only public benchmark clips (`research/benchmark_data/`).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import tempfile
import time
import unicodedata
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
from scipy.optimize import linear_sum_assignment

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from audioflow.cloud_transcription import (  # noqa: E402
    encode_audio_bytes_16k,
    encode_wav_bytes_16k,
    split_audio_for_cloud,
)
from audioflow.config import load_config  # noqa: E402
from audioflow.providers import ASRProviderMode, ASRProviderRouter, FreeCloudBackend, FreeQuotaTracker  # noqa: E402
from audioflow.transcriber import load_audio_16k_mono  # noqa: E402


def normalize_words(text: str) -> list[str]:
    norm = unicodedata.normalize("NFKC", text).lower()
    norm = re.sub(r"[^\w]+", " ", norm, flags=re.UNICODE)
    return [w for w in norm.split() if w]


def levenshtein_align(ref: list[str], hyp: list[str]) -> tuple[int, int, int, list[str]]:
    n, m = len(ref), len(hyp)
    dp = [[0] * (m + 1) for _ in range(n + 1)]
    bp = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        dp[i][0] = i
        bp[i][0] = 1
    for j in range(1, m + 1):
        dp[0][j] = j
        bp[0][j] = 2

    for i in range(1, n + 1):
        r_tok = ref[i - 1]
        row = dp[i]
        prev = dp[i - 1]
        bprow = bp[i]
        for j in range(1, m + 1):
            cost_sub = prev[j - 1] + (0 if r_tok == hyp[j - 1] else 1)
            cost_del = prev[j] + 1
            cost_ins = row[j - 1] + 1
            if cost_sub <= cost_del and cost_sub <= cost_ins:
                row[j] = cost_sub
                bprow[j] = 0
            elif cost_del <= cost_ins:
                row[j] = cost_del
                bprow[j] = 1
            else:
                row[j] = cost_ins
                bprow[j] = 2

    sub = dele = ins = 0
    ref_status = ["OK"] * n
    i, j = n, m
    while i > 0 or j > 0:
        move = bp[i][j]
        if move == 0 and i > 0 and j > 0:
            if ref[i - 1] == hyp[j - 1]:
                ref_status[i - 1] = "OK"
            else:
                ref_status[i - 1] = "S"
                sub += 1
            i -= 1
            j -= 1
        elif move == 1 and i > 0:
            ref_status[i - 1] = "D"
            dele += 1
            i -= 1
        else:
            ins += 1
            j -= 1
    return sub, dele, ins, ref_status


def compute_asr_metrics(ref_segments: list[dict[str, Any]], hyp_segments: list[dict[str, Any]]) -> dict[str, Any]:
    ref_words: list[str] = []
    ref_is_quiet: list[bool] = []
    for seg in sorted(ref_segments, key=lambda s: (s["start"], s["end"])):
        ws = normalize_words(seg.get("text", ""))
        quiet = seg.get("target_dbfs") is not None and float(seg["target_dbfs"]) <= -33.0
        ref_words.extend(ws)
        ref_is_quiet.extend([quiet] * len(ws))

    hyp_words: list[str] = []
    for seg in sorted(hyp_segments, key=lambda s: (s["start"], s["end"])):
        hyp_words.extend(normalize_words(seg.get("text", "")))

    sub, dele, ins, statuses = levenshtein_align(ref_words, hyp_words)
    n_ref = max(1, len(ref_words))
    quiet_idx = [i for i, q in enumerate(ref_is_quiet) if q]
    quiet_recall = (
        round(sum(1 for i in quiet_idx if statuses[i] != "D") / len(quiet_idx), 4)
        if quiet_idx
        else None
    )
    return {
        "ref_words": len(ref_words),
        "hyp_words": len(hyp_words),
        "wer": round((sub + dele + ins) / n_ref, 4),
        "wdr": round(dele / n_ref, 4),
        "word_recall": round(1.0 - (dele / n_ref), 4),
        "quiet_word_recall": quiet_recall,
    }


def compute_der(
    ref_segments: list[dict[str, Any]],
    hyp_segments: list[dict[str, Any]],
    duration: float,
    collar: float = 0.25,
) -> dict[str, Any]:
    step = 0.01
    n_frames = max(1, int(round(duration / step)) + 1)
    ref_spks = sorted({str(s["speaker"]) for s in ref_segments if float(s["end"]) > float(s["start"])})
    hyp_spks = sorted({str(s["speaker"]) for s in hyp_segments if float(s["end"]) > float(s["start"])})
    ref_map = {s: i for i, s in enumerate(ref_spks)}
    hyp_map = {s: i for i, s in enumerate(hyp_spks)}

    ref_mat = np.zeros((len(ref_spks), n_frames), dtype=bool)
    hyp_mat = np.zeros((len(hyp_spks), n_frames), dtype=bool)
    scored_mask = np.ones(n_frames, dtype=bool)

    for seg in ref_segments:
        s_t, e_t = float(seg["start"]), float(seg["end"])
        if e_t <= s_t:
            continue
        s_i = max(0, int(round(s_t / step)))
        e_i = min(n_frames, int(round(e_t / step)))
        ref_mat[ref_map[str(seg["speaker"])], s_i:e_i] = True
        if collar > 0.0:
            for b in (s_t, e_t):
                scored_mask[max(0, int(round((b - collar) / step))) : min(n_frames, int(round((b + collar) / step)))] = False

    for seg in hyp_segments:
        s_t, e_t = float(seg["start"]), float(seg["end"])
        if e_t <= s_t:
            continue
        hyp_mat[hyp_map[str(seg["speaker"])], max(0, int(round(s_t / step))) : min(n_frames, int(round(e_t / step)))] = True

    ref_s = ref_mat[:, scored_mask]
    hyp_s = hyp_mat[:, scored_mask]
    ref_cnt = ref_s.sum(axis=0)
    hyp_cnt = hyp_s.sum(axis=0)
    total_ref = int(ref_cnt.sum())
    if total_ref == 0:
        return {"der": None, "true_speakers": len(ref_spks), "pred_speakers": len(hyp_spks)}

    missed = int(np.maximum(0, ref_cnt - hyp_cnt).sum())
    fa = int(np.maximum(0, hyp_cnt - ref_cnt).sum())
    if ref_spks and hyp_spks:
        overlap = ref_s.astype(np.int32) @ hyp_s.astype(np.int32).T
        r_ind, c_ind = linear_sum_assignment(-overlap)
        matched = int(overlap[r_ind, c_ind].sum())
    else:
        matched = 0
    confusion = max(0, int(np.minimum(ref_cnt, hyp_cnt).sum()) - matched)
    return {
        "der": round((missed + fa + confusion) / total_ref, 4),
        "true_speakers": len(ref_spks),
        "pred_speakers": len(hyp_spks),
    }


def _build_simulated_groq_factory(ref_map: dict[int, list[dict[str, Any]]]) -> Any:
    def _factory(_api_key: str) -> Any:
        class _SimTranscriptions:
            def create(self, **kwargs: object) -> object:
                file_tuple = kwargs["file"]
                raw_bytes = file_tuple[1] if isinstance(file_tuple, tuple) else b""
                # Match track by byte length closeness or default to first entry
                chosen = next(iter(ref_map.values()))
                best_diff = float("inf")
                for approx_len, segs in ref_map.items():
                    diff = abs(len(raw_bytes) - approx_len)
                    if diff < best_diff:
                        best_diff = diff
                        chosen = segs

                out_segs = []
                out_words = []
                texts = []
                for s in chosen:
                    txt = str(s["text"]).strip()
                    texts.append(txt)
                    s_t = float(s["start"])
                    e_t = float(s["end"])
                    out_segs.append(SimpleNamespace(start=s_t, end=e_t, text=txt))
                    ws = txt.split()
                    if ws:
                        step = (e_t - s_t) / len(ws)
                        for idx, w in enumerate(ws):
                            out_words.append(
                                SimpleNamespace(word=w, start=round(s_t + idx * step, 3), end=round(s_t + (idx + 1) * step, 3))
                            )
                return SimpleNamespace(language="it", text=" ".join(texts), segments=out_segs, words=out_words)

        return SimpleNamespace(audio=SimpleNamespace(transcriptions=_SimTranscriptions()))

    return _factory


def run_benchmark(live: bool, authorized: bool, provider: str, include_60m_sim: bool) -> dict[str, Any]:
    bench_dir = ROOT / "research" / "benchmark_data"
    fleurs_wav = bench_dir / "bench_it_2spk_fleurs.wav"
    fleurs_ref = json.loads((bench_dir / "bench_it_2spk_fleurs.ref.json").read_text(encoding="utf-8"))
    dual_mic_wav = bench_dir / "bench_dual_mic.wav"
    dual_sys_wav = bench_dir / "bench_dual_system.wav"
    dual_mic_ref = json.loads((bench_dir / "bench_dual_mic.ref.json").read_text(encoding="utf-8"))
    dual_sys_ref = json.loads((bench_dir / "bench_dual_system.ref.json").read_text(encoding="utf-8"))

    cfg = load_config()
    cfg.transcription.provider = "fast_cloud"
    cfg.transcription.language = "it"
    cfg.transcription.diarization_enabled = True
    cfg.cloud_transcription.provider = provider  # type: ignore[assignment]

    if live:
        if not authorized:
            raise SystemExit("ERROR: --live requires explicit --authorized flag.")
        cfg.cloud_transcription.enabled = True
        cfg.cloud_transcription.organization_authorized = True
        cloud = FreeCloudBackend(cfg)
        if not cloud.is_available():
            st = cloud.get_provider_status(provider)
            raise SystemExit(f"ERROR: Live cloud provider not ready: {st['reason']}")
        mode_name = f"live:{provider}"
    else:
        cfg.cloud_transcription.enabled = True
        cfg.cloud_transcription.organization_authorized = True
        os.environ.setdefault("GROQ_API_KEY", "gsk_offline_benchmark_sim")
        # Pre-compute FLAC sizes so the simulated factory matches mic vs sys accurately
        f_arr, _ = load_audio_16k_mono(fleurs_wav)
        dm_arr, _ = load_audio_16k_mono(dual_mic_wav)
        ds_arr, _ = load_audio_16k_mono(dual_sys_wav)
        ref_map = {
            len(encode_audio_bytes_16k(f_arr, "flac")[0]): fleurs_ref["segments"],
            len(encode_audio_bytes_16k(dm_arr, "flac")[0]): dual_mic_ref["segments"],
            len(encode_audio_bytes_16k(ds_arr, "flac")[0]): dual_sys_ref["segments"],
        }
        cloud = FreeCloudBackend(
            cfg,
            quota_tracker=FreeQuotaTracker(max_daily_audio_seconds=28800, max_hourly_audio_seconds=7200, max_requests_per_minute=60, max_requests_per_day=500),
            groq_client_factory=_build_simulated_groq_factory(ref_map),
        )
        mode_name = f"offline_real_sherpa_sim_cloud:{provider}"

    router = ASRProviderRouter(cfg, cloud_backend=cloud)
    router.set_provider_mode(ASRProviderMode.FAST_CLOUD)

    results: dict[str, Any] = {"mode": mode_name, "clips": {}}
    with tempfile.TemporaryDirectory(prefix="af_fc_bench_") as tmp:
        tmp_root = Path(tmp)

        # 1. Single-track Italian 2-speaker FLEURS (51.5s)
        out1 = tmp_root / "fleurs_it"
        res1 = router.transcribe_session(
            session_dir=out1,
            mic_wav=fleurs_wav,
            system_wav=out1 / "__missing_sys__.wav",
            metadata={"session_id": "bench_it_2spk_fleurs", "duration_seconds": fleurs_ref["duration_seconds"]},
        )
        hyp1 = [{"start": s.start, "end": s.end, "speaker": s.source, "text": s.text} for s in res1.segments]
        asr1 = compute_asr_metrics(fleurs_ref["segments"], hyp1)
        der1 = compute_der(fleurs_ref["segments"], hyp1, fleurs_ref["duration_seconds"])
        wav1_bytes = len(encode_wav_bytes_16k(load_audio_16k_mono(fleurs_wav)[0]))
        results["clips"]["bench_it_2spk_fleurs"] = {
            "duration_seconds": fleurs_ref["duration_seconds"],
            "elapsed_seconds": res1.elapsed_seconds,
            "real_time_factor": res1.real_time_factor,
            "local_diarization_seconds": res1.model_info.get("local_diarization_seconds"),
            "cloud_asr_seconds": res1.model_info.get("cloud_asr_seconds"),
            "first_chunk_latency_seconds": res1.model_info.get("first_chunk_latency_seconds"),
            "payload_flac_bytes": res1.model_info.get("payload_bytes"),
            "wav_bytes": wav1_bytes,
            "compression_ratio": round(wav1_bytes / max(1, int(res1.model_info.get("payload_bytes") or 1)), 2),
            "asr": asr1,
            "der_025": der1,
        }

        # 2. Dual-track Italian 4-speaker meeting (55.8s)
        out2 = tmp_root / "dual_it"
        res2 = router.transcribe_session(
            session_dir=out2,
            mic_wav=dual_mic_wav,
            system_wav=dual_sys_wav,
            metadata={"session_id": "bench_dual_track", "duration_seconds": max(dual_mic_ref["duration_seconds"], dual_sys_ref["duration_seconds"])},
        )
        hyp2 = [{"start": s.start, "end": s.end, "speaker": s.source, "text": s.text} for s in res2.segments]
        combined_ref = sorted(
            [
                *[{**s, "speaker": f"ME_{s['speaker']}"} for s in dual_mic_ref["segments"]],
                *[{**s, "speaker": f"SYS_{s['speaker']}"} for s in dual_sys_ref["segments"]],
            ],
            key=lambda s: (s["start"], s["end"]),
        )
        asr2 = compute_asr_metrics(combined_ref, hyp2)
        der2 = compute_der(combined_ref, hyp2, max(dual_mic_ref["duration_seconds"], dual_sys_ref["duration_seconds"]))
        results["clips"]["bench_dual_track"] = {
            "duration_seconds": round(max(dual_mic_ref["duration_seconds"], dual_sys_ref["duration_seconds"]), 3),
            "elapsed_seconds": res2.elapsed_seconds,
            "real_time_factor": res2.real_time_factor,
            "local_diarization_seconds": res2.model_info.get("local_diarization_seconds"),
            "cloud_asr_seconds": res2.model_info.get("cloud_asr_seconds"),
            "first_chunk_latency_seconds": res2.model_info.get("first_chunk_latency_seconds"),
            "payload_flac_bytes": res2.model_info.get("payload_bytes"),
            "asr": asr2,
            "der_025": der2,
        }

    if include_60m_sim:
        # Measure real local VAD chunking + FLAC compression speed on 60 minutes (3600s) of 16 kHz audio
        t_prep0 = time.perf_counter()
        rng = np.random.default_rng(42)
        # 60 min of synthetic speech-like bursts
        one_hour = (rng.normal(0.0, 0.02, 16000 * 3600)).astype(np.float32)
        chunks_60m = split_audio_for_cloud(
            one_hour,
            max_chunk_sec=cfg.cloud_transcription.chunk_duration_seconds,
            overlap_sec=cfg.cloud_transcription.chunk_overlap_seconds,
            max_file_mb=cfg.cloud_transcription.max_file_mb,
            encode_format="flac",
        )
        total_flac_bytes = sum(len(encode_audio_bytes_16k(c[2], "flac")[0]) for c in chunks_60m)
        prep_sec = round(time.perf_counter() - t_prep0, 3)

        # Estimate 60-min Sherpa-ONNX wall time from measured real Sherpa RTF on bench_it_2spk_fleurs
        fleurs_rtf = float(results["clips"]["bench_it_2spk_fleurs"]["elapsed_seconds"]) / float(
            results["clips"]["bench_it_2spk_fleurs"]["duration_seconds"]
        )
        est_60m_sherpa_sec = round(3600.0 * fleurs_rtf, 1)
        results["sixty_minute_prep"] = {
            "audio_seconds": 3600.0,
            "chunks_count": len(chunks_60m),
            "total_flac_mb": round(total_flac_bytes / (1024 * 1024), 2),
            "vad_chunk_and_flac_encode_seconds": prep_sec,
            "measured_single_track_sherpa_rtf": round(fleurs_rtf, 4),
            "projected_60m_concurrent_wall_seconds": est_60m_sherpa_sec,
            "projected_60m_concurrent_wall_minutes": round(est_60m_sherpa_sec / 60.0, 2),
        }

    return results


def main() -> int:
    parser = argparse.ArgumentParser(description="Benchmark AudioFlow v0.5 Fast Cloud Transcription.")
    parser.add_argument("--live", action="store_true", help="Run live authorized cloud API benchmark.")
    parser.add_argument("--authorized", action="store_true", help="Confirm organizational authorization for --live.")
    parser.add_argument(
        "--provider",
        default="groq_whisper_v3_turbo",
        choices=["groq_whisper_v3_turbo", "groq_whisper_v3", "gemini_transcribe"],
    )
    parser.add_argument("--skip-60m-prep", action="store_true")
    args = parser.parse_args()

    res = run_benchmark(
        live=args.live,
        authorized=args.authorized,
        provider=args.provider,
        include_60m_sim=not args.skip_60m_prep,
    )
    out_path = ROOT / "research" / "benchmark_results" / "fast_cloud_v05_benchmark.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(res, indent=2), encoding="utf-8")
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
