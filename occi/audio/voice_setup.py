"""First-run 30-second voice setup analysis: level, clipping, noise floor, and echo check."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Literal

import numpy as np
import numpy.typing as npt

from occi.audio.devices import AudioDeviceInfo
from occi.audio.echo_check import EchoDetector

VOICE_SETUP_PROMPT_SENTENCE = (
    "Read aloud for a few seconds: "
    '"Hello, I am testing my microphone for clear voice capture, '
    'no background echo, and annual fee details."'
)


@dataclass(frozen=True)
class VoiceSetupMetrics:
    """Measured signal diagnostics and recommendations from a voice calibration clip."""

    peak: float
    rms: float
    clipping_fraction: float
    noise_floor_dbfs: float
    too_quiet: bool
    clipping: bool
    echo_detected: bool
    echo_similarity: float
    recommended_input_device: str | None
    recommendations: list[str] = field(default_factory=list)
    summary_status: Literal["ok", "warning"] = "ok"


def estimate_noise_floor_dbfs(
    pcm16: npt.NDArray[np.int16],
    frame_samples: int = 512,
) -> float:
    """Estimate background noise floor in dBFS from the 10th-percentile frame RMS."""
    if pcm16.size == 0:
        return -90.0
    f = pcm16.astype(np.float64) / 32768.0
    step = max(64, int(frame_samples))
    levels: list[float] = []
    for start in range(0, f.size, step):
        seg = f[start : start + step]
        if seg.size < 32:
            continue
        rms = float(np.sqrt(np.mean(seg * seg)))
        db = 20.0 * math.log10(max(rms, 1e-5))
        levels.append(db)
    if not levels:
        return -90.0
    return round(float(np.clip(np.percentile(levels, 10), -90.0, 0.0)), 2)


def detect_acoustic_echo(
    mic_pcm16: npt.NDArray[np.int16],
    loopback_pcm16: npt.NDArray[np.int16] | None,
    *,
    sample_rate: int = 16000,
    chunk_samples: int = 512,
) -> tuple[bool, float]:
    """Reuse ``EchoDetector`` to detect speaker-to-mic bleed during setup."""
    if loopback_pcm16 is None or mic_pcm16.size == 0 or loopback_pcm16.size == 0:
        return False, 0.0

    total_bins = max(1, min(mic_pcm16.size, loopback_pcm16.size) // chunk_samples)
    sustain_s = min(3.0, max(1.0, (total_bins * chunk_samples / sample_rate) * 0.4))
    detector = EchoDetector(
        min_active_bins=min(15, max(8, total_bins // 4)),
        sustain_seconds=sustain_s,
    )
    dt = float(chunk_samples) / float(max(1, sample_rate))
    max_sim = 0.0
    echo_active = False

    n_chunks = min(mic_pcm16.size, loopback_pcm16.size) // chunk_samples
    for idx in range(n_chunks):
        start = idx * chunk_samples
        end = start + chunk_samples
        ts = (idx + 1) * dt
        mic_f = mic_pcm16[start:end].astype(np.float64) / 32768.0
        loop_f = loopback_pcm16[start:end].astype(np.float64) / 32768.0
        mic_rms = float(np.sqrt(np.mean(mic_f * mic_f)))
        loop_rms = float(np.sqrt(np.mean(loop_f * loop_f)))

        detector.update("you", ts, mic_rms)
        ev = detector.update("other", ts, loop_rms)
        if ev is not None:
            max_sim = max(max_sim, float(ev.similarity))
            echo_active = bool(ev.active)

    return echo_active, round(max_sim, 4)


def _score_input_device(dev: AudioDeviceInfo) -> tuple[int, str]:
    """Score candidate input devices (higher score = better call quality)."""
    name_low = dev.name.lower()
    score = 0
    if "wasapi" in dev.host_api_name.lower():
        score += 30
    elif "wdm-ks" in dev.host_api_name.lower():
        score += 10
    if dev.is_default:
        score += 20
    if any(k in name_low for k in ("headset", "usb", "earphone", "wired", "jabra")):
        score += 25
    if any(k in name_low for k in ("stereo mix", "wave out", "loopback")):
        score -= 100
    if "hands-free" in name_low or "ag audio" in name_low:
        score -= 10
    return (score, dev.name.lower())


def rank_input_devices(devices: list[AudioDeviceInfo]) -> list[AudioDeviceInfo]:
    """Order microphones from most suitable to least suitable without modifying OS rates."""
    candidates = [d for d in devices if not d.is_loopback and d.max_input_channels > 0]
    return sorted(candidates, key=_score_input_device, reverse=True)


def pick_best_input_device(devices: list[AudioDeviceInfo]) -> str | None:
    """Return the name of the top-ranked microphone device, or ``None`` if empty."""
    ranked = rank_input_devices(devices)
    return ranked[0].name if ranked else None


def _build_recommendations(
    *,
    too_quiet: bool,
    clipping: bool,
    noise_floor_dbfs: float,
    echo_detected: bool,
) -> list[str]:
    notes: list[str] = []
    if too_quiet:
        notes.append(
            "Microphone level is too quiet (peak < 0.05). Move closer to the mic "
            "or increase Windows input volume."
        )
    if clipping:
        notes.append(
            "Distortion/clipping detected (>2% samples >= 0.98). Lower mic gain and "
            "disable Windows 'Audio Enhancements' in sound settings."
        )
    if noise_floor_dbfs > -38.0:
        notes.append(
            "High background noise floor detected. Reduce room noise or test "
            "Denoise in Settings."
        )
    if echo_detected:
        notes.append(
            "Speaker echo picked up by mic. Use a wired headset for clean speaker separation."
        )
    if not notes:
        notes.append(
            "Voice check looks healthy: clear speech level and no acoustic echo detected."
        )
    return notes


def analyze_voice_setup(
    mic_pcm16: npt.NDArray[np.int16],
    *,
    loopback_pcm16: npt.NDArray[np.int16] | None = None,
    devices: list[AudioDeviceInfo] | None = None,
    sample_rate: int = 16000,
    chunk_samples: int = 512,
) -> VoiceSetupMetrics:
    """Evaluate a calibration recording for loudness, clipping, noise floor, and echo."""
    if mic_pcm16.size == 0:
        peak = 0.0
        rms = 0.0
        clip_frac = 0.0
    else:
        f = np.abs(mic_pcm16.astype(np.float64) / 32768.0)
        peak = float(np.max(f))
        rms = float(np.sqrt(np.mean(f * f)))
        clip_frac = float(np.mean(f >= 0.98))

    too_quiet = peak < 0.05
    clipping = clip_frac > 0.02
    noise_floor = estimate_noise_floor_dbfs(mic_pcm16, frame_samples=chunk_samples)
    echo_detected, echo_sim = detect_acoustic_echo(
        mic_pcm16,
        loopback_pcm16,
        sample_rate=sample_rate,
        chunk_samples=chunk_samples,
    )
    best_dev = pick_best_input_device(devices) if devices else None
    recs = _build_recommendations(
        too_quiet=too_quiet,
        clipping=clipping,
        noise_floor_dbfs=noise_floor,
        echo_detected=echo_detected,
    )
    has_warning = too_quiet or clipping or echo_detected or (noise_floor > -38.0)
    return VoiceSetupMetrics(
        peak=round(peak, 4),
        rms=round(rms, 4),
        clipping_fraction=round(clip_frac, 4),
        noise_floor_dbfs=noise_floor,
        too_quiet=too_quiet,
        clipping=clipping,
        echo_detected=echo_detected,
        echo_similarity=echo_sim,
        recommended_input_device=best_dev,
        recommendations=recs,
        summary_status="warning" if has_warning else "ok",
    )
