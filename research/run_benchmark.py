"""Standardized offline benchmark runner comparing AudioFlow v0.3 vs acquired candidates."""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unicodedata
from pathlib import Path
from typing import Any

import numpy as np
import psutil
from scipy.optimize import linear_sum_assignment

ROOT = Path(__file__).resolve().parents[1]
BENCH_DATA = ROOT / "research" / "benchmark_data"
RESULTS_DIR = ROOT / "research" / "benchmark_results"
TRANSCRIPTS_DIR = RESULTS_DIR / "transcripts"

AF_PYTHON = ROOT / ".venv" / "Scripts" / "python.exe"
XXL_EXE = ROOT / "research" / "candidates" / "faster-whisper-xxl" / "Faster-Whisper-XXL" / "faster-whisper-xxl.exe"
TURBO_CT2_DIR = ROOT / "research" / "candidates" / "faster-whisper-xxl" / "Faster-Whisper-XXL" / "_models" / "faster-whisper-large-v3-turbo"
WX_EXE = ROOT / "research" / "candidates" / "whisperx" / ".venv" / "Scripts" / "whisperx.exe"
WX_PY = ROOT / "research" / "candidates" / "whisperx" / ".venv" / "Scripts" / "python.exe"
WX_SCRIPTS = ROOT / "research" / "candidates" / "whisperx" / ".venv" / "Scripts"
SHERPA_PY = ROOT / "research" / "candidates" / "sherpa-onnx" / ".venv" / "Scripts" / "python.exe"

RUNNER_AF = ROOT / "research" / "runners" / "run_audioflow_v03.py"
RUNNER_SHERPA = ROOT / "research" / "runners" / "run_sherpa_onnx.py"
RUNNER_WX_SHERPA = ROOT / "research" / "runners" / "run_whisperx_plus_sherpa.py"


def normalize_words(text: str) -> list[str]:
    """Normalize text consistently (lowercase, NFKC, strip punctuation, keep Italian accents & digits)."""
    norm = unicodedata.normalize("NFKC", text).lower()
    norm = re.sub(r"[^\w]+", " ", norm, flags=re.UNICODE)
    return [w for w in norm.split() if w]


def levenshtein_align(ref: list[str], hyp: list[str]) -> tuple[int, int, int, list[str]]:
    """Compute exact (S, D, I) and per-ref-token status ('OK', 'S', 'D') via Levenshtein DP."""
    n, m = len(ref), len(hyp)
    dp = [[0] * (m + 1) for _ in range(n + 1)]
    bp = [[0] * (m + 1) for _ in range(n + 1)]  # 0=OK/S, 1=D, 2=I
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


def compute_asr_metrics(
    ref_segments: list[dict[str, Any]],
    hyp_segments: list[dict[str, Any]],
    duration: float,
) -> dict[str, Any]:
    """Compute WER, WDR, word recall, quiet-speaker recall, and temporal coverage."""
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

    # Temporal coverage at 10ms resolution
    step = 0.01
    n_frames = max(1, int(round(duration / step)) + 1)
    ref_cov = np.zeros(n_frames, dtype=bool)
    hyp_cov = np.zeros(n_frames, dtype=bool)
    for seg in ref_segments:
        s_i = max(0, int(round(float(seg["start"]) / step)))
        e_i = min(n_frames, int(round(float(seg["end"]) / step)))
        if e_i > s_i:
            ref_cov[s_i:e_i] = True
    for seg in hyp_segments:
        s_i = max(0, int(round(float(seg["start"]) / step)))
        e_i = min(n_frames, int(round(float(seg["end"]) / step)))
        if e_i > s_i:
            hyp_cov[s_i:e_i] = True
    ref_active_n = int(np.sum(ref_cov))
    temporal_coverage = float(np.sum(ref_cov & hyp_cov) / ref_active_n) if ref_active_n > 0 else 0.0

    if not ref_words:
        return {
            "has_text_ref": False,
            "ref_words": 0,
            "hyp_words": len(hyp_words),
            "wer": None,
            "wdr": None,
            "word_recall": None,
            "quiet_word_recall": None,
            "temporal_coverage": round(temporal_coverage, 4),
        }

    sub, dele, ins, statuses = levenshtein_align(ref_words, hyp_words)
    n_ref = len(ref_words)
    wer = (sub + dele + ins) / n_ref
    wdr = dele / n_ref
    recall = 1.0 - wdr

    quiet_indices = [idx for idx, q in enumerate(ref_is_quiet) if q]
    quiet_recall = None
    if quiet_indices:
        quiet_ok_or_sub = sum(1 for idx in quiet_indices if statuses[idx] != "D")
        quiet_exact = sum(1 for idx in quiet_indices if statuses[idx] == "OK")
        quiet_recall = round(quiet_ok_or_sub / len(quiet_indices), 4)
        quiet_exact_recall = round(quiet_exact / len(quiet_indices), 4)
    else:
        quiet_exact_recall = None

    return {
        "has_text_ref": True,
        "ref_words": n_ref,
        "hyp_words": len(hyp_words),
        "substitutions": sub,
        "deletions": dele,
        "insertions": ins,
        "wer": round(wer, 4),
        "wdr": round(wdr, 4),
        "word_recall": round(recall, 4),
        "quiet_word_recall": quiet_recall,
        "quiet_exact_word_recall": quiet_exact_recall,
        "temporal_coverage": round(temporal_coverage, 4),
    }


def compute_der(
    ref_segments: list[dict[str, Any]],
    hyp_segments: list[dict[str, Any]],
    duration: float,
    collar: float = 0.25,
) -> dict[str, Any]:
    """Compute Diarization Error Rate on 10ms frame grid with optimal Hungarian 1-to-1 mapping."""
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
            for boundary in (s_t, e_t):
                c_s = max(0, int(round((boundary - collar) / step)))
                c_e = min(n_frames, int(round((boundary + collar) / step)))
                scored_mask[c_s:c_e] = False

    for seg in hyp_segments:
        s_t, e_t = float(seg["start"]), float(seg["end"])
        if e_t <= s_t:
            continue
        s_i = max(0, int(round(s_t / step)))
        e_i = min(n_frames, int(round(e_t / step)))
        hyp_mat[hyp_map[str(seg["speaker"])], s_i:e_i] = True

    ref_scored = ref_mat[:, scored_mask]
    hyp_scored = hyp_mat[:, scored_mask]

    ref_cnt = ref_scored.sum(axis=0)
    hyp_cnt = hyp_scored.sum(axis=0)
    total_ref = int(ref_cnt.sum())
    if total_ref == 0:
        return {"der": None, "missed_rate": None, "fa_rate": None, "confusion_rate": None, "true_speakers": len(ref_spks), "pred_speakers": len(hyp_spks)}

    missed = int(np.maximum(0, ref_cnt - hyp_cnt).sum())
    fa = int(np.maximum(0, hyp_cnt - ref_cnt).sum())

    if len(ref_spks) > 0 and len(hyp_spks) > 0:
        overlap_matrix = (ref_scored.astype(np.int32) @ hyp_scored.astype(np.int32).T)
        row_ind, col_ind = linear_sum_assignment(-overlap_matrix)
        matched_frames = int(overlap_matrix[row_ind, col_ind].sum())
    else:
        matched_frames = 0

    correct_or_overlap = int(np.minimum(ref_cnt, hyp_cnt).sum())
    confusion = max(0, correct_or_overlap - matched_frames)
    der = (missed + fa + confusion) / total_ref

    return {
        "der": round(der, 4),
        "missed_rate": round(missed / total_ref, 4),
        "fa_rate": round(fa / total_ref, 4),
        "confusion_rate": round(confusion / total_ref, 4),
        "true_speakers": len(ref_spks),
        "pred_speakers": len(hyp_spks),
    }


def run_with_monitor(
    cmd: list[str],
    env: dict[str, str] | None = None,
    cwd: Path | None = None,
    timeout_sec: float = 600.0,
) -> dict[str, Any]:
    """Run subprocess while polling RSS and CPU% across process tree every 200ms."""
    t0 = time.perf_counter()
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=env,
        cwd=str(cwd or ROOT),
    )

    peak_rss = 0
    cpu_samples: list[float] = []
    seen_pids: dict[int, psutil.Process] = {}
    timed_out = False

    def _sample() -> None:
        nonlocal peak_rss
        try:
            parent = psutil.Process(proc.pid)
            procs = [parent, *parent.children(recursive=True)]
        except psutil.Error:
            return
        total_rss = 0
        total_cpu = 0.0
        for p in procs:
            try:
                if p.pid not in seen_pids:
                    seen_pids[p.pid] = p
                    p.cpu_percent(interval=None)
                else:
                    total_cpu += seen_pids[p.pid].cpu_percent(interval=None)
                total_rss += p.memory_info().rss
            except psutil.Error:
                continue
        if total_rss > peak_rss:
            peak_rss = total_rss
        if total_cpu > 0.0:
            cpu_samples.append(total_cpu)

    while proc.poll() is None:
        _sample()
        if time.perf_counter() - t0 > timeout_sec:
            timed_out = True
            try:
                parent = psutil.Process(proc.pid)
                for ch in parent.children(recursive=True):
                    ch.kill()
                parent.kill()
            except psutil.Error:
                proc.kill()
            break
        time.sleep(0.2)

    stdout, stderr = proc.communicate()
    elapsed = round(time.perf_counter() - t0, 3)
    avg_cpu = round(sum(cpu_samples) / len(cpu_samples), 1) if cpu_samples else 0.0
    peak_cpu = round(max(cpu_samples), 1) if cpu_samples else 0.0
    peak_rss_mb = round(peak_rss / (1024 * 1024), 1)

    return {
        "returncode": -999 if timed_out else proc.returncode,
        "timed_out": timed_out,
        "wall_seconds": elapsed,
        "avg_cpu_pct": avg_cpu,
        "peak_cpu_pct": peak_cpu,
        "peak_rss_mb": peak_rss_mb,
        "stdout": stdout[-2000:] if stdout else "",
        "stderr": stderr[-2000:] if stderr else "",
    }


def _parse_ts(ts: str) -> float:
    parts = ts.strip().split(":")
    if len(parts) == 2:
        return int(parts[0]) * 60 + float(parts[1])
    if len(parts) == 3:
        return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
    return float(ts)


def parse_xxl_outputs(txt_path: Path, dump_path: Path | None) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Parse Faster-Whisper-XXL diarized .txt and _diarize_pyannote_v3.0_dump.txt."""
    segments: list[dict[str, Any]] = []
    pat_txt = re.compile(r"^\[([0-9:.]+)\s*-->\s*([0-9:.]+)\]\s*(?:\[([^\]]+)\]:\s*)?(.*)$")
    if txt_path.is_file():
        for line in txt_path.read_text(encoding="utf-8", errors="replace").splitlines():
            m = pat_txt.match(line.strip())
            if m:
                s_t, e_t, spk, text = _parse_ts(m.group(1)), _parse_ts(m.group(2)), (m.group(3) or "SPEAKER_00"), m.group(4).strip()
                if text:
                    segments.append({"start": round(s_t, 3), "end": round(e_t, 3), "speaker": spk, "text": text})

    diar: list[dict[str, Any]] = []
    pat_dump = re.compile(r"^\[\s*([0-9:.]+)\s*-->\s*([0-9:.]+)\]\s+\S+\s+(\S+)")
    if dump_path and dump_path.is_file():
        for line in dump_path.read_text(encoding="utf-8", errors="replace").splitlines():
            m = pat_dump.match(line.strip())
            if m:
                diar.append({"start": round(_parse_ts(m.group(1)), 3), "end": round(_parse_ts(m.group(2)), 3), "speaker": m.group(3)})
    if not diar:
        diar = [{"start": s["start"], "end": s["end"], "speaker": s["speaker"]} for s in segments]
    return segments, diar


def run_single_system_on_wav(system: str, wav_path: Path, lang_hint: str) -> dict[str, Any]:
    """Execute one candidate system on a single WAV file and return segments, diarization, and resource stats."""
    with tempfile.TemporaryDirectory(prefix=f"bench_{system}_") as tmp:
        tmp_dir = Path(tmp)
        if system == "v03_parakeet_prog15":
            out_json = tmp_dir / "out.json"
            env = os.environ.copy()
            env["PYTHONPATH"] = str(ROOT / "src")
            env["HF_HUB_OFFLINE"] = "1"
            mon = run_with_monitor([str(AF_PYTHON), str(RUNNER_AF), "--mode", "parakeet_prog15", "--mic-wav", str(wav_path), "--out-json", str(out_json)], env=env)
            data = json.loads(out_json.read_text(encoding="utf-8")) if out_json.is_file() else {}
            return {"mon": mon, "segments": data.get("segments", []), "diarization": data.get("diarization", [])}

        if system == "v03_whisper_small":
            out_json = tmp_dir / "out.json"
            env = os.environ.copy()
            env["PYTHONPATH"] = str(ROOT / "src")
            env["HF_HUB_OFFLINE"] = "1"
            mon = run_with_monitor([str(AF_PYTHON), str(RUNNER_AF), "--mode", "whisper_small", "--mic-wav", str(wav_path), "--out-json", str(out_json)], env=env)
            data = json.loads(out_json.read_text(encoding="utf-8")) if out_json.is_file() else {}
            return {"mon": mon, "segments": data.get("segments", []), "diarization": data.get("diarization", [])}

        if system in ("faster_whisper_xxl_turbo", "faster_whisper_xxl_turbo_pyvad"):
            local_wav = tmp_dir / wav_path.name
            shutil.copy2(wav_path, local_wav)
            out_dir = tmp_dir / "out"
            out_dir.mkdir()
            cmd = [
                str(XXL_EXE),
                str(local_wav),
                "--model", "turbo",
                "--device", "cpu",
                "--compute_type", "int8",
                "--threads", "6",
                "--diarize", "pyannote_v3.0",
                "--diarize_threads", "6",
                "--diarize_dump",
                "--beep_off",
                "--output_format", "txt", "json",
                "--output_dir", str(out_dir),
            ]
            if system == "faster_whisper_xxl_turbo_pyvad":
                cmd.extend(["--vad_method", "pyannote_onnx_v3"])
            mon = run_with_monitor(cmd)
            stem = local_wav.stem
            txt_p = out_dir / f"{stem}.txt"
            dump_p = tmp_dir / f"{local_wav.name}_diarize_pyannote_v3.0_dump.txt"
            segs, diar = parse_xxl_outputs(txt_p, dump_p)
            return {"mon": mon, "segments": segs, "diarization": diar}

        if system == "whisperx_turbo":
            out_dir = tmp_dir / "out"
            out_dir.mkdir()
            env = os.environ.copy()
            env["PATH"] = f"{WX_SCRIPTS};{env.get('PATH', '')}"
            env["HF_HUB_OFFLINE"] = "1"
            cmd = [
                str(WX_EXE),
                str(wav_path),
                "--model", str(TURBO_CT2_DIR),
                "--device", "cpu",
                "--compute_type", "int8",
                "--vad_method", "silero",
                "--threads", "6",
                "--batch_size", "4",
                "--output_format", "json",
                "--output_dir", str(out_dir),
            ]
            mon = run_with_monitor(cmd, env=env)
            wx_json = out_dir / f"{wav_path.stem}.json"
            segs = []
            if wx_json.is_file():
                d = json.loads(wx_json.read_text(encoding="utf-8"))
                for s in d.get("segments", []):
                    t = str(s.get("text", "")).strip()
                    if t:
                        segs.append({"start": round(float(s["start"]), 3), "end": round(float(s["end"]), 3), "speaker": "SPEAKER_00", "text": t})
            diar = [{"start": s["start"], "end": s["end"], "speaker": s["speaker"]} for s in segs]
            return {"mon": mon, "segments": segs, "diarization": diar}

        if system == "sherpa_onnx_turbo":
            out_json = tmp_dir / "out.json"
            cmd = [str(SHERPA_PY), str(RUNNER_SHERPA), "--wav", str(wav_path), "--out-json", str(out_json), "--language", lang_hint, "--threads", "6"]
            mon = run_with_monitor(cmd)
            data = json.loads(out_json.read_text(encoding="utf-8")) if out_json.is_file() else {}
            return {"mon": mon, "segments": data.get("segments", []), "diarization": data.get("diarization", [])}

        if system in ("whisperx_plus_sherpa", "whisperx_plus_sherpa_lowvad"):
            out_json = tmp_dir / "out.json"
            env = os.environ.copy()
            env["PATH"] = f"{WX_SCRIPTS};{env.get('PATH', '')}"
            env["HF_HUB_OFFLINE"] = "1"
            cmd = [str(WX_PY), str(RUNNER_WX_SHERPA), "--wav", str(wav_path), "--model-dir", str(TURBO_CT2_DIR), "--out-json", str(out_json), "--threads", "6"]
            if system == "whisperx_plus_sherpa_lowvad":
                cmd.extend(["--vad-onset", "0.20"])
            mon = run_with_monitor(cmd, env=env)
            data = json.loads(out_json.read_text(encoding="utf-8")) if out_json.is_file() else {}
            return {"mon": mon, "segments": data.get("segments", []), "diarization": data.get("diarization", [])}

        raise ValueError(f"Unknown system: {system}")


def run_dual_track_system(system: str, mic_wav: Path, sys_wav: Path) -> dict[str, Any]:
    """Evaluate a system on the dual-track simulation (ME + SYSTEM AUDIO)."""
    if system in ("v03_parakeet_prog15", "v03_whisper_small"):
        with tempfile.TemporaryDirectory(prefix=f"bench_{system}_dual_") as tmp:
            out_json = Path(tmp) / "out.json"
            env = os.environ.copy()
            env["PYTHONPATH"] = str(ROOT / "src")
            env["HF_HUB_OFFLINE"] = "1"
            mode = "parakeet_prog15" if system == "v03_parakeet_prog15" else "whisper_small"
            mon = run_with_monitor([str(AF_PYTHON), str(RUNNER_AF), "--mode", mode, "--mic-wav", str(mic_wav), "--sys-wav", str(sys_wav), "--out-json", str(out_json)], env=env)
            data = json.loads(out_json.read_text(encoding="utf-8")) if out_json.is_file() else {}
            return {"mon": mon, "segments": data.get("segments", []), "diarization": data.get("diarization", [])}

    r_mic = run_single_system_on_wav(system, mic_wav, "it")
    r_sys = run_single_system_on_wav(system, sys_wav, "it")

    segs = []
    diar = []
    for prefix, res in (("MIC", r_mic), ("SYS", r_sys)):
        for s in res["segments"]:
            segs.append({**s, "speaker": f"{prefix}_{s['speaker']}"})
        for d in res["diarization"]:
            diar.append({**d, "speaker": f"{prefix}_{d['speaker']}"})
    segs.sort(key=lambda s: (s["start"], s["end"]))
    diar.sort(key=lambda d: (d["start"], d["end"]))

    m1, m2 = r_mic["mon"], r_sys["mon"]
    combined_mon = {
        "returncode": m1["returncode"] if m1["returncode"] != 0 else m2["returncode"],
        "timed_out": m1["timed_out"] or m2["timed_out"],
        "wall_seconds": round(m1["wall_seconds"] + m2["wall_seconds"], 3),
        "avg_cpu_pct": round((m1["avg_cpu_pct"] + m2["avg_cpu_pct"]) / 2.0, 1),
        "peak_cpu_pct": max(m1["peak_cpu_pct"], m2["peak_cpu_pct"]),
        "peak_rss_mb": max(m1["peak_rss_mb"], m2["peak_rss_mb"]),
        "stdout": "",
        "stderr": (m1["stderr"] + "\n" + m2["stderr"]).strip()[-1500:],
    }
    return {"mon": combined_mon, "segments": segs, "diarization": diar}


def save_transcript(system: str, clip_name: str, segments: list[dict[str, Any]], diarization: list[dict[str, Any]], metrics: dict[str, Any]) -> None:
    TRANSCRIPTS_DIR.mkdir(parents=True, exist_ok=True)
    lines = [f"[{s['start']:.2f} - {s['end']:.2f}] [{s['speaker']}] {s['text']}" for s in segments]
    (TRANSCRIPTS_DIR / f"{system}_{clip_name}.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    payload = {"system": system, "clip": clip_name, "metrics": metrics, "segments": segments, "diarization": diarization}
    (TRANSCRIPTS_DIR / f"{system}_{clip_name}.json").write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")


def write_comparison_markdown(results: list[dict[str, Any]]) -> None:
    """Write human-readable comparative report to research/benchmark_results/BENCHMARK_COMPARISON.md."""
    lines = [
        "# AudioFlow — Existing Software Benchmark Comparison",
        "",
        "## 1. Italian Multi-Speaker Summary (Aggregate Across `bench_it_2spk_dialogue`, `bench_it_3spk_meeting_tech`, `bench_dual_track`)",
        "",
        "| System | Avg IT WER | Avg IT WDR | Word Recall | Quiet-Spk Recall | Avg DER @0.25s | Avg DER @0.0s | Avg RTF | Peak RAM (MB) |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    systems = []
    for r in results:
        if r["system"] not in systems:
            systems.append(r["system"])

    it_clips = {"bench_it_2spk_dialogue", "bench_it_3spk_meeting_tech", "bench_dual_track", "bench_it_2spk_fleurs"}
    for sys_name in systems:
        rows = [r for r in results if r["system"] == sys_name and r["clip"] in it_clips and r["asr"].get("wer") is not None]
        if not rows:
            continue
        avg_wer = sum(r["asr"]["wer"] for r in rows) / len(rows)
        avg_wdr = sum(r["asr"]["wdr"] for r in rows) / len(rows)
        avg_rec = sum(r["asr"]["word_recall"] for r in rows) / len(rows)
        q_rows = [r["asr"]["quiet_word_recall"] for r in rows if r["asr"].get("quiet_word_recall") is not None]
        avg_qrec = sum(q_rows) / len(q_rows) if q_rows else 0.0
        avg_der25 = sum(r["der_025"]["der"] for r in rows if r["der_025"]["der"] is not None) / len(rows)
        avg_der00 = sum(r["der_000"]["der"] for r in rows if r["der_000"]["der"] is not None) / len(rows)
        avg_rtf = sum(r["perf"]["rtf"] for r in rows) / len(rows)
        max_rss = max(r["perf"]["peak_rss_mb"] for r in rows)
        lines.append(
            f"| `{sys_name}` | {avg_wer*100:.2f}% | {avg_wdr*100:.2f}% | **{avg_rec*100:.2f}%** | **{avg_qrec*100:.2f}%** | {avg_der25*100:.2f}% | {avg_der00*100:.2f}% | {avg_rtf:.3f}x | {max_rss:.1f} |"
        )

    lines.extend([
        "",
        "## 2. Per-Clip Detailed Breakdown",
        "",
        "| Clip | System | WER | WDR | Recall | Quiet Recall | DER @0.25s | Spk (Pred/True) | Wall (s) | RTF | Avg CPU% | Peak RAM (MB) |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ])
    for r in results:
        asr = r["asr"]
        d25 = r["der_025"]
        p = r["perf"]
        wer_s = f"{asr['wer']*100:.2f}%" if asr.get("wer") is not None else "N/A"
        wdr_s = f"{asr['wdr']*100:.2f}%" if asr.get("wdr") is not None else "N/A"
        rec_s = f"{asr['word_recall']*100:.2f}%" if asr.get("word_recall") is not None else "N/A"
        q_s = f"{asr['quiet_word_recall']*100:.2f}%" if asr.get("quiet_word_recall") is not None else "N/A"
        der_s = f"{d25['der']*100:.2f}%" if d25.get("der") is not None else "N/A"
        spk_s = f"{d25.get('pred_speakers')}/{d25.get('true_speakers')}"
        lines.append(
            f"| `{r['clip']}` | `{r['system']}` | {wer_s} | {wdr_s} | {rec_s} | {q_s} | {der_s} | {spk_s} | {p['wall_seconds']:.2f} | {p['rtf']:.3f}x | {p['avg_cpu_pct']:.1f}% | {p['peak_rss_mb']:.1f} |"
        )

    (RESULTS_DIR / "BENCHMARK_COMPARISON.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--systems",
        nargs="+",
        default=[
            "v03_parakeet_prog15",
            "v03_whisper_small",
            "faster_whisper_xxl_turbo",
            "whisperx_turbo",
            "sherpa_onnx_turbo",
            "whisperx_plus_sherpa",
        ],
    )
    parser.add_argument(
        "--clips",
        nargs="+",
        default=[
            "bench_it_2spk_dialogue",
            "bench_it_3spk_meeting_tech",
            "bench_dual_track",
            "bench_en_2spk_fleurs",
            "bench_en_real_voxconverse",
        ],
    )
    args = parser.parse_args()

    manifest = json.loads((BENCH_DATA / "manifest.json").read_text(encoding="utf-8"))
    by_name = {c["clip_name"]: c for c in manifest["clips"]}
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    summary_path = RESULTS_DIR / "summary.json"

    existing: dict[tuple[str, str], dict[str, Any]] = {}
    if summary_path.is_file():
        for item in json.loads(summary_path.read_text(encoding="utf-8")).get("results", []):
            existing[(item["system"], item["clip"])] = item

    for clip_name in args.clips:
        if clip_name == "bench_dual_track":
            c_mic = by_name["bench_dual_mic"]
            c_sys = by_name["bench_dual_system"]
            duration = max(c_mic["duration_seconds"], c_sys["duration_seconds"])
            ref_segs = sorted([*c_mic["segments"], *c_sys["segments"]], key=lambda s: (s["start"], s["end"]))
            lang_hint = "it"
        else:
            c = by_name[clip_name]
            duration = c["duration_seconds"]
            ref_segs = c["segments"]
            lang_hint = c.get("language", "")

        for sys_name in args.systems:
            print(f"[RUN] system={sys_name} clip={clip_name} ({duration:.1f}s)...", flush=True)
            if clip_name == "bench_dual_track":
                res = run_dual_track_system(sys_name, Path(c_mic["wav_path"]), Path(c_sys["wav_path"]))
            else:
                res = run_single_system_on_wav(sys_name, Path(by_name[clip_name]["wav_path"]), lang_hint)

            mon = res["mon"]
            segs = res["segments"]
            diar = res["diarization"]

            asr_m = compute_asr_metrics(ref_segs, segs, duration)
            der25 = compute_der(ref_segs, diar, duration, collar=0.25)
            der00 = compute_der(ref_segs, diar, duration, collar=0.0)
            perf = {
                "returncode": mon["returncode"],
                "timed_out": mon["timed_out"],
                "wall_seconds": mon["wall_seconds"],
                "rtf": round(mon["wall_seconds"] / max(0.001, duration), 4),
                "avg_cpu_pct": mon["avg_cpu_pct"],
                "peak_cpu_pct": mon["peak_cpu_pct"],
                "peak_rss_mb": mon["peak_rss_mb"],
            }
            if mon["returncode"] != 0:
                perf["stderr_tail"] = mon["stderr"][-400:]

            record = {
                "system": sys_name,
                "clip": clip_name,
                "duration_seconds": duration,
                "asr": asr_m,
                "der_025": der25,
                "der_000": der00,
                "perf": perf,
            }
            save_transcript(sys_name, clip_name, segs, diar, record)
            existing[(sys_name, clip_name)] = record

            ordered = list(existing.values())
            summary_path.write_text(json.dumps({"results": ordered}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            write_comparison_markdown(ordered)
            print(
                f"  -> rc={mon['returncode']} wall={perf['wall_seconds']:.1f}s (RTF {perf['rtf']:.2f}x) "
                f"WER={asr_m.get('wer')} WDR={asr_m.get('wdr')} QRec={asr_m.get('quiet_word_recall')} "
                f"DER@0.25={der25.get('der')} spk={der25.get('pred_speakers')}/{der25.get('true_speakers')} "
                f"RAM={perf['peak_rss_mb']}MB",
                flush=True,
            )

    print("[DONE] Benchmark complete:", summary_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
