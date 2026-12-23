"""Dual-stream audio capture (microphone + WASAPI loopback) with recovery.

Each stream runs on its own background thread, resamples to 16 kHz mono PCM16,
maintains a bounded 10-second ring buffer, handles WASAPI loopback silence gaps
without hanging, and automatically reconnects if a device is unplugged.
"""

from __future__ import annotations

import contextlib
import ctypes
import logging
import queue
import sys
import threading
import time
from collections.abc import Callable
from typing import Any

import numpy as np
import numpy.typing as npt
import pyaudiowpatch as pyaudio

from occi.audio.devices import (
    AudioDeviceInfo,
    resolve_input_device,
    resolve_loopback_device,
)
from occi.audio.echo_check import EchoDetector
from occi.audio.frontend import AudioFrontend
from occi.audio.resample import (
    AudioResampler,
    compute_rms_and_peak,
    downmix_to_mono,
    float_to_pcm16,
)
from occi.audio.ring_buffer import AudioRingBuffer
from occi.config import AsrFrontendConfig, AudioConfig
from occi.events import (
    AudioFrame,
    AudioLevelUpdate,
    EchoWarningEvent,
    Speaker,
    StreamHealthEvent,
)

_LOGGER = logging.getLogger("occi.audio.capture")
_PA_LIFECYCLE_LOCK = threading.Lock()


class _DeviceRescanRequested(Exception):
    """Internal signal that sibling stream asked PortAudio to re-enumerate devices."""


class _SharedPyAudio:
    """Reference-counted shared PyAudio instance with hot-plug refresh support.

    PortAudio on Windows maintains process-global host-API state, so calling
    ``terminate()`` from one worker while another worker holds an active stream
    can trigger ``-9999 Unanticipated host error``. At the same time, PortAudio
    only refreshes newly plugged/unplugged USB or headset endpoints on
    re-initialization, so a disconnected stream can request a clean coordinated
    epoch bump once every few seconds.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._pa: pyaudio.PyAudio | None = None
        self._refcount = 0
        self._epoch = 0
        self._target_epoch = 0
        self._last_refresh_req_s = 0.0

    def acquire(self) -> tuple[pyaudio.PyAudio, int]:
        with self._lock:
            if self._pa is None:
                self._pa = pyaudio.PyAudio()
                self._epoch = self._target_epoch
            self._refcount += 1
            return self._pa, self._epoch

    def request_refresh(self, min_interval_s: float = 2.0) -> None:
        """Schedule a clean PortAudio re-init so newly plugged devices become visible."""
        now = time.monotonic()
        with self._lock:
            if (now - self._last_refresh_req_s) >= min_interval_s:
                self._target_epoch += 1
                self._last_refresh_req_s = now

    def needs_reopen(self, worker_epoch: int) -> bool:
        """Return True if another stream requested a device-list refresh."""
        with self._lock:
            return self._target_epoch != worker_epoch

    def release(self) -> None:
        with self._lock:
            if self._refcount > 0:
                self._refcount -= 1
            if self._refcount == 0 and self._pa is not None:
                with contextlib.suppress(Exception):
                    self._pa.terminate()
                self._pa = None


_SHARED_PA = _SharedPyAudio()


@contextlib.contextmanager
def _com_mta_context():
    """Initialize Windows COM in multithreaded mode (MTA) for this worker thread.

    PortAudio's WASAPI backend binds COM interfaces to the initializing thread's
    apartment; without COINIT_MULTITHREADED, opening streams from a second
    worker thread fails with ``-9999 Unanticipated host error``.
    """
    hr = -1
    if sys.platform == "win32":
        with contextlib.suppress(Exception):
            hr = int(ctypes.windll.ole32.CoInitializeEx(None, 0))
    try:
        yield
    finally:
        if sys.platform == "win32" and hr in (0, 1):
            with contextlib.suppress(Exception):
                ctypes.windll.ole32.CoUninitialize()


def put_drop_oldest(
    target_queue: queue.Queue[Any],
    item: Any,
    logger: logging.Logger,
    label: str,
    last_warn_time: list[float] | None = None,
) -> bool:
    """Insert ``item`` into a bounded queue, dropping the oldest entry if full.

    Returns True if an item had to be dropped. Never blocks the producer thread.
    """
    try:
        target_queue.put_nowait(item)
        return False
    except queue.Full:
        with contextlib.suppress(queue.Empty):
            target_queue.get_nowait()
        with contextlib.suppress(queue.Full):
            target_queue.put_nowait(item)
        now = time.monotonic()
        if last_warn_time is None or (now - last_warn_time[0]) >= 5.0:
            logger.warning("Bounded queue overflow on %s; dropped oldest item.", label)
            if last_warn_time is not None:
                last_warn_time[0] = now
        return True


class AudioStreamWorker:
    """Captures, resamples, and buffers a single audio stream in its own thread."""

    def __init__(
        self,
        speaker: Speaker,
        is_loopback: bool,
        preferred_device: str | None,
        sample_rate: int = 16000,
        chunk_samples: int = 512,
        ring_buffer_seconds: float = 10.0,
        frame_queue: queue.Queue[AudioFrame] | None = None,
        on_frame: Callable[[AudioFrame], None] | None = None,
        on_level: Callable[[AudioLevelUpdate], None] | None = None,
        on_health: Callable[[StreamHealthEvent], None] | None = None,
        echo_detector: EchoDetector | None = None,
        on_echo: Callable[[EchoWarningEvent], None] | None = None,
        frontend: AudioFrontend | None = None,
    ) -> None:
        self.speaker = speaker
        self.is_loopback = is_loopback
        self.preferred_device = preferred_device
        self.sample_rate = sample_rate
        self.chunk_samples = chunk_samples
        self.ring_buffer = AudioRingBuffer(int(sample_rate * ring_buffer_seconds))
        self.frame_queue = frame_queue
        self._on_frame = on_frame
        self._on_level = on_level
        self._on_health = on_health
        self._echo_detector = echo_detector
        self._on_echo = on_echo
        self._frontend = frontend

        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._raw_queue: queue.Queue[tuple[bytes, float]] = queue.Queue(maxsize=512)
        self._warn_ts = [0.0]
        self._label = "System audio" if is_loopback else "Microphone"
        self.loopback_idle_pad_delay_s = 0.200
        self.frames_emitted = 0
        self.synthetic_silence_frames = 0
        self.raw_queue_overflows = 0
        self.frame_queue_overflows = 0
        self.reconnect_count = 0
        self.connected_device_name: str | None = None

    def dropped_audio_count(self) -> int:
        """Return total dropped audio chunks/frames across raw and ASR queues."""
        return int(self.raw_queue_overflows + self.frame_queue_overflows)

    def set_preferred_device(self, device_name: str | None) -> None:
        """Update the preferred device name (takes effect on next start or reconnect)."""
        self.preferred_device = device_name

    def start(self) -> None:
        """Start the background capture thread if it is not already running."""
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._clear_raw_queue()
        self._thread = threading.Thread(
            target=self._run_loop,
            name=f"occi-audio-{self.speaker}",
            daemon=True,
        )
        self._thread.start()

    def stop(self, timeout: float = 2.0) -> None:
        """Signal the capture thread to stop and wait briefly for clean shutdown."""
        self._stop_event.set()
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=timeout)
        self._thread = None
        self._emit_level(0.0, 0.0, time.monotonic())
        self._emit_health("stopped", f"{self._label}: Stopped")

    def _clear_raw_queue(self) -> None:
        while True:
            try:
                self._raw_queue.get_nowait()
            except queue.Empty:
                break

    def _emit_health(self, state: Any, message: str) -> None:
        if self._on_health is not None:
            self._on_health(
                StreamHealthEvent(speaker=self.speaker, state=state, message=message)
            )

    def _emit_level(self, rms: float, peak: float, timestamp_s: float) -> None:
        if self._on_level is not None:
            self._on_level(
                AudioLevelUpdate(
                    speaker=self.speaker,
                    rms=rms,
                    peak=peak,
                    timestamp_s=timestamp_s,
                )
            )
        if self._echo_detector is not None:
            event = self._echo_detector.update(self.speaker, timestamp_s, rms)
            if event is not None and self._on_echo is not None:
                self._on_echo(event)

    def _emit_frame(
        self,
        pcm16: npt.NDArray[np.int16],
        timestamp_s: float,
        is_synthetic_silence: bool = False,
    ) -> None:
        if is_synthetic_silence:
            rms, peak = 0.0, 0.0
        else:
            rms, peak = compute_rms_and_peak(pcm16)

        self.ring_buffer.append(pcm16)
        self.frames_emitted += 1
        if is_synthetic_silence:
            self.synthetic_silence_frames += 1
        self._emit_level(rms, peak, timestamp_s)

        if self.frame_queue is not None or self._on_frame is not None:
            frame = AudioFrame(
                speaker=self.speaker,
                pcm16=pcm16,
                timestamp_s=timestamp_s,
                sample_rate=self.sample_rate,
                rms=rms,
                peak=peak,
                is_synthetic_silence=is_synthetic_silence,
            )
            if self._on_frame is not None:
                self._on_frame(frame)
            if self.frame_queue is not None and put_drop_oldest(
                self.frame_queue,
                frame,
                _LOGGER,
                f"frame_queue[{self.speaker}]",
                self._warn_ts,
            ):
                self.frame_queue_overflows += 1

    def _resolve_device(self, pa: pyaudio.PyAudio) -> AudioDeviceInfo | None:
        if self.is_loopback:
            return resolve_loopback_device(self.preferred_device, pa=pa)
        return resolve_input_device(self.preferred_device, pa=pa)

    def _run_loop(self) -> None:
        """Outer reconnect loop catching device disconnects without crashing."""
        with _com_mta_context():
            self._run_reconnect_loop()

    def _run_reconnect_loop(self) -> None:
        """Inner reconnect loop executed inside an MTA-initialized COM apartment."""
        backoff_s = 0.5
        while not self._stop_event.is_set():
            pa: pyaudio.PyAudio | None = None
            pa_epoch = 0
            stream: Any = None
            acquired = False
            skip_backoff = False
            try:
                self._emit_health("connecting", f"{self._label}: Connecting...")
                with _PA_LIFECYCLE_LOCK:
                    pa, pa_epoch = _SHARED_PA.acquire()
                    acquired = True
                    device = self._resolve_device(pa)

                if device is None:
                    self._emit_health(
                        "reconnecting",
                        f"{self._label} not found, retrying...",
                    )
                    # Request PortAudio re-enumeration so newly plugged mics appear.
                    _SHARED_PA.request_refresh(min_interval_s=3.0)
                else:
                    channels = (
                        max(1, device.max_input_channels)
                        if self.is_loopback
                        else max(1, min(2, device.max_input_channels))
                    )
                    in_rate = max(8000, device.default_sample_rate)

                    self._clear_raw_queue()
                    resampler = AudioResampler(
                        in_rate=in_rate,
                        out_rate=self.sample_rate,
                        in_channels=channels,
                    )

                    def _callback(
                        in_data: bytes | None,
                        _frame_count: int,
                        _time_info: dict[str, float],
                        _status_flags: int,
                    ) -> tuple[None, int]:
                        if in_data and put_drop_oldest(
                            self._raw_queue,
                            (in_data, time.monotonic()),
                            _LOGGER,
                            f"raw_queue[{self.speaker}]",
                            self._warn_ts,
                        ):
                            self.raw_queue_overflows += 1
                        return (None, pyaudio.paContinue)

                    with _PA_LIFECYCLE_LOCK:
                        stream = pa.open(
                            format=pyaudio.paInt16,
                            channels=channels,
                            rate=in_rate,
                            input=True,
                            input_device_index=device.index,
                            frames_per_buffer=pyaudio.paFramesPerBufferUnspecified,
                            stream_callback=_callback,
                        )
                        stream.start_stream()

                    backoff_s = 0.5
                    self.connected_device_name = device.name
                    self._emit_health("connected", f"{self._label}: {device.name}")
                    self._pump_stream(stream, resampler, pa_epoch)

            except _DeviceRescanRequested:
                skip_backoff = True
                _LOGGER.info(
                    "%s reopening cleanly to refresh PortAudio device list.",
                    self._label,
                )
            except Exception as exc:
                if not self._stop_event.is_set():
                    self.reconnect_count += 1
                    _SHARED_PA.request_refresh(min_interval_s=1.0)
                    _LOGGER.warning(
                        "%s capture error (%s); reconnecting.",
                        self._label,
                        exc,
                    )
                    self._emit_health(
                        "reconnecting",
                        f"{self._label} disconnected, reconnecting...",
                    )
            finally:
                self._close_stream(stream, release_shared=acquired)

            if not self._stop_event.is_set() and not skip_backoff:
                self._emit_level(0.0, 0.0, time.monotonic())
                self._stop_event.wait(backoff_s)
                backoff_s = min(5.0, backoff_s * 1.5)

    def _pump_stream(
        self, stream: Any, resampler: AudioResampler, pa_epoch: int
    ) -> None:
        """Read buffered callbacks, re-chunk to 512 samples, and handle silence gaps."""
        chunk_duration_s = self.chunk_samples / float(self.sample_rate)
        pending = np.empty(0, dtype=np.int16)
        last_audio_s = time.monotonic()
        last_health_check_s = last_audio_s
        last_silence_emit_s = last_audio_s
        received_first_audio = False
        silence_chunk = np.zeros(self.chunk_samples, dtype=np.int16)
        if self._frontend is not None:
            self._frontend.reset()

        while not self._stop_event.is_set():
            try:
                raw_bytes, ts = self._raw_queue.get(timeout=chunk_duration_s)
                received_first_audio = True
                last_audio_s = ts
                last_silence_emit_s = ts
                converted = self._convert_raw_bytes(raw_bytes, resampler)
                if converted.size > 0:
                    pending = (
                        converted
                        if pending.size == 0
                        else np.concatenate((pending, converted))
                    )
                    # Cap leftover sample buffer in case of unexpected stalls.
                    if pending.size > self.sample_rate:
                        pending = pending[-self.sample_rate :]

                    while pending.size >= self.chunk_samples:
                        chunk = pending[: self.chunk_samples]
                        pending = pending[self.chunk_samples :]
                        if self._frontend is not None:
                            chunk = self._frontend.process_16k(chunk)
                        self._emit_frame(chunk, ts, is_synthetic_silence=False)
            except queue.Empty as exc:
                now = time.monotonic()
                if self.is_loopback:
                    pending, last_silence_emit_s = self._handle_loopback_idle(
                        now=now,
                        last_audio_s=last_audio_s,
                        last_silence_emit_s=last_silence_emit_s,
                        pending=pending,
                        silence_chunk=silence_chunk,
                        chunk_duration_s=chunk_duration_s,
                    )
                else:
                    # Allow up to 6.0s before first callback for Bluetooth HFP SCO startup,
                    # then 2.5s once streaming so device unplugs recover promptly.
                    stall_limit_s = 2.5 if received_first_audio else 6.0
                    if (now - last_audio_s) > stall_limit_s:
                        raise OSError("Microphone input stalled") from exc
                    self._emit_level(0.0, 0.0, now)

            now = time.monotonic()
            if (now - last_health_check_s) >= 0.5:
                last_health_check_s = now
                if not stream.is_active():
                    raise OSError("Audio stream became inactive")
                if _SHARED_PA.needs_reopen(pa_epoch):
                    raise _DeviceRescanRequested()

    def _convert_raw_bytes(
        self,
        raw_bytes: bytes,
        resampler: AudioResampler,
    ) -> npt.NDArray[np.int16]:
        """Run optional pre-resample RNNoise (48 kHz mono) and resample to 16 kHz."""
        if (
            self._frontend is not None
            and self._frontend.denoise_enabled
            and resampler.in_rate == 48000
        ):
            raw_pcm = np.frombuffer(raw_bytes, dtype=np.int16)
            mono_in = float_to_pcm16(
                downmix_to_mono(raw_pcm, channels=resampler.in_channels)
            )
            denoised = self._frontend.process_pre_resample(mono_in, resampler.in_rate)
            return resampler.process_mono_pcm16(denoised)
        return resampler.process_bytes(raw_bytes)

    def _handle_loopback_idle(
        self,
        *,
        now: float,
        last_audio_s: float,
        last_silence_emit_s: float,
        pending: npt.NDArray[np.int16],
        silence_chunk: npt.NDArray[np.int16],
        chunk_duration_s: float,
    ) -> tuple[npt.NDArray[np.int16], float]:
        """Only flush/zero-pad loopback leftovers after >= 200 ms with no callback."""
        if (now - last_audio_s) < self.loopback_idle_pad_delay_s:
            return pending, last_silence_emit_s
        if pending.size > 0:
            padded = np.zeros(self.chunk_samples, dtype=np.int16)
            take = min(pending.size, self.chunk_samples)
            padded[:take] = pending[:take]
            pending = pending[take:]
            self._emit_frame(padded, now, is_synthetic_silence=False)
            return pending, now
        if (now - last_silence_emit_s) >= chunk_duration_s:
            self._emit_frame(silence_chunk, now, is_synthetic_silence=True)
            return pending, now
        return pending, last_silence_emit_s

    @staticmethod
    def _close_stream(stream: Any, release_shared: bool = False) -> None:
        with _PA_LIFECYCLE_LOCK:
            if stream is not None:
                with contextlib.suppress(Exception):
                    if stream.is_active():
                        stream.stop_stream()
                with contextlib.suppress(Exception):
                    stream.close()
            if release_shared:
                _SHARED_PA.release()


class DualAudioCaptureManager:
    """Coordinates simultaneous microphone ('you') and loopback ('other') capture."""

    def __init__(
        self,
        audio_config: AudioConfig,
        you_frame_queue: queue.Queue[AudioFrame] | None = None,
        other_frame_queue: queue.Queue[AudioFrame] | None = None,
        on_frame: Callable[[AudioFrame], None] | None = None,
        on_level: Callable[[AudioLevelUpdate], None] | None = None,
        on_health: Callable[[StreamHealthEvent], None] | None = None,
        on_echo: Callable[[EchoWarningEvent], None] | None = None,
        frontend_config: AsrFrontendConfig | None = None,
    ) -> None:
        self._config = audio_config
        self._echo_detector = echo_detector_inst = EchoDetector()
        self._running = False
        you_frontend = (
            AudioFrontend(
                speaker="you",
                sample_rate=audio_config.sample_rate,
                highpass_enabled=frontend_config.highpass_enabled,
                agc_enabled=frontend_config.agc_enabled,
                denoise_enabled=frontend_config.denoise,
            )
            if frontend_config is not None
            else None
        )
        other_frontend = (
            AudioFrontend(
                speaker="other",
                sample_rate=audio_config.sample_rate,
                highpass_enabled=frontend_config.highpass_enabled,
                agc_enabled=frontend_config.agc_enabled,
                denoise_enabled=frontend_config.denoise,
            )
            if frontend_config is not None
            else None
        )

        self.you_worker = AudioStreamWorker(
            speaker="you",
            is_loopback=False,
            preferred_device=audio_config.input_device,
            sample_rate=audio_config.sample_rate,
            chunk_samples=audio_config.chunk_samples,
            ring_buffer_seconds=audio_config.ring_buffer_seconds,
            frame_queue=you_frame_queue,
            on_frame=on_frame,
            on_level=on_level,
            on_health=on_health,
            echo_detector=echo_detector_inst,
            on_echo=on_echo,
            frontend=you_frontend,
        )
        self.other_worker = AudioStreamWorker(
            speaker="other",
            is_loopback=True,
            preferred_device=audio_config.output_device,
            sample_rate=audio_config.sample_rate,
            chunk_samples=audio_config.chunk_samples,
            ring_buffer_seconds=audio_config.ring_buffer_seconds,
            frame_queue=other_frame_queue,
            on_frame=on_frame,
            on_level=on_level,
            on_health=on_health,
            echo_detector=echo_detector_inst,
            on_echo=on_echo,
            frontend=other_frontend,
        )

    @property
    def is_running(self) -> bool:
        """Return True while capture threads are active."""
        return self._running

    def dropped_audio_count(self) -> int:
        """Return total dropped audio chunks/frames across both capture streams."""
        return (
            self.you_worker.dropped_audio_count()
            + self.other_worker.dropped_audio_count()
        )

    def set_devices(
        self,
        input_device: str | None,
        output_device: str | None,
    ) -> None:
        """Update selected mic and loopback devices (restarts capture if currently running)."""
        was_running = self._running
        if was_running:
            self.stop()
        self.you_worker.set_preferred_device(input_device)
        self.other_worker.set_preferred_device(output_device)
        if was_running:
            self.start()

    def start(self) -> None:
        """Start capturing both microphone and WASAPI loopback streams."""
        if self._running:
            return
        self._echo_detector.reset()
        self.you_worker.start()
        self.other_worker.start()
        self._running = True
        _LOGGER.info("Dual audio capture started.")

    def stop(self) -> None:
        """Stop both capture threads cleanly."""
        if not self._running:
            return
        self.you_worker.stop()
        self.other_worker.stop()
        self._echo_detector.reset()
        self._running = False
        _LOGGER.info("Dual audio capture stopped.")
