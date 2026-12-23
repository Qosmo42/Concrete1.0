"""Build reproducible, non-confidential real-human Italian & English multi-speaker benchmark suite."""

from __future__ import annotations

import io
import json
import math
import ssl
import urllib.request
from pathlib import Path
from typing import Any

import numpy as np
import pyarrow.parquet as pq
import soundfile as sf
import truststore
from scipy.signal import resample_poly

SR = 16000
OUT_DIR = Path(__file__).resolve().parent / "benchmark_data"
CACHE_DIR = OUT_DIR / "_hf_cache"

VOXPOPULI_IT_URL = (
    "https://huggingface.co/datasets/facebook/voxpopuli/resolve/main/it/test-00000-of-00001.parquet"
)
FLEURS_EN_VAL_URL = (
    "https://huggingface.co/datasets/google/fleurs/resolve/main/parquet-data/en_us/validation-00000-of-00001.parquet"
)
VOXCONVERSE_DEV0_URL = (
    "https://huggingface.co/datasets/diarizers-community/voxconverse/resolve/main/data/dev-00000-of-00005.parquet"
)


class HttpRangeFile(io.RawIOBase):
    """Seekable HTTP Range reader for selective Parquet row-group downloads."""

    def __init__(self, url: str) -> None:
        self.url = url
        self.ctx = truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "AudioFlow"})
        with urllib.request.urlopen(req, context=self.ctx, timeout=30) as resp:
            self.length = int(resp.headers["Content-Length"])
        self.pos = 0

    def readable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return True

    def tell(self) -> int:
        return self.pos

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        if whence == io.SEEK_SET:
            self.pos = offset
        elif whence == io.SEEK_CUR:
            self.pos += offset
        elif whence == io.SEEK_END:
            self.pos = self.length + offset
        return self.pos

    def readinto(self, b: bytearray | memoryview) -> int:
        if self.pos >= self.length:
            return 0
        end = min(self.length - 1, self.pos + len(b) - 1)
        req = urllib.request.Request(
            self.url,
            headers={"User-Agent": "AudioFlow", "Range": f"bytes={self.pos}-{end}"},
        )
        with urllib.request.urlopen(req, context=self.ctx, timeout=120) as resp:
            data = resp.read()
        n = len(data)
        b[:n] = data
        self.pos += n
        return n


def decode_audio_16k(audio_cell: dict[str, Any]) -> np.ndarray:
    """Decode HF Parquet audio dict bytes to mono 16 kHz float32."""
    raw = audio_cell["bytes"]
    data, sr = sf.read(io.BytesIO(raw), dtype="float32", always_2d=True)
    mono = data.mean(axis=1, dtype=np.float32) if data.shape[1] > 1 else data[:, 0]
    if sr != SR:
        g = math.gcd(SR, int(sr))
        mono = resample_poly(mono, SR // g, int(sr) // g).astype(np.float32)
    return np.ascontiguousarray(mono, dtype=np.float32)


def trim_silence(audio: np.ndarray, threshold: float = 0.008, pad_sec: float = 0.08) -> np.ndarray:
    """Trim leading/trailing silence while keeping brief natural breath padding."""
    idx = np.flatnonzero(np.abs(audio) >= threshold)
    if idx.size == 0:
        return audio
    pad = int(pad_sec * SR)
    s = max(0, int(idx[0]) - pad)
    e = min(audio.size, int(idx[-1]) + pad)
    return np.ascontiguousarray(audio[s:e], dtype=np.float32)


def normalize_active_rms(audio: np.ndarray, target_dbfs: float) -> np.ndarray:
    """Scale active speech RMS to target_dbfs with peak safety (< 0.92)."""
    abs_a = np.abs(audio)
    peak = float(np.max(abs_a)) if audio.size else 0.0
    if peak < 1e-6:
        return audio
    active = audio[abs_a >= max(peak * 0.05, 1e-4)]
    rms = float(np.sqrt(np.mean(np.square(active if active.size > 0 else audio))))
    if rms < 1e-6:
        return audio
    target_rms = 10.0 ** (target_dbfs / 20.0)
    gain = target_rms / rms
    if peak * gain > 0.92:
        gain = 0.92 / peak
    return np.ascontiguousarray(audio * gain, dtype=np.float32)


def build_timeline(
    turns: list[dict[str, Any]],
    clip_name: str,
    noise_floor_rms: float = 0.00025,
) -> tuple[np.ndarray, list[dict[str, Any]]]:
    """Mix speaker turns onto a shared 16 kHz timeline with overlaps and mild room noise."""
    cursor = 0.6
    placed: list[tuple[float, float, dict[str, Any], np.ndarray]] = []
    max_end = 1.0

    for item in turns:
        audio = trim_silence(item["audio"])
        audio = normalize_active_rms(audio, item["target_dbfs"])
        dur = audio.size / SR
        gap = float(item.get("gap_sec", 0.5))
        start = max(0.2, cursor + gap)
        end = start + dur
        placed.append((start, end, item, audio))
        max_end = max(max_end, end + 0.6)
        cursor = end

    total_samples = int(math.ceil(max_end * SR))
    rng = np.random.default_rng(42)
    mix = rng.normal(0.0, noise_floor_rms, size=total_samples).astype(np.float32)

    refs: list[dict[str, Any]] = []
    for start, end, item, audio in placed:
        s_idx = int(round(start * SR))
        e_idx = s_idx + audio.size
        if e_idx > mix.size:
            mix = np.pad(mix, (0, e_idx - mix.size))
        mix[s_idx:e_idx] += audio
        refs.append(
            {
                "speaker": item["speaker"],
                "start": round(start, 3),
                "end": round(end, 3),
                "target_dbfs": item["target_dbfs"],
                "source_id": item["source_id"],
                "text": item["text"].strip(),
            }
        )

    peak = float(np.max(np.abs(mix))) if mix.size else 0.0
    if peak > 0.95:
        mix = (mix * (0.95 / peak)).astype(np.float32)

    return mix, refs


def write_clip_outputs(
    clip_name: str,
    audio: np.ndarray,
    refs: list[dict[str, Any]],
    extra_meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Save 16 kHz PCM16 WAV, .ref.rttm, .ref.txt, and .ref.json."""
    wav_path = OUT_DIR / f"{clip_name}.wav"
    rttm_path = OUT_DIR / f"{clip_name}.ref.rttm"
    txt_path = OUT_DIR / f"{clip_name}.ref.txt"
    json_path = OUT_DIR / f"{clip_name}.ref.json"

    sf.write(str(wav_path), audio, SR, subtype="PCM_16")

    rttm_lines = []
    txt_lines = []
    for seg in refs:
        dur = max(0.01, seg["end"] - seg["start"])
        rttm_lines.append(
            f"SPEAKER {clip_name} 1 {seg['start']:.3f} {dur:.3f} <NA> <NA> {seg['speaker']} <NA> <NA>"
        )
        if seg.get("text"):
            txt_lines.append(f"[{seg['start']:.2f} - {seg['end']:.2f}] [{seg['speaker']}] {seg['text']}")

    rttm_path.write_text("\n".join(rttm_lines) + "\n", encoding="utf-8")
    txt_path.write_text("\n".join(txt_lines) + "\n", encoding="utf-8")

    payload = {
        "clip_name": clip_name,
        "wav_path": str(wav_path),
        "duration_seconds": round(audio.size / SR, 3),
        "speakers": sorted({s["speaker"] for s in refs}),
        "segments": refs,
    }
    if extra_meta:
        payload.update(extra_meta)
    json_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return payload


def fetch_parquet_row_group(url: str, cache_name: str, row_group: int = 0) -> list[dict[str, Any]]:
    """Read row group from remote parquet via HTTP Range and cache local metadata/rows."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    print(f"[FETCH] Reading row group {row_group} from {url}...")
    pf = pq.ParquetFile(io.BufferedReader(HttpRangeFile(url), buffer_size=512 * 1024))
    table = pf.read_row_group(row_group)
    rows = table.to_pylist()
    print(f"[FETCH] Loaded {len(rows)} rows for {cache_name}")
    return rows


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Fetch VoxPopuli Italian test row group 0
    vp_rows = fetch_parquet_row_group(VOXPOPULI_IT_URL, "voxpopuli_it_rg0", row_group=0)
    by_spk: dict[str, list[dict[str, Any]]] = {}
    for r in vp_rows:
        if not r.get("is_gold_transcript"):
            continue
        spk = str(r.get("speaker_id") or "")
        txt = str(r.get("raw_text") or "").strip()
        if not spk or spk == "None" or len(txt.split()) < 7:
            continue
        by_spk.setdefault(spk, []).append(r)

    # Select distinct speakers:
    # 124814 (female, 26 utts), 124772 (male, 18 utts), 96994 (male, 26 utts), 97197 (male, 29 utts)
    def pick_utts(spk_id: str, count: int, min_words: int = 9, max_words: int = 24) -> list[dict[str, Any]]:
        cands = [
            r for r in by_spk[spk_id]
            if min_words <= len(r["raw_text"].split()) <= max_words
        ]
        if len(cands) < count:
            cands = by_spk[spk_id]
        # Prefer utterances with technical/institutional terms
        tech_kw = ("europe", "commissione", "sistema", "dati", "energia", "sicurezza", "progetto", "sviluppo", "norma", "mercato", "risorse", "digitale", "accordo")
        cands_sorted = sorted(
            cands,
            key=lambda r: (
                -sum(1 for k in tech_kw if k in r["raw_text"].lower()),
                len(r["raw_text"]),
            ),
        )
        return cands_sorted[:count]

    spk_f1 = pick_utts("124814", 6)
    spk_m1 = pick_utts("124772", 6)
    spk_m2 = pick_utts("96994", 6)
    spk_m3 = pick_utts("97197", 4)

    manifest_clips: list[dict[str, Any]] = []

    # Clip 1: Italian 2-speaker dialogue (Normal -20 dBFS vs Quiet -34 dBFS, overlaps/interruptions)
    turns_2spk = [
        {"speaker": "SPK_A", "target_dbfs": -20.0, "gap_sec": 0.4, "source_id": spk_f1[0]["audio_id"], "text": spk_f1[0]["raw_text"], "audio": decode_audio_16k(spk_f1[0]["audio"])},
        {"speaker": "SPK_B", "target_dbfs": -34.0, "gap_sec": 0.35, "source_id": spk_m1[0]["audio_id"], "text": spk_m1[0]["raw_text"], "audio": decode_audio_16k(spk_m1[0]["audio"])},
        {"speaker": "SPK_A", "target_dbfs": -20.0, "gap_sec": -0.75, "source_id": spk_f1[1]["audio_id"], "text": spk_f1[1]["raw_text"], "audio": decode_audio_16k(spk_f1[1]["audio"])},  # interruption overlap
        {"speaker": "SPK_B", "target_dbfs": -34.0, "gap_sec": 0.45, "source_id": spk_m1[1]["audio_id"], "text": spk_m1[1]["raw_text"], "audio": decode_audio_16k(spk_m1[1]["audio"])},
        {"speaker": "SPK_A", "target_dbfs": -21.0, "gap_sec": 0.30, "source_id": spk_f1[2]["audio_id"], "text": spk_f1[2]["raw_text"], "audio": decode_audio_16k(spk_f1[2]["audio"])},
        {"speaker": "SPK_B", "target_dbfs": -33.0, "gap_sec": -0.65, "source_id": spk_m1[2]["audio_id"], "text": spk_m1[2]["raw_text"], "audio": decode_audio_16k(spk_m1[2]["audio"])},  # overlap
        {"speaker": "SPK_A", "target_dbfs": -20.0, "gap_sec": 0.50, "source_id": spk_f1[3]["audio_id"], "text": spk_f1[3]["raw_text"], "audio": decode_audio_16k(spk_f1[3]["audio"])},
        {"speaker": "SPK_B", "target_dbfs": -35.0, "gap_sec": 0.40, "source_id": spk_m1[3]["audio_id"], "text": spk_m1[3]["raw_text"], "audio": decode_audio_16k(spk_m1[3]["audio"])},
    ]
    a2, r2 = build_timeline(turns_2spk, "bench_it_2spk_dialogue")
    manifest_clips.append(write_clip_outputs("bench_it_2spk_dialogue", a2, r2, {"language": "it", "dataset": "facebook/voxpopuli"}))

    # Clip 2: Italian 3-speaker meeting with technical/formal terms, 3 distances (-19, -26, -35 dBFS), overlaps
    turns_3spk = [
        {"speaker": "SPK_A", "target_dbfs": -19.0, "gap_sec": 0.4, "source_id": spk_f1[4]["audio_id"], "text": spk_f1[4]["raw_text"], "audio": decode_audio_16k(spk_f1[4]["audio"])},
        {"speaker": "SPK_B", "target_dbfs": -26.0, "gap_sec": 0.35, "source_id": spk_m2[0]["audio_id"], "text": spk_m2[0]["raw_text"], "audio": decode_audio_16k(spk_m2[0]["audio"])},
        {"speaker": "SPK_C", "target_dbfs": -35.0, "gap_sec": 0.45, "source_id": spk_m1[4]["audio_id"], "text": spk_m1[4]["raw_text"], "audio": decode_audio_16k(spk_m1[4]["audio"])},
        {"speaker": "SPK_A", "target_dbfs": -19.0, "gap_sec": -0.70, "source_id": spk_f1[5]["audio_id"], "text": spk_f1[5]["raw_text"], "audio": decode_audio_16k(spk_f1[5]["audio"])},
        {"speaker": "SPK_B", "target_dbfs": -27.0, "gap_sec": 0.35, "source_id": spk_m2[1]["audio_id"], "text": spk_m2[1]["raw_text"], "audio": decode_audio_16k(spk_m2[1]["audio"])},
        {"speaker": "SPK_C", "target_dbfs": -35.0, "gap_sec": -0.60, "source_id": spk_m1[5]["audio_id"], "text": spk_m1[5]["raw_text"], "audio": decode_audio_16k(spk_m1[5]["audio"])},
        {"speaker": "SPK_B", "target_dbfs": -26.0, "gap_sec": 0.40, "source_id": spk_m2[2]["audio_id"], "text": spk_m2[2]["raw_text"], "audio": decode_audio_16k(spk_m2[2]["audio"])},
        {"speaker": "SPK_C", "target_dbfs": -34.0, "gap_sec": 0.40, "source_id": spk_m2[3]["audio_id"] if False else spk_m3[0]["audio_id"], "text": spk_m3[0]["raw_text"], "audio": decode_audio_16k(spk_m3[0]["audio"])} if False else None,
    ]
    turns_3spk = [t for t in turns_3spk if t is not None]
    # Keep SPK_C strictly speaker 124772, add 2 more turns across A, B, C
    turns_3spk.extend([
        {"speaker": "SPK_C", "target_dbfs": -34.0, "gap_sec": 0.35, "source_id": by_spk["124772"][6]["audio_id"], "text": by_spk["124772"][6]["raw_text"], "audio": decode_audio_16k(by_spk["124772"][6]["audio"])},
        {"speaker": "SPK_A", "target_dbfs": -20.0, "gap_sec": 0.40, "source_id": by_spk["124814"][6]["audio_id"], "text": by_spk["124814"][6]["raw_text"], "audio": decode_audio_16k(by_spk["124814"][6]["audio"])},
    ])
    a3, r3 = build_timeline(turns_3spk, "bench_it_3spk_meeting_tech")
    manifest_clips.append(write_clip_outputs("bench_it_3spk_meeting_tech", a3, r3, {"language": "it", "dataset": "facebook/voxpopuli"}))

    # Clip 3: Dual-track simulation (mic: near user -19 dBFS + quiet colleague -35 dBFS; system: 2 remote speakers -22 & -28 dBFS)
    mic_turns = [
        {"speaker": "ME_NEAR", "target_dbfs": -19.0, "gap_sec": 0.5, "source_id": spk_m3[0]["audio_id"], "text": spk_m3[0]["raw_text"], "audio": decode_audio_16k(spk_m3[0]["audio"])},
        {"speaker": "ME_QUIET", "target_dbfs": -35.0, "gap_sec": 8.0, "source_id": spk_m2[3]["audio_id"], "text": spk_m2[3]["raw_text"], "audio": decode_audio_16k(spk_m2[3]["audio"])},
        {"speaker": "ME_NEAR", "target_dbfs": -19.0, "gap_sec": 7.5, "source_id": spk_m3[1]["audio_id"], "text": spk_m3[1]["raw_text"], "audio": decode_audio_16k(spk_m3[1]["audio"])},
    ]
    sys_turns = [
        {"speaker": "SYS_1", "target_dbfs": -22.0, "gap_sec": 5.5, "source_id": by_spk["124814"][7]["audio_id"], "text": by_spk["124814"][7]["raw_text"], "audio": decode_audio_16k(by_spk["124814"][7]["audio"])},
        {"speaker": "SYS_2", "target_dbfs": -28.0, "gap_sec": 7.0, "source_id": by_spk["124772"][7]["audio_id"], "text": by_spk["124772"][7]["raw_text"], "audio": decode_audio_16k(by_spk["124772"][7]["audio"])},
        {"speaker": "SYS_1", "target_dbfs": -22.0, "gap_sec": 6.5, "source_id": by_spk["124814"][8]["audio_id"], "text": by_spk["124814"][8]["raw_text"], "audio": decode_audio_16k(by_spk["124814"][8]["audio"])},
    ]
    amic, rmic = build_timeline(mic_turns, "bench_dual_mic")
    asys, rsys = build_timeline(sys_turns, "bench_dual_system")
    max_len = max(amic.size, asys.size)
    amic = np.pad(amic, (0, max_len - amic.size))
    asys = np.pad(asys, (0, max_len - asys.size))
    manifest_clips.append(write_clip_outputs("bench_dual_mic", amic, rmic, {"language": "it", "track": "ME", "dataset": "facebook/voxpopuli"}))
    manifest_clips.append(write_clip_outputs("bench_dual_system", asys, rsys, {"language": "it", "track": "SYSTEM AUDIO", "dataset": "facebook/voxpopuli"}))

    # 2. FLEURS EN validation (real male & female English human speech)
    fl_rows = fetch_parquet_row_group(FLEURS_EN_VAL_URL, "fleurs_en_val", row_group=0)
    males = [r for r in fl_rows if r["gender"] == 0 and 8 <= len(r["raw_transcription"].split()) <= 25][:4]
    females = [r for r in fl_rows if r["gender"] == 1 and 8 <= len(r["raw_transcription"].split()) <= 25][:4]
    turns_en = [
        {"speaker": "SPK_F", "target_dbfs": -20.0, "gap_sec": 0.4, "source_id": females[0]["id"], "text": females[0]["raw_transcription"], "audio": decode_audio_16k(females[0]["audio"])},
        {"speaker": "SPK_M", "target_dbfs": -33.0, "gap_sec": 0.35, "source_id": males[0]["id"], "text": males[0]["raw_transcription"], "audio": decode_audio_16k(males[0]["audio"])},
        {"speaker": "SPK_F", "target_dbfs": -20.0, "gap_sec": -0.60, "source_id": females[1]["id"], "text": females[1]["raw_transcription"], "audio": decode_audio_16k(females[1]["audio"])},
        {"speaker": "SPK_M", "target_dbfs": -33.0, "gap_sec": 0.40, "source_id": males[1]["id"], "text": males[1]["raw_transcription"], "audio": decode_audio_16k(males[1]["audio"])},
        {"speaker": "SPK_F", "target_dbfs": -20.0, "gap_sec": 0.35, "source_id": females[2]["id"], "text": females[2]["raw_transcription"], "audio": decode_audio_16k(females[2]["audio"])},
        {"speaker": "SPK_M", "target_dbfs": -34.0, "gap_sec": 0.35, "source_id": males[2]["id"], "text": males[2]["raw_transcription"], "audio": decode_audio_16k(males[2]["audio"])},
    ]
    a_en, r_en = build_timeline(turns_en, "bench_en_2spk_fleurs")
    manifest_clips.append(write_clip_outputs("bench_en_2spk_fleurs", a_en, r_en, {"language": "en", "dataset": "google/fleurs"}))

    # 3. VoxConverse organic multi-speaker recording (row 4: ~44s, 2 real speakers, 9 turns)
    vc_rows = fetch_parquet_row_group(VOXCONVERSE_DEV0_URL, "voxconverse_dev0", row_group=0)
    vc_row = vc_rows[4]
    vc_audio = decode_audio_16k(vc_row["audio"])
    vc_refs = []
    for ts_s, ts_e, spk in zip(vc_row["timestamps_start"], vc_row["timestamps_end"], vc_row["speakers"]):
        vc_refs.append({"speaker": str(spk), "start": round(float(ts_s), 3), "end": round(float(ts_e), 3), "target_dbfs": None, "source_id": "vc_dev_row4", "text": ""})
    manifest_clips.append(write_clip_outputs("bench_en_real_voxconverse", vc_audio, vc_refs, {"language": "en", "dataset": "diarizers-community/voxconverse", "has_text_ref": False}))

    (OUT_DIR / "manifest.json").write_text(
        json.dumps({"clips": manifest_clips}, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print("[DONE] Built benchmark suite:", [c["clip_name"] for c in manifest_clips])


if __name__ == "__main__":
    main()
