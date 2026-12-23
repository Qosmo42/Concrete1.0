"""Mix dev-only clean ASR evaluation WAVs with user-recorded background noise.

Uses only ``numpy`` and the Python standard library to combine clean 16 kHz mono
``dev`` clips (``clip_01``–``clip_07``) under ``data/asr_eval/english/`` with
user-recorded room/background noise clips (``fan.wav``, ``traffic.wav``,
``office.wav``) at 20, 10, and 5 dB SNR into ``data/asr_eval/noisy/``.
"""

from __future__ import annotations

import argparse
import json
import sys
import wave
from pathlib import Path
from typing import Any

import numpy as np
import numpy.typing as npt

APP_DIR = Path(__file__).resolve().parent.parent
EVAL_DIR = APP_DIR / "data" / "asr_eval"
DEFAULT_DEV_CLIPS = tuple(f"clip_{i:02d}" for i in range(1, 8))
DEFAULT_SNR_DBS = (20.0, 10.0, 5.0)
DEFAULT_NOISE_TYPES = ("fan", "traffic", "office")


def read_wav_pcm16_numpy(wav_path: Path) -> tuple[npt.NDArray[np.int16], int]:
    """Read a WAV file using stdlib ``wave`` + ``numpy``, folding channels to mono."""
    with wave.open(str(wav_path), "rb") as wf:
        channels = wf.getnchannels()
        sample_width = wf.getsampwidth()
        sample_rate = wf.getframerate()
        if sample_width != 2:
            raise ValueError(
                f"Expected 16-bit PCM WAV for {wav_path} (got {sample_width * 8}-bit)."
            )
        pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)

    if channels > 1:
        trimmed = (pcm.size // channels) * channels
        pcm = (
            pcm[:trimmed]
            .reshape(-1, channels)
            .astype(np.float64)
            .mean(axis=1)
            .round()
            .astype(np.int16)
        )
    return pcm, sample_rate


def _resample_linear_numpy(
    pcm16: npt.NDArray[np.int16],
    src_rate: int,
    dst_rate: int = 16000,
) -> npt.NDArray[np.int16]:
    """Resample PCM16 audio cleanly using only ``numpy.interp``."""
    if src_rate == dst_rate or pcm16.size == 0:
        return pcm16
    dst_len = max(1, int(round(pcm16.size * float(dst_rate) / float(src_rate))))
    src_x = np.linspace(0.0, 1.0, num=pcm16.size, endpoint=False)
    dst_x = np.linspace(0.0, 1.0, num=dst_len, endpoint=False)
    resampled = np.interp(dst_x, src_x, pcm16.astype(np.float64))
    return np.clip(np.round(resampled), -32768.0, 32767.0).astype(np.int16)


def mix_signal_with_noise_wav_snr(
    speech_pcm16: npt.NDArray[np.int16],
    noise_pcm16: npt.NDArray[np.int16],
    snr_db: float,
    offset_samples: int = 0,
) -> npt.NDArray[np.int16]:
    """Mix speech with recorded background noise at target active-speech SNR (dB)."""
    if speech_pcm16.size == 0:
        return speech_pcm16.copy()
    if noise_pcm16.size == 0:
        raise ValueError("Noise WAV contains zero samples.")

    sig = speech_pcm16.astype(np.float64)
    active = np.abs(sig) > 100.0
    sig_rms = float(np.sqrt(np.mean((sig[active] if np.any(active) else sig) ** 2)))
    if sig_rms <= 1e-6:
        return speech_pcm16.copy()

    # Tile or slice recorded background noise cleanly across speech duration.
    start = offset_samples % noise_pcm16.size
    rolled = np.roll(noise_pcm16.astype(np.float64), -start)
    if rolled.size < sig.size:
        repeats = int(np.ceil(sig.size / float(rolled.size)))
        noise_seg = np.tile(rolled, repeats)[: sig.size]
    else:
        noise_seg = rolled[: sig.size]

    noise_seg = noise_seg - float(np.mean(noise_seg))
    noise_rms = float(np.sqrt(np.mean(noise_seg**2)))
    if noise_rms <= 1e-6:
        raise ValueError("Noise WAV has near-zero RMS energy; cannot reach target SNR.")

    target_noise_rms = sig_rms / (10.0 ** (snr_db / 20.0))
    scaled_noise = noise_seg * (target_noise_rms / noise_rms)
    mixed = np.clip(np.round(sig + scaled_noise), -32768.0, 32767.0)
    return mixed.astype(np.int16)


def _discover_dev_english_wavs(english_dir: Path) -> list[Path]:
    """Find dev WAV files (clip_01..clip_07) recursively under english_dir."""
    if not english_dir.is_dir():
        return []
    found: list[Path] = []
    for wav in sorted(english_dir.rglob("*.wav")):
        if wav.stem in DEFAULT_DEV_CLIPS:
            found.append(wav)
    return found


def build_noisy_dataset(
    eval_dir: Path = EVAL_DIR,
    noise_dir: Path | None = None,
    output_dir: Path | None = None,
    snr_levels: tuple[float, ...] = DEFAULT_SNR_DBS,
) -> dict[str, Any]:
    """Generate dev-only noisy copies from recorded English dev WAVs and recorded noises."""
    english_dir = eval_dir / "english"
    resolved_noise_dir = noise_dir if noise_dir is not None else eval_dir / "_noise"
    resolved_out_dir = output_dir if output_dir is not None else eval_dir / "noisy"

    dev_wavs = _discover_dev_english_wavs(english_dir)
    if not dev_wavs:
        raise FileNotFoundError(
            f"No dev WAV clips (clip_01..clip_07) found under {english_dir}. "
            "Record clean dev clips first using: python tools\\asr_eval.py --record --lang english"
        )

    noise_banks: dict[str, npt.NDArray[np.int16]] = {}
    for noise_name in DEFAULT_NOISE_TYPES:
        noise_wav = resolved_noise_dir / f"{noise_name}.wav"
        if noise_wav.is_file():
            pcm, rate = read_wav_pcm16_numpy(noise_wav)
            noise_banks[noise_name] = _resample_linear_numpy(pcm, rate, 16000)

    if not noise_banks:
        expected = ", ".join(f"{name}.wav" for name in DEFAULT_NOISE_TYPES)
        raise FileNotFoundError(
            f"No recorded noise WAV files found under {resolved_noise_dir}. "
            f"Record yourself with fan/traffic/office background ({expected}) first."
        )

    resolved_out_dir.mkdir(parents=True, exist_ok=True)
    generated: list[dict[str, Any]] = []

    for wav_idx, src_wav in enumerate(dev_wavs):
        src_pcm, src_rate = read_wav_pcm16_numpy(src_wav)
        speech_16k = _resample_linear_numpy(src_pcm, src_rate, 16000)

        txt_candidate = src_wav.with_suffix(".txt")
        if not txt_candidate.is_file():
            txt_candidate = english_dir / f"{src_wav.stem}.txt"
        ref_text = (
            txt_candidate.read_text(encoding="utf-8").strip()
            if txt_candidate.is_file()
            else ""
        )

        meta_candidate = src_wav.with_suffix(".json")
        src_meta: dict[str, Any] = {}
        if meta_candidate.is_file():
            src_meta = json.loads(meta_candidate.read_text(encoding="utf-8"))

        rel_speaker = src_wav.parent.name if src_wav.parent != english_dir else ""
        prefix = f"{rel_speaker}_" if rel_speaker else ""

        for noise_name, noise_pcm in sorted(noise_banks.items()):
            for snr_db in snr_levels:
                stem = f"{prefix}{src_wav.stem}_{noise_name}_{int(snr_db)}db"
                dst_wav = resolved_out_dir / f"{stem}.wav"
                dst_txt = resolved_out_dir / f"{stem}.txt"
                dst_json = resolved_out_dir / f"{stem}.json"

                mixed = mix_signal_with_noise_wav_snr(
                    speech_16k,
                    noise_pcm,
                    snr_db=snr_db,
                    offset_samples=wav_idx * 16000,
                )
                with wave.open(str(dst_wav), "wb") as wf:
                    wf.setnchannels(1)
                    wf.setsampwidth(2)
                    wf.setframerate(16000)
                    wf.writeframes(mixed.tobytes())

                if ref_text:
                    dst_txt.write_text(ref_text + "\n", encoding="utf-8")

                clip_meta = {
                    "clip_id": stem,
                    "source_clip_id": src_wav.stem,
                    "dataset": "noisy",
                    "split": "dev",
                    "speaker_id": src_meta.get("speaker_id", rel_speaker or "unknown"),
                    "gender": src_meta.get("gender", "unknown"),
                    "accent_region": src_meta.get("accent_region", "india"),
                    "device": src_meta.get("device", ""),
                    "channel": f"mic+{noise_name}",
                    "snr_db": snr_db,
                    "noise_type": noise_name,
                    "consent_recorded": bool(src_meta.get("consent_recorded", False)),
                    "duration_seconds": round(mixed.size / 16000.0, 2),
                }
                dst_json.write_text(
                    json.dumps(clip_meta, indent=2, ensure_ascii=False) + "\n",
                    encoding="utf-8",
                )
                generated.append(clip_meta)

    return {"generated_count": len(generated), "clips": generated}


def main() -> int:
    """CLI entry point for building dev-only noisy ASR evaluation mixes."""
    parser = argparse.ArgumentParser(
        description="Mix dev English WAVs with recorded fan/traffic/office noise using numpy."
    )
    parser.add_argument("--eval-dir", type=Path, default=EVAL_DIR)
    parser.add_argument("--noise-dir", type=Path, default=None)
    parser.add_argument("--output-dir", type=Path, default=None)
    args = parser.parse_args()

    try:
        summary = build_noisy_dataset(
            eval_dir=args.eval_dir.resolve(),
            noise_dir=args.noise_dir.resolve() if args.noise_dir else None,
            output_dir=args.output_dir.resolve() if args.output_dir else None,
        )
    except (FileNotFoundError, ValueError) as exc:
        print(f"CANNOT GENERATE NOISY CLIPS: {exc}", file=sys.stderr)
        return 1

    print(
        f"Generated {summary['generated_count']} dev noisy clip(s) in "
        f"{(args.output_dir or args.eval_dir / 'noisy').resolve()}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
