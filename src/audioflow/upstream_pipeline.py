"""Thin compatibility adapter invoking the adopted upstream whisperX + sherpa-onnx pipeline."""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf

from audioflow.audio_diagnostics import analyze_audio_track, diagnose_session_interlocutors
from audioflow.config import AppConfig, get_project_root
from audioflow.transcriber import (
    TranscriptionResult,
    TranscriptSegment,
    load_audio_16k_mono,
    write_transcript_outputs,
)


def _resolve_repo_path(raw: str, env_override: str | None = None) -> Path:
    val = os.environ.get(env_override, "").strip() if env_override else ""
    target = Path(os.path.expandvars(val or raw)).expanduser()
    if not target.is_absolute():
        target = (get_project_root() / target).resolve()
    return target


def format_speaker_label(raw_speaker: str, track_role: str, speaker_map: dict[str, int], multi_speaker: bool) -> str:
    """Map anonymous upstream speaker IDs to clear AudioFlow track + speaker labels."""
    if raw_speaker not in speaker_map:
        speaker_map[raw_speaker] = len(speaker_map) + 1
    spk_idx = speaker_map[raw_speaker]

    role = track_role.strip().upper()
    if role == "ME":
        return f"ME / Speaker {spk_idx}" if multi_speaker else "ME"
    if role == "SYSTEM AUDIO":
        return f"SYSTEM / Speaker {spk_idx}"
    return f"Speaker {spk_idx}"


class UpstreamWhisperXSherpaBackend:
    """Adopted upstream whisperX v3.8.6 + sherpa-onnx v2.0.4 offline pipeline."""

    provider_id = "whisperx_sherpa"
    is_cloud = False

    def __init__(
        self,
        config: AppConfig,
        runner_fn: Callable[[list[str], dict[str, str]], None] | None = None,
    ) -> None:
        self._config = config
        self._runner_fn = runner_fn

    def resolve_paths(self) -> dict[str, Path]:
        """Resolve all upstream Python runtimes, scripts, and model files."""
        t_cfg = self._config.transcription
        root = get_project_root()
        return {
            "whisperx_python": _resolve_repo_path(t_cfg.whisperx_python, "AUDIOFLOW_WHISPERX_PYTHON"),
            "sherpa_python": _resolve_repo_path(t_cfg.sherpa_python, "AUDIOFLOW_SHERPA_PYTHON"),
            "model_dir": _resolve_repo_path(t_cfg.whisperx_model_dir),
            "segmentation_model": _resolve_repo_path(t_cfg.diarization_segmentation_model),
            "embedding_model": _resolve_repo_path(t_cfg.diarization_embedding_model),
            "pipeline_script": root / "scripts" / "upstream_whisperx_pipeline.py",
            "sherpa_script": root / "scripts" / "upstream_sherpa_diarize.py",
        }

    def is_available(self) -> bool:
        """Return True if upstream runtimes, scripts, and local models are all present."""
        paths = self.resolve_paths()
        required = [
            paths["whisperx_python"],
            paths["model_dir"] / "model.bin",
            paths["pipeline_script"],
        ]
        if self._config.transcription.diarization_enabled:
            required.extend(
                [
                    paths["sherpa_python"],
                    paths["segmentation_model"],
                    paths["embedding_model"],
                    paths["sherpa_script"],
                ]
            )
        return all(p.is_file() for p in required)

    def transcribe_track(
        self,
        audio_path: Path,
        track_role: str,
        language: str | None = None,
    ) -> tuple[list[TranscriptSegment], dict[str, Any]]:
        """Transcribe and diarize a single WAV/FLAC track via upstream whisperX + sherpa-onnx."""
        if not audio_path.is_file():
            return ([], {"language": None, "probability": 0.0, "duration": 0.0, "skipped_missing": True})

        audio_16k, duration = load_audio_16k_mono(audio_path)
        t_cfg = self._config.transcription
        peak = float(np.max(np.abs(audio_16k))) if audio_16k.size else 0.0
        if audio_16k.size == 0 or peak < t_cfg.silence_peak_threshold:
            return (
                [],
                {
                    "language": None,
                    "probability": 0.0,
                    "duration": round(duration, 3),
                    "skipped_silence": True,
                    "peak": round(peak, 6),
                    "model_load_seconds": 0.0,
                    "inference_seconds": 0.0,
                },
            )

        paths = self.resolve_paths()
        if not self.is_available():
            raise FileNotFoundError(
                "Adopted upstream whisperX + sherpa-onnx environment or model files are missing."
            )

        effective_lang = language or t_cfg.language
        t0 = time.perf_counter()

        with tempfile.TemporaryDirectory(prefix="af_upstream_") as tmp:
            out_json = Path(tmp) / "upstream_result.json"
            cmd = [
                str(paths["whisperx_python"]),
                str(paths["pipeline_script"]),
                "--audio",
                str(audio_path),
                "--model-dir",
                str(paths["model_dir"]),
                "--sherpa-python",
                str(paths["sherpa_python"]),
                "--sherpa-script",
                str(paths["sherpa_script"]),
                "--segmentation-model",
                str(paths["segmentation_model"]),
                "--embedding-model",
                str(paths["embedding_model"]),
                "--out-json",
                str(out_json),
                "--threads",
                str(t_cfg.cpu_threads),
                "--batch-size",
                str(t_cfg.whisperx_batch_size),
                "--vad-onset",
                str(t_cfg.whisperx_vad_onset),
                "--cluster-threshold",
                str(t_cfg.diarization_cluster_threshold),
            ]
            if effective_lang and effective_lang.lower() != "auto":
                cmd.extend(["--language", effective_lang])
            if not t_cfg.diarization_enabled:
                cmd.append("--no-diarize")

            env = os.environ.copy()
            env["HF_HUB_OFFLINE"] = "1"
            env["TRANSFORMERS_OFFLINE"] = "1"
            wx_scripts = str(paths["whisperx_python"].parent)
            env["PATH"] = f"{wx_scripts};{env.get('PATH', '')}"

            if self._runner_fn is not None:
                self._runner_fn(cmd, env)
            else:
                subprocess.run(cmd, env=env, check=True)

            payload = json.loads(out_json.read_text(encoding="utf-8"))

        elapsed = round(time.perf_counter() - t0, 3)
        detected_lang = str(payload.get("language") or effective_lang or "unknown")
        raw_segs = payload.get("segments") or []
        unique_speakers = {str(s.get("speaker") or "SPEAKER_00") for s in raw_segs}
        multi_speaker = len(unique_speakers) > 1
        speaker_map: dict[str, int] = {}

        segments: list[TranscriptSegment] = []
        for item in raw_segs:
            text = str(item.get("text", "")).strip()
            if not text:
                continue
            label = format_speaker_label(
                str(item.get("speaker") or "SPEAKER_00"),
                track_role,
                speaker_map,
                multi_speaker=multi_speaker,
            )
            segments.append(
                TranscriptSegment(
                    start=round(float(item.get("start", 0.0)), 3),
                    end=round(float(item.get("end", 0.0)), 3),
                    source=label,
                    text=text,
                    language=detected_lang,
                )
            )

        info: dict[str, Any] = {
            "language": detected_lang,
            "probability": 1.0,
            "duration": round(duration, 3),
            "skipped_silence": False,
            "speakers_detected": len(speaker_map),
            "diarization_segments": payload.get("diarization", []),
            "provider": self.provider_id,
            "model_load_seconds": 0.0,
            "inference_seconds": elapsed,
        }
        return (segments, info)

    def transcribe_array(
        self,
        audio_16k: np.ndarray,
        source_label: str,
        language: str | None = None,
        time_offset: float = 0.0,
        track_duration: float | None = None,
    ) -> tuple[list[TranscriptSegment], dict[str, Any]]:
        """Transcribe an in-memory 16 kHz mono float32 array via the upstream pipeline."""
        duration = float(track_duration) if track_duration is not None else (float(audio_16k.size) / 16000.0)
        if audio_16k.size == 0:
            return ([], {"language": None, "probability": 0.0, "duration": 0.0, "skipped_empty": True})
        with tempfile.TemporaryDirectory(prefix="af_upstream_arr_") as tmp:
            wav_path = Path(tmp) / "chunk.wav"
            pcm16 = (np.clip(audio_16k, -1.0, 1.0) * 32767.0).astype(np.int16)
            sf.write(str(wav_path), pcm16, 16000, subtype="PCM_16")
            segs, info = self.transcribe_track(wav_path, source_label, language=language)
        if time_offset != 0.0 and segs:
            segs = [
                TranscriptSegment(
                    start=round(time_offset + s.start, 3),
                    end=round(time_offset + s.end, 3),
                    source=s.source,
                    text=s.text,
                    language=s.language,
                )
                for s in segs
            ]
        info["duration"] = round(duration, 3)
        return (segs, info)

    def transcribe_session(
        self,
        session_dir: Path,
        mic_wav: Path,
        system_wav: Path,
        metadata: dict[str, Any],
        progress_callback: Callable[[str], None] | None = None,
        language: str | None = None,
    ) -> TranscriptionResult:
        """Transcribe and diarize a dual-track or single-track session via upstream pipeline."""
        session_dir.mkdir(parents=True, exist_ok=True)
        t0 = time.perf_counter()

        mic_audio, mic_dur = load_audio_16k_mono(mic_wav) if mic_wav.is_file() else (np.zeros(0, dtype=np.float32), 0.0)
        sys_audio, sys_dur = load_audio_16k_mono(system_wav) if system_wav.is_file() else (np.zeros(0, dtype=np.float32), 0.0)

        if progress_callback:
            progress_callback("Transcribing & diarizing microphone track (whisperX + sherpa-onnx)...")
        mic_role = "AUDIO" if not system_wav.is_file() else "ME"
        mic_segments, mic_info = (
            self.transcribe_track(mic_wav, mic_role, language=language)
            if mic_wav.is_file()
            else ([], {"language": None, "probability": 0.0, "duration": 0.0, "skipped_missing": True})
        )

        if progress_callback and system_wav.is_file():
            progress_callback("Transcribing & diarizing system audio track (whisperX + sherpa-onnx)...")
        sys_segments, sys_info = (
            self.transcribe_track(system_wav, "SYSTEM AUDIO", language=language)
            if system_wav.is_file()
            else ([], {"language": None, "probability": 0.0, "duration": 0.0, "skipped_missing": True})
        )

        merged = sorted([*mic_segments, *sys_segments], key=lambda s: (s.start, s.end, s.source))
        t_cfg = self._config.transcription
        mic_diag = analyze_audio_track(
            mic_audio,
            track_label="ME",
            silence_peak_threshold=t_cfg.silence_peak_threshold,
            gain_applied_db=0.0,
        )
        sys_diag = analyze_audio_track(
            sys_audio,
            track_label="SYSTEM AUDIO",
            silence_peak_threshold=t_cfg.silence_peak_threshold,
            gain_applied_db=0.0,
        )
        audio_warnings = (
            diagnose_session_interlocutors(
                mic_diag,
                sys_diag,
                selected_loopback_name=metadata.get("loopback_device_name"),
            )
            if system_wav.is_file()
            else list(mic_diag.warnings)
        )
        audio_diagnostics = {"ME": mic_diag.to_dict(), "SYSTEM AUDIO": sys_diag.to_dict()}

        elapsed = round(time.perf_counter() - t0, 3)
        inf_sec = round(
            float(mic_info.get("inference_seconds", 0.0) or 0.0)
            + float(sys_info.get("inference_seconds", 0.0) or 0.0),
            3,
        )
        audio_duration = max(float(metadata.get("duration_seconds", 0.0) or 0.0), mic_dur, sys_dur)
        rtf = round(elapsed / max(audio_duration, 0.001), 4)
        inf_rtf = round(inf_sec / max(audio_duration, 0.001), 4)

        model_info = {
            "provider": self.provider_id,
            "requested_mode": self._config.transcription.provider,
            "asr_model": t_cfg.whisperx_model_dir,
            "diarization_enabled": t_cfg.diarization_enabled,
            "diarization_segmentation": t_cfg.diarization_segmentation_model,
            "diarization_embedding": t_cfg.diarization_embedding_model,
            "vad_onset": t_cfg.whisperx_vad_onset,
            "cpu_threads": t_cfg.cpu_threads,
            "offline": True,
        }
        detected_languages = {"ME": mic_info, "SYSTEM AUDIO": sys_info}
        txt_path = session_dir / "transcript.txt"
        json_path = session_dir / "transcript.json"

        write_transcript_outputs(
            txt_path=txt_path,
            json_path=json_path,
            metadata=metadata,
            segments=merged,
            detected_languages=detected_languages,
            model_info=model_info,
            elapsed=elapsed,
            audio_duration=audio_duration,
            rtf=rtf,
            model_load_seconds=0.0,
            inference_seconds=inf_sec,
            inference_rtf=inf_rtf,
            provider=self.provider_id,
            is_cloud=False,
            progressive=False,
            finalization_latency_seconds=elapsed,
            audio_warnings=audio_warnings,
            audio_diagnostics=audio_diagnostics,
        )
        return TranscriptionResult(
            segments=merged,
            detected_languages=detected_languages,
            elapsed_seconds=elapsed,
            audio_duration_seconds=round(audio_duration, 3),
            real_time_factor=rtf,
            transcript_txt_path=txt_path,
            transcript_json_path=json_path,
            model_info=model_info,
            model_load_seconds=0.0,
            inference_seconds=inf_sec,
            inference_rtf=inf_rtf,
            provider=self.provider_id,
            is_cloud=False,
            progressive=False,
            finalization_latency_seconds=elapsed,
            audio_warnings=audio_warnings,
            audio_diagnostics=audio_diagnostics,
        )

    def transcribe_file(
        self,
        audio_path: Path,
        output_dir: Path,
        system_audio_path: Path | None = None,
        language: str | None = None,
    ) -> TranscriptionResult:
        """Transcribe and diarize a standalone audio file (and optional companion system track)."""
        _, dur = load_audio_16k_mono(audio_path)
        sys_dur = load_audio_16k_mono(system_audio_path)[1] if (system_audio_path and system_audio_path.is_file()) else 0.0
        metadata = {
            "session_id": output_dir.name,
            "started_at": "",
            "duration_seconds": round(max(dur, sys_dur), 3),
            "trigger_mode": "cli_transcribe",
            "meeting_app": None,
            "mic_device_name": str(audio_path),
            "loopback_device_name": str(system_audio_path) if system_audio_path else None,
        }
        sys_path = system_audio_path if system_audio_path is not None else (output_dir / "__no_system_audio__.wav")
        return self.transcribe_session(
            session_dir=output_dir,
            mic_wav=audio_path,
            system_wav=sys_path,
            metadata=metadata,
            language=language,
        )
