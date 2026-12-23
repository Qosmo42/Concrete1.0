"""Fixed-capacity thread-safe circular buffer for 16 kHz mono PCM16 audio.

Pre-allocates a single NumPy array so memory usage stays constant regardless of
how long a call runs.
"""

from __future__ import annotations

import threading

import numpy as np
import numpy.typing as npt


class AudioRingBuffer:
    """Bounded circular audio buffer retaining the most recent ``capacity_samples``."""

    def __init__(self, capacity_samples: int) -> None:
        if capacity_samples <= 0:
            raise ValueError("capacity_samples must be positive")
        self._capacity = int(capacity_samples)
        self._buffer = np.zeros(self._capacity, dtype=np.int16)
        self._write_pos = 0
        self._size = 0
        self._lock = threading.Lock()

    @property
    def capacity(self) -> int:
        """Maximum number of samples held by this ring buffer."""
        return self._capacity

    def __len__(self) -> int:
        """Current number of valid samples stored (up to ``capacity``)."""
        with self._lock:
            return self._size

    def append(self, samples: npt.NDArray[np.int16]) -> None:
        """Write new mono ``int16`` samples, overwriting the oldest samples when full."""
        arr = np.asarray(samples, dtype=np.int16).ravel()
        count = arr.size
        if count == 0:
            return

        with self._lock:
            if count >= self._capacity:
                self._buffer[:] = arr[-self._capacity :]
                self._write_pos = 0
                self._size = self._capacity
                return

            first_part = min(count, self._capacity - self._write_pos)
            self._buffer[self._write_pos : self._write_pos + first_part] = arr[
                :first_part
            ]
            remaining = count - first_part
            if remaining > 0:
                self._buffer[:remaining] = arr[first_part:]

            self._write_pos = (self._write_pos + count) % self._capacity
            self._size = min(self._capacity, self._size + count)

    def read_last(self, num_samples: int) -> npt.NDArray[np.int16]:
        """Return up to ``num_samples`` most recent samples in chronological order."""
        if num_samples <= 0:
            return np.empty(0, dtype=np.int16)

        with self._lock:
            take = min(num_samples, self._size)
            if take == 0:
                return np.empty(0, dtype=np.int16)

            start = (self._write_pos - take) % self._capacity
            if start + take <= self._capacity:
                return self._buffer[start : start + take].copy()

            first_part = self._capacity - start
            return np.concatenate(
                (self._buffer[start:], self._buffer[: take - first_part])
            )

    def clear(self) -> None:
        """Discard all buffered samples without releasing the underlying array."""
        with self._lock:
            self._buffer.fill(0)
            self._write_pos = 0
            self._size = 0
