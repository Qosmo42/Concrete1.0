"""Audio format encoding, dynamic polish, and clip merging with ffmpeg."""

import os
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Any

POLISH_FILTER = (
    "acompressor=threshold=-18dB:ratio=3:attack=5:release=50,"
    "loudnorm=I=-16:TP=-1.5:LRA=11"
)

AUDIO_FORMATS: dict[str, tuple[str, str, str]] = {
    "mp3-std": (".mp3", "MP3 Standard", "~190 kbps VBR, balanced size"),
    "mp3-high": (".mp3", "MP3 High", "320 kbps CBR, max MP3 quality"),
    "mp3-small": (".mp3", "MP3 Compact", "96 kbps CBR, smallest drafts"),
    "wav": (".wav", "WAV (Lossless)", "24 kHz 16-bit PCM, best for editing"),
}


def format_ext(fmt_key: str) -> str:
    """Return the output file extension for a format key."""
    return AUDIO_FORMATS[fmt_key][0]


def _require_ffmpeg() -> str:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError(
            "ffmpeg is required for audio processing. Install it with: brew install ffmpeg"
        )
    return ffmpeg


def _codec_args(fmt_key: str) -> list[str]:
    if fmt_key == "wav":
        return ["-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le"]
    if fmt_key == "mp3-high":
        return ["-c:a", "libmp3lame", "-b:a", "320k"]
    if fmt_key == "mp3-small":
        return ["-c:a", "libmp3lame", "-b:a", "96k"]
    return ["-c:a", "libmp3lame", "-q:a", "2"]


def encode_audio(
    src_path: Path, dest_path: Path, fmt_key: str, polish: bool = False
) -> None:
    """Encode an audio file to the chosen format with optional voiceover polish."""
    if not polish and src_path.suffix.lower() == ".wav" and fmt_key == "wav":
        if src_path.resolve() != dest_path.resolve():
            shutil.copy2(src_path, dest_path)
        return
    if not polish and src_path.suffix.lower() == ".mp3" and fmt_key == "mp3-std":
        if src_path.resolve() != dest_path.resolve():
            shutil.copy2(src_path, dest_path)
        return

    ffmpeg = _require_ffmpeg()
    cmd = [ffmpeg, "-y", "-loglevel", "error", "-i", str(src_path)]
    if polish:
        cmd += ["-af", POLISH_FILTER]
    cmd += _codec_args(fmt_key) + [str(dest_path)]

    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"ffmpeg failed: {result.stderr.strip()}")


def _make_silence(ffmpeg: str, dest: Path, duration_ms: int) -> None:
    """Generate a mono 24 kHz WAV silence clip of the requested length."""
    seconds = max(0.0, duration_ms) / 1000.0
    cmd = [
        ffmpeg, "-y", "-loglevel", "error",
        "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
        "-t", f"{seconds:.3f}",
        "-c:a", "pcm_s16le",
        str(dest),
    ]
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"ffmpeg silence failed: {result.stderr.strip()}")


def combine_audio_files(
    part_files: list[Path],
    output_file: Path,
    fmt_key: str,
    pause_ms: int = 0,
    polish: bool = False,
) -> None:
    """Combine clips into one output file with optional pause gaps and polish."""
    ffmpeg = _require_ffmpeg()
    output_file.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="zentts_merge_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        norm_parts: list[Path] = []
        for idx, part in enumerate(part_files, start=1):
            wav_part = tmp_path / f"norm_{idx:04d}.wav"
            encode_audio(part, wav_part, "wav", polish=False)
            norm_parts.append(wav_part)

        silence_file: Path | None = None
        if pause_ms > 0 and len(norm_parts) > 1:
            silence_file = tmp_path / "silence.wav"
            _make_silence(ffmpeg, silence_file, pause_ms)

        concat_list = tmp_path / "concat.txt"
        with concat_list.open("w", encoding="utf-8") as handle:
            for idx, part in enumerate(norm_parts):
                escaped = str(part.resolve()).replace("'", "'\\''")
                handle.write(f"file '{escaped}'\n")
                if silence_file and idx < len(norm_parts) - 1:
                    s_escaped = str(silence_file.resolve()).replace("'", "'\\''")
                    handle.write(f"file '{s_escaped}'\n")

        cmd = [
            ffmpeg, "-y", "-loglevel", "error",
            "-f", "concat", "-safe", "0", "-i", str(concat_list),
        ]
        if polish:
            cmd += ["-af", POLISH_FILTER]
        cmd += _codec_args(fmt_key) + [str(output_file)]

        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode != 0:
            raise RuntimeError(f"ffmpeg merge failed: {result.stderr.strip()}")
        if concat_list.exists():
            os.remove(concat_list)


def write_wav_samples(samples: Any, sample_rate: int, wav_path: Path) -> None:
    """Write float32 numpy samples to a mono 16-bit PCM WAV file."""
    import numpy as np

    clipped = np.clip(samples, -1.0, 1.0)
    pcm16 = (clipped * 32767.0).astype(np.int16)
    with wave.open(str(wav_path), "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(int(sample_rate))
        wav_file.writeframes(pcm16.tobytes())


def samples_to_output(
    samples: Any, sample_rate: int, output_path: Path, fmt_key: str, polish: bool
) -> None:
    """Save float32 samples directly to WAV or encode via ffmpeg."""
    if fmt_key == "wav" and not polish:
        write_wav_samples(samples, sample_rate, output_path)
        return
    wav_path = output_path.with_suffix(".raw.wav")
    try:
        write_wav_samples(samples, sample_rate, wav_path)
        encode_audio(wav_path, output_path, fmt_key, polish=polish)
    finally:
        if wav_path.exists():
            wav_path.unlink()
