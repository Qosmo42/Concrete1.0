"""Optional local WAV audio recorder (disabled by default).

Audio is never saved to disk unless the user explicitly enables recording in
Settings and acknowledges the all-party consent warning.
"""

from __future__ import annotations

import contextlib
import logging
import threading
import wave
from pathlib import Path

from occi.events import AudioFrame, Speaker

_LOGGER = logging.getLogger("occi.audio.recorder")


class SessionAudioRecorder:
    """Writes optional per-speaker 16 kHz mono WAV files for a single session."""

    def __init__(self, output_dir: Path, sample_rate: int = 16000) -> None:
        self._output_dir = output_dir
        self._sample_rate = sample_rate
        self._lock = threading.Lock()
        self._files: dict[Speaker, wave.Wave_write] = {}
        self._stack = contextlib.ExitStack()
        self._closed = False

    def start(self) -> None:
        """Open ``you.wav`` and ``other.wav`` inside the session recording folder."""
        self._output_dir.mkdir(parents=True, exist_ok=True)
        with self._lock:
            self._closed = False
            self._stack = contextlib.ExitStack()
            for speaker in ("you", "other"):
                wav_path = self._output_dir / f"{speaker}.wav"
                # Managed via ExitStack and closed deterministically in close().
                raw_wav = wave.open(str(wav_path), "wb")  # noqa: SIM115
                wf = self._stack.enter_context(raw_wav)
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(self._sample_rate)
                self._files[speaker] = wf
        _LOGGER.info("Optional session WAV recording started in %s", self._output_dir)

    def write_frame(self, frame: AudioFrame) -> None:
        """Append one 16 kHz mono PCM16 frame to the speaker's WAV file."""
        with self._lock:
            if self._closed:
                return
            wf = self._files.get(frame.speaker)
            if wf is not None:
                wf.writeframes(frame.pcm16.tobytes())

    def close(self) -> None:
        """Flush and close open WAV handles safely."""
        with self._lock:
            self._closed = True
            with contextlib.suppress(Exception):
                self._stack.close()
            self._files.clear()
