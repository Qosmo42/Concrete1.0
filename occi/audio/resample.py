"""Audio resampling, mono downmixing, and level meter calculations.

Converts raw multi-channel device audio (e.g., 44.1 kHz or 48 kHz stereo) into
16 kHz mono 16-bit signed PCM required by Silero VAD and Vosk.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import numpy.typing as npt

try:
    import soxr as _soxr

    soxr: Any = _soxr
except ImportError:  # pragma: no cover - fallback when soxr is not installed
    soxr = None


def downmix_to_mono(
    samples: npt.NDArray[np.generic], channels: int = 1
) -> npt.NDArray[np.float32]:
    """Convert interleaved or 2D audio samples into mono ``float32`` in ``[-1.0, 1.0]``."""
    arr = np.asarray(samples)
    if arr.size == 0:
        return np.empty(0, dtype=np.float32)

    if arr.ndim == 1 and channels > 1:
        usable = (arr.size // channels) * channels
        arr = arr[:usable].reshape(-1, channels)

    if arr.dtype == np.int16:
        float_arr = arr.astype(np.float32) / 32768.0
    else:
        float_arr = arr.astype(np.float32)

    if float_arr.ndim == 2:
        return float_arr.mean(axis=1, dtype=np.float32)
    return float_arr


def float_to_pcm16(samples: npt.NDArray[np.float32]) -> npt.NDArray[np.int16]:
    """Clip normalized ``float32`` audio to ``[-1.0, 1.0]`` and quantize to ``int16``."""
    if samples.size == 0:
        return np.empty(0, dtype=np.int16)
    clipped = np.clip(samples, -1.0, 1.0)
    return np.round(clipped * 32767.0).astype(np.int16)


def compute_rms_and_peak(pcm16: npt.NDArray[np.int16]) -> tuple[float, float]:
    """Compute normalized ``(rms, peak)`` levels in ``[0.0, 1.0]`` for a PCM16 chunk."""
    if pcm16.size == 0:
        return 0.0, 0.0
    scaled = pcm16.astype(np.float32) / 32768.0
    rms = float(np.sqrt(np.mean(scaled * scaled)))
    peak = float(np.max(np.abs(scaled)))
    return min(1.0, rms), min(1.0, peak)


def _linear_resample(
    mono: npt.NDArray[np.float32],
    in_rate: int,
    out_rate: int,
) -> npt.NDArray[np.float32]:
    """Simple fallback resampler when neither ``soxr`` nor ``scipy`` is available."""
    if mono.size == 0 or in_rate == out_rate:
        return mono
    out_len = max(1, int(round(mono.size * (out_rate / in_rate))))
    x_old = np.linspace(0.0, 1.0, num=mono.size, endpoint=False)
    x_new = np.linspace(0.0, 1.0, num=out_len, endpoint=False)
    return np.interp(x_new, x_old, mono).astype(np.float32)


def resample_pcm16(
    samples: npt.NDArray[np.int16],
    in_rate: int,
    out_rate: int = 16000,
    in_channels: int = 1,
) -> npt.NDArray[np.int16]:
    """One-shot conversion from multi-channel ``int16`` PCM to mono ``out_rate`` ``int16``."""
    mono = downmix_to_mono(samples, channels=in_channels)
    if mono.size == 0 or in_rate == out_rate:
        return float_to_pcm16(mono)

    if soxr is not None:
        resampled = soxr.resample(mono, in_rate, out_rate, quality="HQ")
        return float_to_pcm16(np.asarray(resampled, dtype=np.float32))
    return float_to_pcm16(_linear_resample(mono, in_rate, out_rate))


class AudioResampler:
    """Stateful streaming resampler that avoids chunk-boundary clicks."""

    def __init__(
        self,
        in_rate: int,
        out_rate: int = 16000,
        in_channels: int = 1,
    ) -> None:
        self.in_rate = int(in_rate)
        self.out_rate = int(out_rate)
        self.in_channels = max(1, int(in_channels))
        self._stream = (
            soxr.ResampleStream(
                self.in_rate,
                self.out_rate,
                1,
                dtype="float32",
                quality="HQ",
            )
            if soxr is not None and self.in_rate != self.out_rate
            else None
        )

    def process_bytes(self, raw_bytes: bytes) -> npt.NDArray[np.int16]:
        """Convert raw interleaved ``int16`` bytes to 16 kHz mono ``int16`` samples."""
        if not raw_bytes:
            return np.empty(0, dtype=np.int16)
        pcm = np.frombuffer(raw_bytes, dtype=np.int16)
        return self.process_array(pcm)

    def process_array(self, samples: npt.NDArray[np.int16]) -> npt.NDArray[np.int16]:
        """Convert an interleaved ``int16`` numpy array to ``out_rate`` mono ``int16``."""
        mono = downmix_to_mono(samples, channels=self.in_channels)
        return self._resample_mono_float(mono)

    def process_mono_pcm16(
        self, mono_pcm16: npt.NDArray[np.int16]
    ) -> npt.NDArray[np.int16]:
        """Resample an already-mono ``int16`` numpy array to ``out_rate`` ``int16``."""
        if mono_pcm16.size == 0:
            return np.empty(0, dtype=np.int16)
        mono = mono_pcm16.astype(np.float32) / 32768.0
        return self._resample_mono_float(mono)

    def _resample_mono_float(
        self, mono: npt.NDArray[np.float32]
    ) -> npt.NDArray[np.int16]:
        if mono.size == 0:
            return np.empty(0, dtype=np.int16)
        if self.in_rate == self.out_rate:
            return float_to_pcm16(mono)
        if self._stream is not None:
            out = self._stream.resample_chunk(mono, last=False)
            return float_to_pcm16(np.asarray(out, dtype=np.float32))
        return float_to_pcm16(_linear_resample(mono, self.in_rate, self.out_rate))

    def flush(self) -> npt.NDArray[np.int16]:
        """Flush any trailing samples held inside the stateful resampler."""
        if self._stream is None:
            return np.empty(0, dtype=np.int16)
        out = self._stream.resample_chunk(np.empty(0, dtype=np.float32), last=True)
        return float_to_pcm16(np.asarray(out, dtype=np.float32))
