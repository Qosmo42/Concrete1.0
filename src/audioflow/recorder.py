"""Simultaneous WASAPI microphone and loopback recorder with incremental WAV writes."""

from __future__ import annotations

import math
import os
import queue
import struct
import threading
import time
import wave
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
import pyaudiowpatch as pyaudio
import soundfile as sf
from scipy.signal import resample_poly

from audioflow.config import AudioConfig
from audioflow.devices import AudioDeviceInfo, discover_wasapi_devices, select_device


def _downmix_int16_to_mono(pcm_bytes: bytes, channels: int) -> bytes:
    """Downmix interleaved INT16 PCM frames to 1-channel mono without clipping."""
    if channels <= 1 or not pcm_bytes:
        return pcm_bytes
    frame_bytes = channels * 2
    usable_len = (len(pcm_bytes) // frame_bytes) * frame_bytes
    if usable_len <= 0:
        return b""
    samples = np.frombuffer(pcm_bytes[:usable_len], dtype=np.int16).reshape(-1, channels)
    mono = np.round(samples.astype(np.int32).mean(axis=1)).astype(np.int16)
    return mono.tobytes()


def _sync_wav_header(wav_obj: wave.Wave_write) -> None:
    """Flush buffered frames and patch RIFF/data sizes so crash-interrupted WAVs stay readable."""
    if getattr(wav_obj, "_headerwritten", False) and hasattr(wav_obj, "_patchheader"):
        wav_obj._patchheader()
    file_handle = getattr(wav_obj, "_file", None)
    if file_handle is not None:
        file_handle.flush()


def repair_wav_header(wav_path: Path) -> bool:
    """Repair RIFF and data chunk sizes on an interrupted PCM WAV file in place."""
    if not wav_path.is_file():
        return False
    file_size = wav_path.stat().st_size
    if file_size < 44:
        return False

    with wav_path.open("r+b") as fh:
        header = fh.read(12)
        if len(header) < 12 or header[:4] != b"RIFF" or header[8:12] != b"WAVE":
            return False

        current_riff_size = struct.unpack("<I", header[4:8])[0]
        offset = 12
        data_size_pos: int | None = None
        current_data_size = 0
        data_payload_pos = 0

        while offset + 8 <= file_size:
            fh.seek(offset)
            chunk_hdr = fh.read(8)
            if len(chunk_hdr) < 8:
                break
            chunk_id = chunk_hdr[:4]
            chunk_size = struct.unpack("<I", chunk_hdr[4:8])[0]
            if chunk_id == b"data":
                data_size_pos = offset + 4
                current_data_size = chunk_size
                data_payload_pos = offset + 8
                break
            step = chunk_size + (chunk_size % 2)
            offset += 8 + step

        if data_size_pos is None or data_payload_pos > file_size:
            return False

        expected_riff_size = max(36, file_size - 8)
        expected_data_size = max(0, file_size - data_payload_pos)
        if current_riff_size == expected_riff_size and current_data_size == expected_data_size:
            return False

        fh.seek(4)
        fh.write(struct.pack("<I", expected_riff_size))
        fh.seek(data_size_pos)
        fh.write(struct.pack("<I", expected_data_size))
        fh.flush()
        return True


def archive_track_to_flac(
    wav_path: Path,
    target_sample_rate: int | None = 16000,
    remove_source: bool = False,
) -> Path:
    """Losslessly archive a WAV track to verified mono FLAC and optionally remove the source WAV."""
    if not wav_path.is_file():
        raise FileNotFoundError(f"Source WAV not found: {wav_path}")

    data, sample_rate = sf.read(str(wav_path), dtype="float32", always_2d=True)
    if sample_rate <= 0:
        raise ValueError(f"Invalid WAV sample rate ({sample_rate}) in {wav_path}")

    mono = np.zeros(0, dtype=np.float32) if data.size == 0 else data.mean(axis=1, dtype=np.float32)
    out_sr = int(sample_rate)

    if target_sample_rate is not None and target_sample_rate > 0 and out_sr != target_sample_rate:
        if mono.size > 0:
            divisor = math.gcd(target_sample_rate, out_sr)
            mono = resample_poly(mono, target_sample_rate // divisor, out_sr // divisor).astype(np.float32)
        out_sr = int(target_sample_rate)

    mono = np.clip(mono, -1.0, 1.0)
    flac_path = wav_path.with_suffix(".flac")
    tmp_path = wav_path.with_name(f"{wav_path.stem}.flac.tmp")

    try:
        sf.write(str(tmp_path), mono, out_sr, format="FLAC", subtype="PCM_16")
        info = sf.info(str(tmp_path))
        if info.format != "FLAC" or int(info.samplerate) != out_sr:
            raise RuntimeError(f"FLAC verification failed for {tmp_path}")
        if mono.size > 0 and int(info.frames) <= 0:
            raise RuntimeError(f"FLAC verification produced 0 frames for {tmp_path}")
        os.replace(tmp_path, flac_path)
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass

    if remove_source and flac_path.is_file() and flac_path != wav_path:
        wav_path.unlink()
    return flac_path


@dataclass(slots=True)
class RecordingResult:
    """Outcome and metrics from a completed or interrupted dual-stream capture."""

    session_dir: Path
    mic_wav_path: Path
    system_wav_path: Path
    started_at: datetime
    ended_at: datetime
    duration_seconds: float
    mic_device_name: str
    loopback_device_name: str
    mic_sample_rate: int
    loopback_sample_rate: int
    mic_channels: int
    loopback_channels: int
    mic_frames_written: int
    loopback_frames_written: int
    mic_dropped_chunks: int
    loopback_dropped_chunks: int
    device_warnings: list[str] = field(default_factory=list)
    stopped_due_to_error: bool = False


class DualAudioRecorder:
    """Captures microphone and WASAPI loopback simultaneously using bounded buffers."""

    def __init__(
        self,
        audio_config: AudioConfig | None = None,
        pyaudio_factory: Callable[[], Any] | None = None,
    ) -> None:
        self._config = audio_config or AudioConfig()
        self._pyaudio_factory = pyaudio_factory or pyaudio.PyAudio

        self._lock = threading.Lock()
        self._recording = False
        self._stop_event = threading.Event()

        self._pa: Any | None = None
        self._mic_stream: Any | None = None
        self._loopback_stream: Any | None = None
        self._writer_thread: threading.Thread | None = None

        self._mic_queue: queue.Queue[bytes] = queue.Queue(maxsize=self._config.max_queue_chunks)
        self._loopback_queue: queue.Queue[bytes] = queue.Queue(maxsize=self._config.max_queue_chunks)

        self._mic_level = 0.0
        self._loopback_level = 0.0
        self._mic_frames_written = 0
        self._loopback_frames_written = 0
        self._mic_dropped_chunks = 0
        self._loopback_dropped_chunks = 0

        self._mic_device: AudioDeviceInfo | None = None
        self._loopback_device: AudioDeviceInfo | None = None
        self._session_dir: Path | None = None
        self._mic_wav_path: Path | None = None
        self._system_wav_path: Path | None = None

        self._started_at: datetime | None = None
        self._start_mono = 0.0
        self._last_mic_chunk_mono = 0.0
        self._last_loopback_chunk_mono = 0.0
        self._device_warnings: list[str] = []
        self._stopped_due_to_error = False
        self._on_error_callback: Callable[[str], None] | None = None
        self._on_pcm_chunk: Callable[[str, bytes, int], None] | None = None
        self._mic_active_seconds = 0.0
        self._sys_active_seconds = 0.0
        self._mic_clip_chunks = 0
        self._result: RecordingResult | None = None

    @property
    def is_recording(self) -> bool:
        """Return True while audio capture is active."""
        with self._lock:
            return self._recording

    def get_levels(self) -> tuple[float, float]:
        """Return normalized (mic_level, loopback_level) in [0.0, 1.0]."""
        return (self._mic_level, self._loopback_level)

    def get_elapsed_seconds(self) -> float:
        """Return elapsed recording duration in seconds."""
        if not self._recording or self._start_mono <= 0.0:
            return 0.0
        return max(0.0, time.monotonic() - self._start_mono)

    def get_live_audio_warnings(self) -> list[str]:
        """Return non-fatal live capture quality warnings (e.g. silent loopback or mic clipping)."""
        if not self._recording:
            return []
        warnings: list[str] = []
        elapsed = self.get_elapsed_seconds()
        if elapsed >= 12.0 and self._mic_active_seconds >= 3.0 and self._sys_active_seconds < 0.1:
            warnings.append(
                "System audio is silent while mic is active — check Loopback device if remote participants are speaking."
            )
        if self._mic_clip_chunks >= 5:
            warnings.append("Microphone clipping detected — consider lowering input gain.")
        return warnings

    def start(
        self,
        session_dir: Path,
        preferred_mic_name: str | None = None,
        preferred_loopback_name: str | None = None,
        on_error_callback: Callable[[str], None] | None = None,
        on_pcm_chunk: Callable[[str, bytes, int], None] | None = None,
    ) -> tuple[AudioDeviceInfo, AudioDeviceInfo]:
        """Open WASAPI mic + loopback streams and start incremental disk writing."""
        with self._lock:
            if self._recording:
                raise RuntimeError("Recording is already in progress.")

            session_dir.mkdir(parents=True, exist_ok=True)
            pa = self._pyaudio_factory()
            try:
                discovery = discover_wasapi_devices(pa)
                if not discovery.wasapi_available:
                    raise RuntimeError(discovery.error or "Windows WASAPI unavailable.")

                mic_dev = select_device(
                    discovery.microphones,
                    preferred_mic_name or self._config.preferred_mic_name,
                    discovery.default_mic,
                )
                loop_dev = select_device(
                    discovery.loopbacks,
                    preferred_loopback_name or self._config.preferred_loopback_name,
                    discovery.default_loopback,
                )
                if mic_dev is None:
                    raise RuntimeError("No WASAPI microphone input device found.")
                if loop_dev is None:
                    raise RuntimeError("No WASAPI loopback output device found.")

                self._pa = pa
                self._mic_device = mic_dev
                self._loopback_device = loop_dev
                self._session_dir = session_dir
                self._mic_wav_path = session_dir / "microphone.wav"
                self._system_wav_path = session_dir / "system_audio.wav"

                self._mic_queue = queue.Queue(maxsize=self._config.max_queue_chunks)
                self._loopback_queue = queue.Queue(maxsize=self._config.max_queue_chunks)
                self._mic_level = 0.0
                self._loopback_level = 0.0
                self._mic_frames_written = 0
                self._loopback_frames_written = 0
                self._mic_dropped_chunks = 0
                self._loopback_dropped_chunks = 0
                self._device_warnings = []
                self._stopped_due_to_error = False
                self._result = None
                self._on_error_callback = on_error_callback
                self._on_pcm_chunk = on_pcm_chunk
                self._mic_active_seconds = 0.0
                self._sys_active_seconds = 0.0
                self._mic_clip_chunks = 0
                self._stop_event.clear()

                self._started_at = datetime.now(UTC)
                self._start_mono = time.monotonic()
                self._last_mic_chunk_mono = self._start_mono
                self._last_loopback_chunk_mono = self._start_mono

                self._mic_stream = pa.open(
                    format=pyaudio.paInt16,
                    channels=mic_dev.channels,
                    rate=mic_dev.sample_rate,
                    input=True,
                    input_device_index=mic_dev.index,
                    frames_per_buffer=self._config.chunk_frames,
                    stream_callback=self._mic_callback,
                )
                self._loopback_stream = pa.open(
                    format=pyaudio.paInt16,
                    channels=loop_dev.channels,
                    rate=loop_dev.sample_rate,
                    input=True,
                    input_device_index=loop_dev.index,
                    frames_per_buffer=self._config.chunk_frames,
                    stream_callback=self._loopback_callback,
                )

                self._recording = True
                self._writer_thread = threading.Thread(
                    target=self._writer_loop,
                    name="AudioFlowWriter",
                    daemon=True,
                )
                self._writer_thread.start()
                return (mic_dev, loop_dev)
            except Exception:
                self._cleanup_streams_locked()
                raise

    def stop(self) -> RecordingResult:
        """Stop recording, flush WAV files, and return RecordingResult."""
        writer_thread: threading.Thread | None = None
        with self._lock:
            if not self._recording:
                if self._result is not None:
                    return self._result
                raise RuntimeError("No active recording to stop.")
            self._stop_event.set()
            writer_thread = self._writer_thread

        if writer_thread is not None and writer_thread.is_alive():
            writer_thread.join(timeout=10.0)

        with self._lock:
            self._recording = False
            self._mic_level = 0.0
            self._loopback_level = 0.0
            if self._result is None:
                self._result = self._build_result(datetime.now(UTC))
            return self._result

    @staticmethod
    def _compute_rms_level(pcm_bytes: bytes) -> float:
        if not pcm_bytes:
            return 0.0
        samples = np.frombuffer(pcm_bytes, dtype=np.int16)
        if samples.size == 0:
            return 0.0
        rms = float(np.sqrt(np.mean(samples.astype(np.float32) ** 2))) / 32768.0
        return min(1.0, rms * 3.0)

    def _emit_pcm_chunk(self, source_label: str, pcm_bytes: bytes, sample_rate: int) -> None:
        cb = self._on_pcm_chunk
        if cb is None or not pcm_bytes:
            return
        try:
            cb(source_label, pcm_bytes, sample_rate)
        except Exception:
            pass

    def _mic_callback(
        self,
        in_data: bytes | None,
        frame_count: int,
        time_info: dict[str, Any],
        status_flags: int,
    ) -> tuple[None, int]:
        if self._stop_event.is_set():
            return (None, pyaudio.paComplete)
        if in_data:
            self._last_mic_chunk_mono = time.monotonic()
            lvl = self._compute_rms_level(in_data)
            self._mic_level = lvl
            if lvl >= 0.02 and self._mic_device is not None:
                self._mic_active_seconds += float(frame_count) / float(self._mic_device.sample_rate)
            if lvl >= 0.98:
                self._mic_clip_chunks += 1
            try:
                self._mic_queue.put_nowait(in_data)
            except queue.Full:
                self._mic_dropped_chunks += 1
        return (None, pyaudio.paContinue)

    def _loopback_callback(
        self,
        in_data: bytes | None,
        frame_count: int,
        time_info: dict[str, Any],
        status_flags: int,
    ) -> tuple[None, int]:
        if self._stop_event.is_set():
            return (None, pyaudio.paComplete)
        if in_data:
            self._last_loopback_chunk_mono = time.monotonic()
            lvl = self._compute_rms_level(in_data)
            self._loopback_level = lvl
            if lvl >= 0.01 and self._loopback_device is not None:
                self._sys_active_seconds += float(frame_count) / float(self._loopback_device.sample_rate)
            try:
                self._loopback_queue.put_nowait(in_data)
            except queue.Full:
                self._loopback_dropped_chunks += 1
        return (None, pyaudio.paContinue)

    def _pad_loopback_silence_if_needed(
        self,
        loop_wav: wave.Wave_write,
        loop_dev: AudioDeviceInfo,
        out_channels: int,
        elapsed_mono: float,
    ) -> None:
        expected_frames = int(round(elapsed_mono * loop_dev.sample_rate))
        deficit_frames = expected_frames - self._loopback_frames_written
        threshold_frames = int(
            round((self._config.loopback_stall_pad_threshold_ms / 1000.0) * loop_dev.sample_rate)
        )
        if deficit_frames > threshold_frames:
            bytes_per_frame = out_channels * 2
            max_chunk_frames = loop_dev.sample_rate
            remaining = deficit_frames
            while remaining > 0:
                to_write = min(remaining, max_chunk_frames)
                silence_bytes = b"\x00" * (to_write * bytes_per_frame)
                loop_wav.writeframes(silence_bytes)
                if out_channels == 1:
                    self._emit_pcm_chunk("SYSTEM AUDIO", silence_bytes, loop_dev.sample_rate)
                self._loopback_frames_written += to_write
                remaining -= to_write

    def _writer_loop(self) -> None:
        assert self._mic_device is not None
        assert self._loopback_device is not None
        assert self._mic_wav_path is not None
        assert self._system_wav_path is not None

        mic_dev = self._mic_device
        loop_dev = self._loopback_device
        mic_bytes_per_frame = mic_dev.channels * 2
        loop_bytes_per_frame = loop_dev.channels * 2
        mic_out_channels = 1 if self._config.record_mono else mic_dev.channels
        loop_out_channels = 1 if self._config.record_mono else loop_dev.channels

        mic_wav = wave.open(str(self._mic_wav_path), "wb")
        loop_wav = wave.open(str(self._system_wav_path), "wb")
        error_reason: str | None = None

        try:
            mic_wav.setnchannels(mic_out_channels)
            mic_wav.setsampwidth(2)
            mic_wav.setframerate(mic_dev.sample_rate)

            loop_wav.setnchannels(loop_out_channels)
            loop_wav.setsampwidth(2)
            loop_wav.setframerate(loop_dev.sample_rate)

            last_flush = time.monotonic()

            while not self._stop_event.is_set():
                wrote_any = False

                while True:
                    try:
                        chunk = self._mic_queue.get_nowait()
                        out_chunk = (
                            _downmix_int16_to_mono(chunk, mic_dev.channels)
                            if self._config.record_mono
                            else chunk
                        )
                        mic_wav.writeframes(out_chunk)
                        self._emit_pcm_chunk(
                            "ME",
                            _downmix_int16_to_mono(chunk, mic_dev.channels)
                            if not self._config.record_mono
                            else out_chunk,
                            mic_dev.sample_rate,
                        )
                        self._mic_frames_written += len(chunk) // mic_bytes_per_frame
                        wrote_any = True
                    except queue.Empty:
                        break

                while True:
                    try:
                        chunk = self._loopback_queue.get_nowait()
                        elapsed = time.monotonic() - self._start_mono
                        self._pad_loopback_silence_if_needed(
                            loop_wav, loop_dev, loop_out_channels, elapsed
                        )
                        out_chunk = (
                            _downmix_int16_to_mono(chunk, loop_dev.channels)
                            if self._config.record_mono
                            else chunk
                        )
                        loop_wav.writeframes(out_chunk)
                        self._emit_pcm_chunk(
                            "SYSTEM AUDIO",
                            _downmix_int16_to_mono(chunk, loop_dev.channels)
                            if not self._config.record_mono
                            else out_chunk,
                            loop_dev.sample_rate,
                        )
                        self._loopback_frames_written += len(chunk) // loop_bytes_per_frame
                        wrote_any = True
                    except queue.Empty:
                        break

                now_mono = time.monotonic()
                if now_mono - last_flush >= 2.0:
                    _sync_wav_header(mic_wav)
                    _sync_wav_header(loop_wav)
                    last_flush = now_mono

                error_reason = self._check_stream_health(now_mono)
                if error_reason is not None:
                    self._device_warnings.append(error_reason)
                    self._stopped_due_to_error = True
                    self._stop_event.set()
                    break

                if not wrote_any:
                    time.sleep(0.02)

            # Drain remaining buffered chunks cleanly on stop
            while True:
                try:
                    chunk = self._mic_queue.get_nowait()
                    out_chunk = (
                        _downmix_int16_to_mono(chunk, mic_dev.channels)
                        if self._config.record_mono
                        else chunk
                    )
                    mic_wav.writeframes(out_chunk)
                    self._emit_pcm_chunk(
                        "ME",
                        _downmix_int16_to_mono(chunk, mic_dev.channels)
                        if not self._config.record_mono
                        else out_chunk,
                        mic_dev.sample_rate,
                    )
                    self._mic_frames_written += len(chunk) // mic_bytes_per_frame
                except queue.Empty:
                    break

            while True:
                try:
                    chunk = self._loopback_queue.get_nowait()
                    out_chunk = (
                        _downmix_int16_to_mono(chunk, loop_dev.channels)
                        if self._config.record_mono
                        else chunk
                    )
                    loop_wav.writeframes(out_chunk)
                    self._emit_pcm_chunk(
                        "SYSTEM AUDIO",
                        _downmix_int16_to_mono(chunk, loop_dev.channels)
                        if not self._config.record_mono
                        else out_chunk,
                        loop_dev.sample_rate,
                    )
                    self._loopback_frames_written += len(chunk) // loop_bytes_per_frame
                except queue.Empty:
                    break

            # Pad trailing loopback silence to match total elapsed duration
            total_elapsed = max(0.0, time.monotonic() - self._start_mono)
            self._pad_loopback_silence_if_needed(loop_wav, loop_dev, loop_out_channels, total_elapsed)

        except Exception as exc:
            error_reason = f"Audio writer failure: {exc}"
            self._device_warnings.append(error_reason)
            self._stopped_due_to_error = True
            self._stop_event.set()
        finally:
            try:
                mic_wav.close()
            except Exception:
                pass
            try:
                loop_wav.close()
            except Exception:
                pass

            ended_at = datetime.now(UTC)
            with self._lock:
                self._cleanup_streams_locked()
                self._recording = False
                self._mic_level = 0.0
                self._loopback_level = 0.0
                self._result = self._build_result(ended_at)

            if error_reason is not None and self._on_error_callback is not None:
                try:
                    self._on_error_callback(error_reason)
                except Exception:
                    pass

    def _check_stream_health(self, now_mono: float) -> str | None:
        try:
            if self._mic_stream is not None and not self._mic_stream.is_active():
                return f"Microphone stream stopped unexpectedly ({self._mic_device.name if self._mic_device else 'unknown'})."
        except Exception as exc:
            return f"Microphone stream error: {exc}"

        try:
            if self._loopback_stream is not None and not self._loopback_stream.is_active():
                return f"System audio loopback stream stopped unexpectedly ({self._loopback_device.name if self._loopback_device else 'unknown'})."
        except Exception as exc:
            return f"System audio loopback error: {exc}"

        mic_stall = now_mono - self._last_mic_chunk_mono
        if mic_stall > self._config.mic_disconnect_timeout_sec:
            return (
                f"Microphone '{self._mic_device.name if self._mic_device else 'unknown'}' "
                f"stopped delivering audio for {mic_stall:.1f}s (device disconnected or muted at driver)."
            )
        return None

    def _cleanup_streams_locked(self) -> None:
        for stream in (self._mic_stream, self._loopback_stream):
            if stream is not None:
                try:
                    if stream.is_active():
                        stream.stop_stream()
                except Exception:
                    pass
                try:
                    stream.close()
                except Exception:
                    pass
        self._mic_stream = None
        self._loopback_stream = None
        if self._pa is not None:
            try:
                self._pa.terminate()
            except Exception:
                pass
            self._pa = None

    def _build_result(self, ended_at: datetime) -> RecordingResult:
        assert self._session_dir is not None
        assert self._mic_wav_path is not None
        assert self._system_wav_path is not None
        assert self._mic_device is not None
        assert self._loopback_device is not None
        assert self._started_at is not None

        duration = max(0.0, (ended_at - self._started_at).total_seconds())
        return RecordingResult(
            session_dir=self._session_dir,
            mic_wav_path=self._mic_wav_path,
            system_wav_path=self._system_wav_path,
            started_at=self._started_at,
            ended_at=ended_at,
            duration_seconds=round(duration, 3),
            mic_device_name=self._mic_device.name,
            loopback_device_name=self._loopback_device.name,
            mic_sample_rate=self._mic_device.sample_rate,
            loopback_sample_rate=self._loopback_device.sample_rate,
            mic_channels=1 if self._config.record_mono else self._mic_device.channels,
            loopback_channels=1 if self._config.record_mono else self._loopback_device.channels,
            mic_frames_written=self._mic_frames_written,
            loopback_frames_written=self._loopback_frames_written,
            mic_dropped_chunks=self._mic_dropped_chunks,
            loopback_dropped_chunks=self._loopback_dropped_chunks,
            device_warnings=list(self._device_warnings),
            stopped_due_to_error=self._stopped_due_to_error,
        )
