"""Configurable audio front end: 80 Hz high-pass, mic-only slow AGC + limiter, and optional RNNoise.

Each stage sits behind explicit ``AsrFrontendConfig`` flags so Phase 1–7 evals can
A/B test every step cleanly before changing runtime defaults.
"""

from __future__ import annotations

import importlib
import logging
import math
from typing import Any

import numpy as np
import numpy.typing as npt

from occi.events import Speaker

_LOGGER = logging.getLogger("occi.audio.frontend")


class DcHighPassFilter:
    """Cheap single-pole 80 Hz IIR high-pass filter removing DC offset and rumble."""

    def __init__(self, sample_rate: int = 16000, cutoff_hz: float = 80.0) -> None:
        dt = 1.0 / float(max(1, sample_rate))
        rc = 1.0 / (2.0 * math.pi * max(1.0, cutoff_hz))
        self._alpha = rc / (rc + dt)
        self._prev_x = 0.0
        self._prev_y = 0.0

    def reset(self) -> None:
        """Reset filter state between streams or restarts."""
        self._prev_x = 0.0
        self._prev_y = 0.0

    def process(self, pcm16: npt.NDArray[np.int16]) -> npt.NDArray[np.int16]:
        """Filter mono int16 PCM array in float64 and clamp to int16."""
        if pcm16.size == 0:
            return pcm16
        alpha = self._alpha
        x = pcm16.astype(np.float64)
        y = np.empty_like(x)
        prev_x = self._prev_x
        prev_y = self._prev_y
        for idx in range(x.size):
            cur_x = float(x[idx])
            cur_y = alpha * (prev_y + cur_x - prev_x)
            y[idx] = cur_y
            prev_x = cur_x
            prev_y = cur_y
        self._prev_x = prev_x
        self._prev_y = prev_y
        return np.clip(np.round(y), -32768.0, 32767.0).astype(np.int16)


class SlowAgcLimiter:
    """Mic-only slow AGC (-20 dBFS target, +18 dB max gain) with hard-soft peak limiter."""

    def __init__(
        self,
        sample_rate: int = 16000,
        target_dbfs: float = -20.0,
        attack_ms: float = 50.0,
        release_ms: float = 500.0,
        max_gain_db: float = 18.0,
        noise_floor_dbfs: float = -55.0,
        limiter_ceiling: float = 0.98,
    ) -> None:
        self._sample_rate = max(1, int(sample_rate))
        self._target_rms = 10.0 ** (target_dbfs / 20.0)
        self._attack_ms = max(1.0, float(attack_ms))
        self._release_ms = max(1.0, float(release_ms))
        self._max_gain = 10.0 ** (max_gain_db / 20.0)
        self._min_gain = 0.25
        self._noise_floor_rms = 10.0 ** (noise_floor_dbfs / 20.0)
        self._ceiling = min(0.99, max(0.5, float(limiter_ceiling)))
        self._gain = 1.0

    @property
    def current_gain(self) -> float:
        """Return current linear AGC gain multiplier."""
        return self._gain

    def reset(self) -> None:
        """Reset gain envelope to unity."""
        self._gain = 1.0

    def process(self, pcm16: npt.NDArray[np.int16]) -> npt.NDArray[np.int16]:
        """Apply envelope-smoothed gain and peak limiting to one mono PCM16 block."""
        if pcm16.size == 0:
            return pcm16
        f = pcm16.astype(np.float64) / 32768.0
        chunk_ms = (pcm16.size * 1000.0) / float(self._sample_rate)
        rms = float(np.sqrt(np.mean(f * f)))

        if rms <= self._noise_floor_rms:
            desired_gain = self._gain
        else:
            desired_gain = min(
                self._max_gain,
                max(self._min_gain, self._target_rms / max(rms, 1e-6)),
            )

        tau_ms = self._attack_ms if desired_gain < self._gain else self._release_ms
        coeff = 1.0 - math.exp(-chunk_ms / tau_ms)
        self._gain += coeff * (desired_gain - self._gain)

        amplified = f * self._gain
        peak = float(np.max(np.abs(amplified)))
        if peak > self._ceiling:
            amplified = amplified * (self._ceiling / peak)

        scaled = np.round(amplified * 32768.0)
        return np.clip(scaled, -32768.0, 32767.0).astype(np.int16)


class OptionalRnnoiseDenoiser:
    """Lazy wrapper around Apache-2.0 ``pyrnnoise`` operating on 48 kHz 480-sample frames."""

    FRAME_SAMPLES_48K = 480

    def __init__(self) -> None:
        self._denoiser: Any = None
        self._unavailable = False
        self._pending = np.empty(0, dtype=np.int16)

    def _ensure_loaded(self) -> bool:
        if self._unavailable:
            return False
        if self._denoiser is not None:
            return True
        try:
            pyrnnoise = importlib.import_module("pyrnnoise")

            self._denoiser = pyrnnoise.RNNoise(sample_rate=48000)
            return True
        except Exception as exc:
            _LOGGER.info("pyrnnoise unavailable (%s); skipping RNNoise stage.", exc)
            self._unavailable = True
            return False

    def reset(self) -> None:
        """Clear partial 48 kHz frame remainder."""
        self._pending = np.empty(0, dtype=np.int16)

    def process_48k_mono(self, pcm16: npt.NDArray[np.int16]) -> npt.NDArray[np.int16]:
        """Denoise mono 48 kHz PCM16 frames cleanly when ``pyrnnoise`` is installed."""
        if pcm16.size == 0 or not self._ensure_loaded():
            return pcm16
        buf = (
            pcm16 if self._pending.size == 0 else np.concatenate((self._pending, pcm16))
        )
        out_chunks: list[npt.NDArray[np.int16]] = []
        offset = 0
        step = self.FRAME_SAMPLES_48K
        while offset + step <= buf.size:
            frame = buf[offset : offset + step]
            offset += step
            denoised = self._denoise_frame(frame)
            out_chunks.append(denoised)
        self._pending = buf[offset:]
        if not out_chunks:
            return np.empty(0, dtype=np.int16)
        return np.concatenate(out_chunks)

    def _denoise_frame(self, frame: npt.NDArray[np.int16]) -> npt.NDArray[np.int16]:
        if hasattr(self._denoiser, "denoise_chunk"):
            for _prob, out in self._denoiser.denoise_chunk(
                frame.reshape(1, -1), partial=False
            ):
                return np.asarray(out, dtype=np.int16).ravel()[: frame.size]
        if hasattr(self._denoiser, "process_frame"):
            res = self._denoiser.process_frame(frame)
            if isinstance(res, tuple):
                return np.asarray(res[1], dtype=np.int16).ravel()[: frame.size]
            return np.asarray(res, dtype=np.int16).ravel()[: frame.size]
        return frame


class AudioFrontend:
    """Combines front-end stages with loopback AGC exclusion."""

    def __init__(
        self,
        *,
        speaker: Speaker,
        sample_rate: int = 16000,
        highpass_enabled: bool = False,
        agc_enabled: bool = False,
        denoise_enabled: bool = False,
    ) -> None:
        self.speaker = speaker
        self.sample_rate = sample_rate
        self.highpass_enabled = highpass_enabled
        # Never apply AGC to loopback ('other') audio!
        self.agc_enabled = agc_enabled and speaker == "you"
        self.denoise_enabled = denoise_enabled

        self._hpf = DcHighPassFilter(sample_rate=sample_rate, cutoff_hz=80.0)
        self._agc = SlowAgcLimiter(sample_rate=sample_rate)
        self._rnnoise = OptionalRnnoiseDenoiser()

    def reset(self) -> None:
        """Reset stateful front-end filters."""
        self._hpf.reset()
        self._agc.reset()
        self._rnnoise.reset()

    def process_pre_resample(
        self,
        pcm16_mono: npt.NDArray[np.int16],
        in_rate: int,
    ) -> npt.NDArray[np.int16]:
        """Run optional RNNoise on native 48 kHz mono audio before resampling."""
        if not self.denoise_enabled or pcm16_mono.size == 0 or in_rate != 48000:
            return pcm16_mono
        return self._rnnoise.process_48k_mono(pcm16_mono)

    def process_16k(self, pcm16: npt.NDArray[np.int16]) -> npt.NDArray[np.int16]:
        """Apply configured 80 Hz HPF and (mic-only) slow AGC + peak limiter at 16 kHz."""
        if pcm16.size == 0:
            return pcm16
        out = pcm16
        if self.highpass_enabled:
            out = self._hpf.process(out)
        if self.agc_enabled:
            out = self._agc.process(out)
        return out
