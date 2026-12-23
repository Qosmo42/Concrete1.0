"""Add clean 1:1 verbatim real-human Italian multi-speaker clip from google/fleurs it_it."""

from __future__ import annotations

import json
from pathlib import Path

from build_benchmark_suite import (
    OUT_DIR,
    build_timeline,
    decode_audio_16k,
    fetch_parquet_row_group,
    write_clip_outputs,
)

FLEURS_IT_VAL_URL = (
    "https://huggingface.co/datasets/google/fleurs/resolve/main/parquet-data/it_it/validation-00000-of-00001.parquet"
)


def main() -> None:
    rows = fetch_parquet_row_group(FLEURS_IT_VAL_URL, "fleurs_it_val", row_group=0)
    females = [r for r in rows if r["gender"] == 1 and 9 <= len(r["raw_transcription"].split()) <= 24][:4]
    males = [r for r in rows if r["gender"] == 0 and 9 <= len(r["raw_transcription"].split()) <= 24][:4]

    turns = [
        {"speaker": "SPK_F", "target_dbfs": -20.0, "gap_sec": 0.4, "source_id": females[0]["id"], "text": females[0]["raw_transcription"], "audio": decode_audio_16k(females[0]["audio"])},
        {"speaker": "SPK_M", "target_dbfs": -34.0, "gap_sec": 0.35, "source_id": males[0]["id"], "text": males[0]["raw_transcription"], "audio": decode_audio_16k(males[0]["audio"])},
        {"speaker": "SPK_F", "target_dbfs": -20.0, "gap_sec": -0.60, "source_id": females[1]["id"], "text": females[1]["raw_transcription"], "audio": decode_audio_16k(females[1]["audio"])},
        {"speaker": "SPK_M", "target_dbfs": -34.0, "gap_sec": 0.40, "source_id": males[1]["id"], "text": males[1]["raw_transcription"], "audio": decode_audio_16k(males[1]["audio"])},
        {"speaker": "SPK_F", "target_dbfs": -20.0, "gap_sec": 0.35, "source_id": females[2]["id"], "text": females[2]["raw_transcription"], "audio": decode_audio_16k(females[2]["audio"])},
        {"speaker": "SPK_M", "target_dbfs": -35.0, "gap_sec": 0.35, "source_id": males[2]["id"], "text": males[2]["raw_transcription"], "audio": decode_audio_16k(males[2]["audio"])},
    ]
    audio, refs = build_timeline(turns, "bench_it_2spk_fleurs")
    clip_meta = write_clip_outputs("bench_it_2spk_fleurs", audio, refs, {"language": "it", "dataset": "google/fleurs"})

    manifest_path = OUT_DIR / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    clips = [c for c in manifest["clips"] if c["clip_name"] != "bench_it_2spk_fleurs"]
    clips.append(clip_meta)
    manifest["clips"] = clips
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[DONE] Added bench_it_2spk_fleurs ({clip_meta['duration_seconds']}s)")


if __name__ == "__main__":
    main()
