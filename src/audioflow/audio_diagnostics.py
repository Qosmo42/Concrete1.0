"""Acoustic diagnostics, speech-safe low-volume normalization, and interlocutor warnings."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from audioflow.core_audio import CoreAudioSnapshot

_LOW_VOLUME_ACTIVE_RMS_DBFS = -28.0
_CLIPPING_SAMPLE_THRESHOLD = 0.99


@dataclass(frozen=True, slots=True)
class TrackAudioDiagnostics:
    """Acoustic signal summary for a single mono 16 kHz audio track."""

    track_label: str
    duration_seconds: float
    peak: float
    peak_dbfs: float
    rms: float
    rms_dbfs: float
    active_rms_dbfs: float
    noise_floor_dbfs: float
    estimated_snr_db: float
    clipping_ratio: float
    is_silent: bool
    is_low_volume: bool
    gain_applied_db: float = 0.0
    warnings: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        """Serialize diagnostics to JSON-compatible dict."""
        return {
            "track_label": self.track_label,
            "duration_seconds": self.duration_seconds,
            "peak": self.peak,
            "peak_dbfs": self.peak_dbfs,
            "rms": self.rms,
            "rms_dbfs": self.rms_dbfs,
            "active_rms_dbfs": self.active_rms_dbfs,
            "noise_floor_dbfs": self.noise_floor_dbfs,
            "estimated_snr_db": self.estimated_snr_db,
            "clipping_ratio": self.clipping_ratio,
            "is_silent": self.is_silent,
            "is_low_volume": self.is_low_volume,
            "gain_applied_db": self.gain_applied_db,
            "warnings": list(self.warnings),
        }


def _to_dbfs(amplitude: float) -> float:
    return round(20.0 * math.log10(max(amplitude, 1e-9)), 2)


def _frame_rms_values(audio_16k: np.ndarray, sample_rate: int = 16000) -> np.ndarray:
    win = max(1, int(sample_rate * 0.1))  # 100 ms frames
    n_frames = audio_16k.size // win
    if n_frames <= 0:
        rms = float(np.sqrt(np.mean(audio_16k.astype(np.float32) ** 2))) if audio_16k.size else 0.0
        return np.array([rms], dtype=np.float32)
    trimmed = audio_16k[: n_frames * win].reshape(n_frames, win).astype(np.float32)
    return np.sqrt(np.mean(trimmed**2, axis=1))


def analyze_audio_track(
    audio_16k: np.ndarray,
    sample_rate: int = 16000,
    track_label: str = "ME",
    silence_peak_threshold: float = 0.0005,
    gain_applied_db: float = 0.0,
) -> TrackAudioDiagnostics:
    """Measure peak, RMS, active-speech RMS, noise floor, SNR, clipping, and quality flags."""
    if audio_16k.size == 0 or sample_rate <= 0:
        return TrackAudioDiagnostics(
            track_label=track_label,
            duration_seconds=0.0,
            peak=0.0,
            peak_dbfs=-180.0,
            rms=0.0,
            rms_dbfs=-180.0,
            active_rms_dbfs=-180.0,
            noise_floor_dbfs=-180.0,
            estimated_snr_db=0.0,
            clipping_ratio=0.0,
            is_silent=True,
            is_low_volume=False,
            gain_applied_db=gain_applied_db,
            warnings=[],
        )

    duration = round(float(audio_16k.size) / float(sample_rate), 3)
    abs_audio = np.abs(audio_16k)
    peak = float(np.max(abs_audio))
    rms = float(np.sqrt(np.mean(audio_16k.astype(np.float32) ** 2)))
    frame_rms = np.sort(_frame_rms_values(audio_16k, sample_rate))

    top_k = max(1, int(math.ceil(0.30 * frame_rms.size)))
    bot_k = max(1, int(math.ceil(0.20 * frame_rms.size)))
    active_rms = float(np.mean(frame_rms[-top_k:]))
    noise_rms = float(np.mean(frame_rms[:bot_k]))

    peak_db = _to_dbfs(peak)
    rms_db = _to_dbfs(rms)
    active_db = _to_dbfs(active_rms)
    noise_db = _to_dbfs(noise_rms)
    snr_db = round(max(0.0, active_db - noise_db), 2)
    clipping_ratio = round(float(np.count_nonzero(abs_audio >= _CLIPPING_SAMPLE_THRESHOLD)) / float(audio_16k.size), 6)

    is_silent = peak < silence_peak_threshold
    # Sparse speech with healthy peaks (>= -15 dBFS) is normal intermittent dialogue, not low-volume gain starvation
    is_low_volume = (not is_silent) and active_db < _LOW_VOLUME_ACTIVE_RMS_DBFS and peak_db < -15.0

    warnings: list[str] = []
    if is_low_volume:
        warnings.append(
            f"{track_label} audio is low-volume (active RMS {active_db:.1f} dBFS, peak {peak_db:.1f} dBFS)."
        )
    if clipping_ratio > 0.001:
        warnings.append(
            f"{track_label} audio shows clipping ({clipping_ratio * 100:.2f}% samples >= 0.99)."
        )

    return TrackAudioDiagnostics(
        track_label=track_label,
        duration_seconds=duration,
        peak=round(peak, 6),
        peak_dbfs=peak_db,
        rms=round(rms, 6),
        rms_dbfs=rms_db,
        active_rms_dbfs=active_db,
        noise_floor_dbfs=noise_db,
        estimated_snr_db=snr_db,
        clipping_ratio=clipping_ratio,
        is_silent=is_silent,
        is_low_volume=is_low_volume,
        gain_applied_db=round(gain_applied_db, 2),
        warnings=warnings,
    )


def normalize_low_volume_speech(
    audio_16k: np.ndarray,
    target_rms_dbfs: float = -20.0,
    max_gain_db: float = 18.0,
    peak_limit: float = 0.92,
    silence_peak_threshold: float = 0.0005,
) -> tuple[np.ndarray, float]:
    """Boost quiet speech tracks toward target active RMS while leaving normal/silent tracks untouched."""
    if audio_16k.size == 0:
        return (audio_16k, 0.0)
    peak = float(np.max(np.abs(audio_16k)))
    if peak < silence_peak_threshold:
        return (audio_16k, 0.0)

    frame_rms = np.sort(_frame_rms_values(audio_16k, 16000))
    top_k = max(1, int(math.ceil(0.30 * frame_rms.size)))
    active_rms = float(np.mean(frame_rms[-top_k:]))
    if active_rms <= 1e-7:
        return (audio_16k, 0.0)

    active_db = 20.0 * math.log10(active_rms)
    if active_db >= _LOW_VOLUME_ACTIVE_RMS_DBFS:
        return (audio_16k, 0.0)

    needed_db = min(max_gain_db, max(0.0, target_rms_dbfs - active_db))
    if needed_db < 1.0:
        return (audio_16k, 0.0)

    gain = 10.0 ** (needed_db / 20.0)
    if peak * gain > peak_limit:
        gain = peak_limit / peak
        needed_db = 20.0 * math.log10(max(gain, 1e-9))
    if gain <= 1.05:
        return (audio_16k, 0.0)

    boosted = np.clip(audio_16k.astype(np.float32) * np.float32(gain), -1.0, 1.0)
    return (np.ascontiguousarray(boosted, dtype=np.float32), round(needed_db, 2))


def diagnose_session_interlocutors(
    mic_diag: TrackAudioDiagnostics,
    sys_diag: TrackAudioDiagnostics,
    core_audio_snapshot: CoreAudioSnapshot | None = None,
    selected_loopback_name: str | None = None,
    available_loopbacks: list[str] | None = None,
) -> list[str]:
    """Produce actionable diagnostic warnings for missing system audio or low-volume interlocutors."""
    warnings: list[str] = []
    warnings.extend(mic_diag.warnings)
    warnings.extend(sys_diag.warnings)

    if not mic_diag.is_silent and sys_diag.is_silent and mic_diag.duration_seconds >= 5.0:
        active_renders = (
            sorted(core_audio_snapshot.active_render_processes())
            if core_audio_snapshot and core_audio_snapshot.available
            else []
        )
        if active_renders:
            warnings.append(
                f"SYSTEM AUDIO captured silence ({sys_diag.peak_dbfs:.1f} dBFS) while render audio was active "
                f"({', '.join(active_renders)}). Check Loopback device selection "
                f"(current: '{selected_loopback_name or 'System Default'}')."
            )
        else:
            extra_lb = ""
            if available_loopbacks and len(available_loopbacks) > 1:
                extra_lb = f" Available loopbacks: {', '.join(available_loopbacks[:4])}."
            warnings.append(
                f"SYSTEM AUDIO is silent ({sys_diag.peak_dbfs:.1f} dBFS): remote speakers were either absent, "
                f"sharing the same room microphone, or playing through a different playback device than "
                f"'{selected_loopback_name or 'System Default'}'.{extra_lb}"
            )
    elif mic_diag.is_silent and not sys_diag.is_silent and sys_diag.duration_seconds >= 5.0:
        warnings.append(
            f"Microphone (ME) captured silence ({mic_diag.peak_dbfs:.1f} dBFS). Verify mic mute switch or device selection."
        )

    return warnings
