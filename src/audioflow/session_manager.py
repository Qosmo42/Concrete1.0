"""Session orchestration: explicit authorization, recording, recovery, archival, transcription."""

from __future__ import annotations

import inspect
import json
import os
import threading
import uuid
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime
from enum import StrEnum
from pathlib import Path
from typing import Any

import soundfile as sf

from audioflow.config import AppConfig, apply_retention_policy
from audioflow.meeting_detector import MeetingCandidate, MeetingDetector, MeetingState
from audioflow.progressive import ProgressiveSessionWorker, ProgressiveStatus
from audioflow.providers import ASRProviderMode, ASRProviderRouter
from audioflow.recorder import (
    DualAudioRecorder,
    RecordingResult,
    archive_track_to_flac,
    repair_wav_header,
)
from audioflow.transcriber import OfflineTranscriber, TranscriptionResult, TranscriptSegment
from audioflow.wispr_mcp import (
    WisprAutoSyncService,
    WisprImportResult,
    WisprMeetingSummary,
    WisprSyncReport,
    WisprSyncStatus,
    save_wispr_transcript_locally,
)
from audioflow.wispr_mcp import list_local_sessions as _list_local_sessions


class SessionState(StrEnum):
    """Lifecycle states for the current AudioFlow session."""

    IDLE = "idle"
    RECORDING = "recording"
    TRANSCRIBING = "transcribing"
    COMPLETED = "completed"
    ERROR = "error"


@dataclass(frozen=True, slots=True)
class RecoverableSession:
    """Interrupted recording/transcription session salvaged on startup."""

    session_dir: Path
    session_id: str
    started_at: str
    status: str
    mic_path: Path | None
    system_path: Path | None
    repaired_wavs: tuple[str, ...] = ()


class SessionManager:
    """Coordinates explicit authorization, dual capture, recovery, archival, and offline transcription."""

    def __init__(
        self,
        config: AppConfig,
        recorder: DualAudioRecorder | None = None,
        transcriber: OfflineTranscriber | None = None,
        router: ASRProviderRouter | None = None,
        on_state_change: Callable[[SessionState, str], None] | None = None,
        on_transcription_complete: Callable[[Path, TranscriptionResult], None] | None = None,
        on_meeting_detected: Callable[[MeetingCandidate], None] | None = None,
        on_meeting_state_changed: Callable[[MeetingState, str], None] | None = None,
        on_live_segment: Callable[[TranscriptSegment], None] | None = None,
        on_error: Callable[[str], None] | None = None,
        wispr_sync: WisprAutoSyncService | None = None,
        on_wispr_status_change: Callable[[WisprSyncStatus], None] | None = None,
        on_wispr_imported: Callable[[WisprSyncReport], None] | None = None,
    ) -> None:
        self._config = config
        self._recorder = recorder or DualAudioRecorder(config.audio)
        self._transcriber = transcriber or OfflineTranscriber(config)
        self._router = router or ASRProviderRouter(config, whisper_backend=self._transcriber)
        if router is None and transcriber is not None and transcriber._model_factory is not None:
            self._router.set_provider_mode(ASRProviderMode.WHISPER_LOCAL)

        self._on_state_change = on_state_change
        self._on_transcription_complete = on_transcription_complete
        self._on_live_segment = on_live_segment
        self._on_error = on_error
        self._on_wispr_status_change = on_wispr_status_change
        self._on_wispr_imported = on_wispr_imported

        self._lock = threading.Lock()
        self._state = SessionState.IDLE
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="AudioFlowWhisper")

        self._current_session_dir: Path | None = None
        self._current_metadata: dict[str, Any] = {}
        self._last_completed_dir: Path | None = None
        self._last_transcript_txt: Path | None = None
        self._pending_future: Future[TranscriptionResult] | None = None
        self._active_meeting_key: str | None = None
        self._recoverable_sessions: list[RecoverableSession] = []
        self._progressive_worker: ProgressiveSessionWorker | None = None
        self._progressive_pcm_count = 0

        self._detector = MeetingDetector(
            config=config.meeting_detection,
            on_meeting_detected=on_meeting_detected,
            is_busy_fn=lambda: self.state in {SessionState.RECORDING, SessionState.TRANSCRIBING},
            on_meeting_state_changed=on_meeting_state_changed,
            on_meeting_ended=self._handle_meeting_ended,
        )
        self._wispr_sync = wispr_sync or WisprAutoSyncService(
            config=config,
            on_status_change=self._handle_wispr_status_change,
            on_meetings_imported=self._handle_wispr_imported,
        )

    @property
    def state(self) -> SessionState:
        """Return current session state."""
        with self._lock:
            return self._state

    @property
    def recorder(self) -> DualAudioRecorder:
        """Return the underlying dual audio recorder."""
        return self._recorder

    @property
    def detector(self) -> MeetingDetector:
        """Return the meeting detector instance."""
        return self._detector

    @property
    def current_session_dir(self) -> Path | None:
        """Return current or most recent session directory."""
        return self._current_session_dir or self._last_completed_dir

    @property
    def last_transcript_txt(self) -> Path | None:
        """Return path to most recent completed transcript.txt."""
        return self._last_transcript_txt

    def register_imported_session(self, session_dir: Path, transcript_txt_path: Path) -> None:
        """Record an imported external transcript session as the active local session."""
        with self._lock:
            self._last_completed_dir = session_dir
            self._last_transcript_txt = transcript_txt_path

    def list_local_sessions(self) -> list[dict[str, Any]]:
        """List locally saved AudioFlow and Wispr-imported sessions offline."""
        return _list_local_sessions(self._config.resolved_storage_dir())

    @property
    def wispr_sync(self) -> WisprAutoSyncService:
        """Return the Wispr Flow MCP auto-sync service."""
        return self._wispr_sync

    def get_wispr_status(self) -> WisprSyncStatus:
        """Return current Wispr Flow bridge connection and synchronization status."""
        return self._wispr_sync.get_status()

    def set_wispr_auto_sync(self, enabled: bool) -> None:
        """Toggle automatic Wispr Flow synchronization while AudioFlow is running."""
        self._wispr_sync.set_auto_sync_enabled(enabled)

    def trigger_wispr_sync(self, interactive: bool = False) -> threading.Thread:
        """Trigger a non-blocking manual Wispr Flow sync cycle."""
        return self._wispr_sync.sync_now(interactive=interactive)

    def list_wispr_cloud_meetings(self, limit: int | None = None, interactive: bool = False) -> list[WisprMeetingSummary]:
        """List accessible Wispr Flow cloud meetings via the existing MCP client."""
        max_n = int(limit if limit is not None else self._config.wispr_mcp.max_meetings_per_sync)
        return self._wispr_sync.client.list_meetings_sync(
            query="",
            limit=max_n,
            interactive=interactive,
        )

    def import_wispr_meeting(self, meeting_id: str, interactive: bool = False) -> WisprImportResult:
        """Fetch a single Wispr Flow meeting transcript and save it locally offline."""
        transcript = self._wispr_sync.client.get_meeting_transcript_sync(
            meeting_id=meeting_id,
            interactive=interactive,
        )
        res = save_wispr_transcript_locally(self._config.resolved_storage_dir(), transcript)
        if not res.duplicate or self._last_completed_dir is None:
            self.register_imported_session(res.session_dir, res.transcript_txt_path)
        return res

    def _handle_wispr_status_change(self, status: WisprSyncStatus) -> None:
        if self._on_wispr_status_change is not None:
            try:
                self._on_wispr_status_change(status)
            except Exception:
                pass

    def _handle_wispr_imported(self, report: WisprSyncReport) -> None:
        changed = list(report.imported) + list(report.updated)
        if changed and self.state == SessionState.IDLE:
            latest = changed[-1]
            self.register_imported_session(latest.session_dir, latest.transcript_txt_path)
        if self._on_wispr_imported is not None:
            try:
                self._on_wispr_imported(report)
            except Exception:
                pass

    @property
    def recoverable_sessions(self) -> list[RecoverableSession]:
        """Return interrupted sessions discovered on startup that await recovery."""
        return list(self._recoverable_sessions)

    @property
    def router(self) -> ASRProviderRouter:
        """Return the zero-cost ASR provider router."""
        return self._router

    def set_provider_mode(self, mode: ASRProviderMode | str) -> ASRProviderMode:
        """Switch ASR provider routing mode."""
        return self._router.set_provider_mode(mode)

    def set_cloud_provider(self, provider_id: str) -> str:
        """Select the preferred Fast Cloud provider."""
        return self._router.set_cloud_provider(provider_id)

    def set_cloud_fallback_to_local(self, enabled: bool) -> bool:
        """Enable or disable explicit local fallback when Fast Cloud is unavailable or exhausted."""
        return self._router.set_cloud_fallback_to_local(enabled)

    def get_cloud_status(self) -> dict[str, Any]:
        """Return Fast Cloud readiness, provider statuses, and quota usage."""
        return self._router.get_cloud_status()

    def set_progressive_enabled(self, enabled: bool) -> None:
        """Enable or disable progressive live chunked transcription."""
        self._config.transcription.progressive_enabled = bool(enabled)

    def get_active_provider_info(self) -> dict[str, Any]:
        """Return active provider name, mode, and offline/cloud flag."""
        return self._router.get_active_provider_info()

    def get_progressive_status(self) -> ProgressiveStatus:
        """Return current progressive worker backlog and finalization progress."""
        worker = self._progressive_worker
        if worker is not None:
            return worker.get_status()
        info = self._router.get_active_provider_info()
        batch_prog = self._router.get_batch_progress() if self.state == SessionState.TRANSCRIBING else 0.0
        fin_prog = (batch_prog if batch_prog > 0.0 else 0.5) if self.state == SessionState.TRANSCRIBING else 0.0
        return ProgressiveStatus(
            enabled=self._config.transcription.progressive_enabled,
            active_provider=str(info["effective_provider"]),
            is_cloud=bool(info["is_cloud"]),
            chunks_enqueued=0,
            chunks_completed=0,
            backlog_chunks=0,
            backlog_audio_seconds=0.0,
            dropped_progressive_chunks=0,
            is_finalizing=self.state == SessionState.TRANSCRIBING,
            finalization_progress=fin_prog,
        )

    def get_live_audio_warnings(self) -> list[str]:
        """Return non-fatal live capture quality warnings from the recorder."""
        getter = getattr(self._recorder, "get_live_audio_warnings", None)
        if callable(getter):
            return list(getter())
        return []

    def startup(self) -> list[Path]:
        """Ensure storage exists, enforce retention, salvage interrupted sessions, and start detector."""
        storage_dir = self._config.resolved_storage_dir()
        storage_dir.mkdir(parents=True, exist_ok=True)
        removed = apply_retention_policy(storage_dir, self._config.retention_days)
        self._recoverable_sessions = self.find_interrupted_sessions()
        self._detector.start()
        self._wispr_sync.start()
        return removed

    @staticmethod
    def _find_track_file(session_dir: Path, stem: str) -> Path | None:
        for ext in (".wav", ".flac"):
            candidate = session_dir / f"{stem}{ext}"
            if candidate.is_file() and candidate.stat().st_size > 44:
                return candidate
        return None

    def find_interrupted_sessions(self) -> list[RecoverableSession]:
        """Scan storage_dir for interrupted sessions without transcripts and repair WAV headers."""
        storage_dir = self._config.resolved_storage_dir()
        if not storage_dir.is_dir():
            return []

        found: list[RecoverableSession] = []
        for entry in sorted(storage_dir.iterdir(), reverse=True):
            if not entry.is_dir():
                continue
            meta_file = entry / "metadata.json"
            if not meta_file.is_file() or (entry / "transcript.txt").is_file():
                continue

            try:
                meta = json.loads(meta_file.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue

            status = str(meta.get("processing_status", "")).lower()
            if status not in {"recording", "transcribing", "interrupted_recoverable"}:
                continue

            repaired: list[str] = []
            for wav_name in ("microphone.wav", "system_audio.wav"):
                wav_path = entry / wav_name
                if wav_path.is_file() and repair_wav_header(wav_path):
                    repaired.append(wav_name)

            mic_path = self._find_track_file(entry, "microphone")
            sys_path = self._find_track_file(entry, "system_audio")
            if mic_path is None and sys_path is None:
                continue

            meta["processing_status"] = "interrupted_recoverable"
            if repaired:
                meta["repaired_wavs"] = repaired
            self._write_metadata(entry, meta)

            found.append(
                RecoverableSession(
                    session_dir=entry,
                    session_id=str(meta.get("session_id") or entry.name),
                    started_at=str(meta.get("started_at") or ""),
                    status=status,
                    mic_path=mic_path,
                    system_path=sys_path,
                    repaired_wavs=tuple(repaired),
                )
            )
        return found

    def recover_and_transcribe(self, session_dir: Path) -> Future[TranscriptionResult]:
        """Transcribe an interrupted session and archive its audio cleanly."""
        with self._lock:
            if self._state in {SessionState.RECORDING, SessionState.TRANSCRIBING}:
                raise RuntimeError(f"Cannot recover session while state is '{self._state.value}'.")
            if self._pending_future is not None and not self._pending_future.done():
                return self._pending_future

            meta_file = session_dir / "metadata.json"
            if not meta_file.is_file():
                raise FileNotFoundError(f"Missing metadata.json in {session_dir}")
            metadata = json.loads(meta_file.read_text(encoding="utf-8"))

            mic_path = self._find_track_file(session_dir, "microphone") or (session_dir / "microphone.wav")
            sys_path = self._find_track_file(session_dir, "system_audio") or (session_dir / "system_audio.wav")

            dur = float(metadata.get("duration_seconds", 0.0) or 0.0)
            if dur <= 0.0:
                for p in (mic_path, sys_path):
                    if p.is_file():
                        try:
                            info = sf.info(str(p))
                            dur = max(dur, float(info.duration))
                        except Exception:
                            pass
            metadata["duration_seconds"] = round(dur, 3)
            metadata["processing_status"] = "transcribing"
            metadata["recovered_at"] = datetime.now(UTC).isoformat()
            self._write_metadata(session_dir, metadata)

            self._current_session_dir = session_dir
            self._current_metadata = metadata
            self._recoverable_sessions = [
                r for r in self._recoverable_sessions if r.session_dir != session_dir
            ]
            self._set_state_locked(
                SessionState.TRANSCRIBING,
                f"Recovering & transcribing {metadata.get('session_id', session_dir.name)}...",
            )

            future = self._executor.submit(
                self._run_transcription_job,
                session_dir,
                mic_path,
                sys_path,
                metadata,
            )
            self._pending_future = future
            return future

    def dismiss_recoverable_session(self, session_dir: Path) -> None:
        """Mark a recoverable session as dismissed so it is no longer prompted on startup."""
        meta_file = session_dir / "metadata.json"
        if meta_file.is_file():
            try:
                meta = json.loads(meta_file.read_text(encoding="utf-8"))
                meta["processing_status"] = "interrupted_dismissed"
                self._write_metadata(session_dir, meta)
            except (OSError, json.JSONDecodeError):
                pass
        self._recoverable_sessions = [
            r for r in self._recoverable_sessions if r.session_dir != session_dir
        ]

    def authorize_and_start(
        self,
        trigger_mode: str = "manual",
        meeting_app: str | None = None,
        mic_device_name: str | None = None,
        loopback_device_name: str | None = None,
        meeting_candidate: MeetingCandidate | None = None,
        local_only: bool = False,
    ) -> Path:
        """Start an explicitly authorized recording in a new local session directory."""
        with self._lock:
            if self._state in {SessionState.RECORDING, SessionState.TRANSCRIBING}:
                raise RuntimeError(f"Cannot start new session while state is '{self._state.value}'.")

            storage_dir = self._config.resolved_storage_dir()
            storage_dir.mkdir(parents=True, exist_ok=True)

            now = datetime.now(UTC)
            session_id = f"{now.strftime('%Y-%m-%d_%H-%M-%S')}_{uuid.uuid4().hex[:6]}"
            session_dir = storage_dir / session_id
            session_dir.mkdir(parents=True, exist_ok=True)

            metadata: dict[str, Any] = {
                "session_id": session_id,
                "started_at": now.isoformat(),
                "ended_at": None,
                "duration_seconds": 0.0,
                "processing_status": "recording",
                "authorized_by_user": True,
                "authorization_timestamp": now.isoformat(),
                "trigger_mode": trigger_mode,
                "meeting_app": meeting_app,
                "local_only": bool(local_only),
                "mic_device_name": None,
                "loopback_device_name": None,
                "device_warnings": [],
                "outputs": {
                    "microphone_wav": "microphone.wav",
                    "system_audio_wav": "system_audio.wav",
                    "transcript_txt": "transcript.txt",
                    "transcript_json": "transcript.json",
                    "metadata_json": "metadata.json",
                },
            }
            self._write_metadata(session_dir, metadata)

            progressive_worker: ProgressiveSessionWorker | None = None
            pcm_callback: Callable[[str, bytes, int], None] | None = None
            self._progressive_pcm_count = 0
            skip_progressive_for_local_cloud = bool(
                local_only and self._router.mode in {ASRProviderMode.FAST_CLOUD, ASRProviderMode.FREE_CLOUD}
            )
            if self._config.transcription.progressive_enabled and not skip_progressive_for_local_cloud:
                progressive_worker = ProgressiveSessionWorker(
                    config=self._config,
                    router=self._router,
                    on_live_segment=self._on_live_segment,
                )

                def _on_pcm(source: str, pcm_bytes: bytes, sample_rate: int) -> None:
                    self._progressive_pcm_count += 1
                    progressive_worker.feed_pcm(source, pcm_bytes, sample_rate)

                pcm_callback = _on_pcm

            try:
                start_kwargs: dict[str, Any] = {
                    "session_dir": session_dir,
                    "preferred_mic_name": mic_device_name,
                    "preferred_loopback_name": loopback_device_name,
                    "on_error_callback": self._handle_recorder_error,
                }
                sig = inspect.signature(self._recorder.start)
                if "on_pcm_chunk" in sig.parameters or any(
                    p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values()
                ):
                    start_kwargs["on_pcm_chunk"] = pcm_callback
                mic_dev, loop_dev = self._recorder.start(**start_kwargs)
            except Exception as exc:
                if progressive_worker is not None:
                    progressive_worker.abort()
                metadata["processing_status"] = "failed"
                metadata["error"] = str(exc)
                metadata["ended_at"] = datetime.now(UTC).isoformat()
                self._write_metadata(session_dir, metadata)
                self._set_state_locked(SessionState.ERROR, f"Audio capture failed: {exc}")
                raise

            self._progressive_worker = progressive_worker

            metadata["mic_device_name"] = mic_dev.name
            metadata["loopback_device_name"] = loop_dev.name
            metadata["mic_sample_rate"] = mic_dev.sample_rate
            metadata["loopback_sample_rate"] = loop_dev.sample_rate
            self._write_metadata(session_dir, metadata)

            self._current_session_dir = session_dir
            self._current_metadata = metadata
            self._active_meeting_key = meeting_candidate.key if meeting_candidate else None
            self._detector.set_active_meeting(meeting_candidate)
            self._set_state_locked(
                SessionState.RECORDING,
                f"Recording authorized ({mic_dev.name} + {loop_dev.name})",
            )
            return session_dir

    def stop_and_transcribe(self) -> Future[TranscriptionResult]:
        """Stop capture, save audio, and automatically transcribe offline on the single worker."""
        with self._lock:
            if self._state != SessionState.RECORDING and not self._recorder.is_recording:
                if self._pending_future is not None:
                    return self._pending_future
                raise RuntimeError("No active recording session to stop.")
            self._active_meeting_key = None

        self._detector.set_active_meeting(None)
        rec_result = self._recorder.stop()
        return self._enqueue_transcription(rec_result)

    def _handle_meeting_ended(self, candidate_key: str, reason: str) -> None:
        if not self._config.meeting_detection.auto_stop_on_meeting_end:
            return
        with self._lock:
            if self._state != SessionState.RECORDING or self._active_meeting_key != candidate_key:
                return
        self._emit_state(SessionState.RECORDING, f"{reason} — finalizing recording...")
        try:
            self.stop_and_transcribe()
        except RuntimeError:
            pass

    def _enqueue_transcription(self, rec_result: RecordingResult) -> Future[TranscriptionResult]:
        with self._lock:
            if self._pending_future is not None and not self._pending_future.done():
                return self._pending_future

            session_dir = rec_result.session_dir
            metadata = dict(self._current_metadata)
            metadata.update(
                {
                    "started_at": rec_result.started_at.isoformat(),
                    "ended_at": rec_result.ended_at.isoformat(),
                    "duration_seconds": rec_result.duration_seconds,
                    "processing_status": "transcribing",
                    "mic_device_name": rec_result.mic_device_name,
                    "loopback_device_name": rec_result.loopback_device_name,
                    "mic_sample_rate": rec_result.mic_sample_rate,
                    "loopback_sample_rate": rec_result.loopback_sample_rate,
                    "mic_channels": rec_result.mic_channels,
                    "loopback_channels": rec_result.loopback_channels,
                    "mic_frames_written": rec_result.mic_frames_written,
                    "loopback_frames_written": rec_result.loopback_frames_written,
                    "mic_dropped_chunks": rec_result.mic_dropped_chunks,
                    "loopback_dropped_chunks": rec_result.loopback_dropped_chunks,
                    "device_warnings": list(rec_result.device_warnings),
                    "stopped_due_to_error": rec_result.stopped_due_to_error,
                }
            )
            self._write_metadata(session_dir, metadata)
            self._current_metadata = metadata
            is_cloud_active = (not bool(metadata.get("local_only", False))) and bool(
                self._router.get_active_provider_info().get("is_cloud", False)
            )
            self._set_state_locked(
                SessionState.TRANSCRIBING,
                "Transcribing recorded audio via Fast Cloud..."
                if is_cloud_active
                else "Transcribing recorded audio offline...",
            )

            future = self._executor.submit(
                self._run_transcription_job,
                session_dir,
                rec_result.mic_wav_path,
                rec_result.system_wav_path,
                metadata,
            )
            self._pending_future = future
            return future

    def _archive_session_audio(
        self,
        session_dir: Path,
        mic_path: Path,
        sys_path: Path,
        metadata: dict[str, Any],
    ) -> None:
        fmt = self._config.audio.archive_format
        outputs = dict(metadata.get("outputs") or {})
        warnings = list(metadata.get("device_warnings") or [])

        if fmt in {"flac_16k", "flac_native"}:
            target_sr = 16000 if fmt == "flac_16k" else None
            remove_src = not self._config.audio.keep_raw_wav
            for wav_key, flac_key, track_path in (
                ("microphone_wav", "microphone_flac", mic_path),
                ("system_audio_wav", "system_audio_flac", sys_path),
            ):
                if track_path.is_file() and track_path.suffix.lower() == ".wav":
                    try:
                        flac_path = archive_track_to_flac(
                            track_path,
                            target_sample_rate=target_sr,
                            remove_source=remove_src,
                        )
                        outputs[flac_key] = flac_path.name
                        if remove_src:
                            outputs.pop(wav_key, None)
                    except Exception as exc:
                        warnings.append(f"FLAC archival skipped for {track_path.name} (WAV preserved): {exc}")

        total_bytes = 0
        for fname in ("microphone.flac", "system_audio.flac", "microphone.wav", "system_audio.wav"):
            p = session_dir / fname
            if p.is_file():
                total_bytes += p.stat().st_size

        dur_min = max(float(metadata.get("duration_seconds", 0.0) or 0.0) / 60.0, 1e-6)
        metadata["outputs"] = outputs
        metadata["device_warnings"] = warnings
        metadata["audio_storage"] = {
            "archive_format": fmt,
            "keep_raw_wav": self._config.audio.keep_raw_wav,
            "total_bytes": total_bytes,
            "mb_per_min": round((total_bytes / (1024 * 1024)) / dur_min, 3),
        }

    def _run_transcription_job(
        self,
        session_dir: Path,
        mic_path: Path,
        sys_path: Path,
        metadata: dict[str, Any],
    ) -> TranscriptionResult:
        worker = self._progressive_worker
        use_progressive = worker is not None and self._progressive_pcm_count > 0
        if worker is not None and not use_progressive:
            worker.abort()
            self._progressive_worker = None

        try:
            if use_progressive and worker is not None:
                result = worker.finalize(
                    session_dir=session_dir,
                    mic_wav=mic_path,
                    system_wav=sys_path,
                    metadata=metadata,
                    progress_callback=lambda msg: self._emit_state(SessionState.TRANSCRIBING, msg),
                )
                self._progressive_worker = None
            else:
                force_local = bool(metadata.get("local_only", False))
                tx_kwargs: dict[str, Any] = {
                    "session_dir": session_dir,
                    "mic_wav": mic_path,
                    "system_wav": sys_path,
                    "metadata": metadata,
                    "progress_callback": lambda msg: self._emit_state(SessionState.TRANSCRIBING, msg),
                }
                sig = inspect.signature(self._router.transcribe_session)
                if "force_local" in sig.parameters or any(
                    p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values()
                ):
                    tx_kwargs["force_local"] = force_local
                result = self._router.transcribe_session(**tx_kwargs)

            self._archive_session_audio(session_dir, mic_path, sys_path, metadata)

            metadata["processing_status"] = "completed"
            metadata["provider"] = result.provider
            metadata["is_cloud"] = result.is_cloud
            metadata["progressive"] = result.progressive
            metadata["transcription_elapsed_seconds"] = result.elapsed_seconds
            metadata["finalization_latency_seconds"] = result.finalization_latency_seconds
            metadata["model_load_seconds"] = result.model_load_seconds
            metadata["inference_seconds"] = result.inference_seconds
            metadata["inference_rtf"] = result.inference_rtf
            metadata["real_time_factor"] = result.real_time_factor
            metadata["detected_languages"] = result.detected_languages
            metadata["audio_warnings"] = list(result.audio_warnings)
            metadata["segment_count"] = len(result.segments)
            self._write_metadata(session_dir, metadata)

            with self._lock:
                self._last_completed_dir = session_dir
                self._last_transcript_txt = result.transcript_txt_path
                self._current_metadata = metadata
                self._pending_future = None
                self._set_state_locked(
                    SessionState.COMPLETED,
                    f"Transcript ready ({len(result.segments)} segments, {result.elapsed_seconds:.1f}s)",
                )

            if self._on_transcription_complete is not None:
                self._on_transcription_complete(session_dir, result)
            return result

        except Exception as exc:
            metadata["processing_status"] = "failed"
            metadata["error"] = str(exc)
            self._write_metadata(session_dir, metadata)
            with self._lock:
                self._pending_future = None
                self._set_state_locked(SessionState.ERROR, f"Transcription failed: {exc}")
            if self._on_error is not None:
                self._on_error(f"Transcription failed: {exc}")
            raise

    def _handle_recorder_error(self, reason: str) -> None:
        if self._on_error is not None:
            try:
                self._on_error(f"Audio device warning: {reason}")
            except Exception:
                pass

        self._detector.set_active_meeting(None)
        with self._lock:
            self._active_meeting_key = None

        try:
            rec_result = self._recorder.stop()
        except Exception:
            with self._lock:
                self._set_state_locked(SessionState.ERROR, reason)
            return

        if rec_result.duration_seconds >= 0.2 and (
            rec_result.mic_frames_written > 0 or rec_result.loopback_frames_written > 0
        ):
            self._enqueue_transcription(rec_result)
        else:
            metadata = dict(self._current_metadata)
            metadata["processing_status"] = "failed"
            metadata["error"] = reason
            metadata["ended_at"] = rec_result.ended_at.isoformat()
            metadata["device_warnings"] = list(rec_result.device_warnings)
            self._write_metadata(rec_result.session_dir, metadata)
            with self._lock:
                self._set_state_locked(SessionState.ERROR, reason)

    def shutdown(self, wait_for_transcription: bool = False) -> None:
        """Stop detector, finalize any active recording, release model, and shut down worker."""
        self._detector.stop()
        self._detector.set_active_meeting(None)
        self._wispr_sync.stop()
        if self._progressive_worker is not None:
            self._progressive_worker.abort()
            self._progressive_worker = None
        if self._recorder.is_recording:
            try:
                self._recorder.stop()
            except Exception:
                pass
        self._executor.shutdown(wait=wait_for_transcription, cancel_futures=not wait_for_transcription)
        self._router.unload_models()

    def _set_state_locked(self, new_state: SessionState, message: str) -> None:
        self._state = new_state
        self._emit_state(new_state, message)

    def _emit_state(self, state: SessionState, message: str) -> None:
        if self._on_state_change is not None:
            try:
                self._on_state_change(state, message)
            except Exception:
                pass

    @staticmethod
    def _write_metadata(session_dir: Path, metadata: dict[str, Any]) -> None:
        target = session_dir / "metadata.json"
        tmp = session_dir / "metadata.json.tmp"
        tmp.write_text(json.dumps(metadata, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        os.replace(tmp, target)
