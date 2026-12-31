"""Content-defined chunking (LBFS-style, 3.3.3) with a Gear rolling hash.

Boundaries depend only on the content of the previous 64 bytes, so an insertion
or deletion changes only the chunks near the edit and everything else still
deduplicates. Cut points use FastCDC-style normalised masks: stricter before the
average size, looser after it. Min / average / max default to 1 / 4 / 16 MiB.

A NumPy implementation (vectorised) and a pure-Python fallback are
provided; both give identical boundaries (verified in tests).
"""

from __future__ import annotations

import random
from collections.abc import Iterator
from typing import BinaryIO

from .constants import CHUNK_AVG, CHUNK_MAX, CHUNK_MIN

try:  # pragma: no cover - import guard
    import numpy as np
except Exception:  # pragma: no cover
    np = None

M64 = (1 << 64) - 1
_rng = random.Random(0xC0FFEE_D15A57E2)  # fixed seed: stable boundaries forever
GEAR = [_rng.getrandbits(64) for _ in range(256)]
_GEAR_NP = np.array(GEAR, dtype=np.uint64) if np is not None else None
WINDOW = 64
BLOCK = 1 << 19  # 512 KiB scan block for the NumPy path


class Chunker:
    def __init__(
        self,
        min_size: int = CHUNK_MIN,
        avg_size: int = CHUNK_AVG,
        max_size: int = CHUNK_MAX,
        use_numpy: bool | None = None,
    ):
        if avg_size & (avg_size - 1):
            raise ValueError("average chunk size must be a power of two")
        if not (WINDOW <= min_size < avg_size < max_size):
            raise ValueError("need 64 <= min < avg < max")
        self.min, self.avg, self.max = min_size, avg_size, max_size
        bits = avg_size.bit_length() - 1
        self.mask_s = ((1 << (bits + 2)) - 1) << (64 - (bits + 2))  # stricter (< avg)
        self.mask_l = ((1 << (bits - 2)) - 1) << (64 - (bits - 2))  # looser  (>= avg)
        self.use_numpy = (np is not None) if use_numpy is None else (use_numpy and np is not None)

    # ----------------------------------------------------------- hash arrays
    @staticmethod
    def _hash_region(data, a: int, b: int):
        """h[i] for i in [a, b): sum_{k<64} GEAR[data[i-k]] << k (mod 2^64).

        Uses window doubling (6 vectorised passes). Requires a >= 63.
        """
        arr = np.frombuffer(data, dtype=np.uint8, count=b - (a - (WINDOW - 1)), offset=a - (WINDOW - 1))
        h = _GEAR_NP[arr]
        w = 1
        while w < WINDOW:
            shifted = np.zeros_like(h)
            shifted[w:] = h[:-w] << np.uint64(w)
            h = h + shifted
            w *= 2
        return h[WINDOW - 1 :]

    def _cut_numpy(self, data, start: int, limit: int) -> int:
        """Return exclusive end offset of the chunk starting at ``start``."""
        if limit - start <= self.min:
            return limit
        lo = start + self.min
        mid = min(start + self.avg, limit)
        hi = min(start + self.max, limit)
        # candidate cut ends i+1 for byte index i: [lo-1, mid-1) uses mask_s, [mid-1, hi-1) mask_l.
        # Scan in blocks so that only about one chunk's worth of bytes is hashed.
        for a0, b0, mask in (
            (lo - 1, mid - 1, self.mask_s),
            (max(mid - 1, lo - 1), hi - 1, self.mask_l),
        ):
            m = np.uint64(mask)
            a = a0
            while a < b0:
                b = min(a + BLOCK, b0)
                idx = np.flatnonzero((self._hash_region(data, a, b) & m) == 0)
                if idx.size:
                    return a + int(idx[0]) + 1
                a = b
        return hi

    def _cut_python(self, buf: bytes, start: int, limit: int) -> int:
        if limit - start <= self.min:
            return limit
        lo = start + self.min
        mid = min(start + self.avg, limit)
        hi = min(start + self.max, limit)
        # state after consuming bytes [lo-64, lo-1) so that processing byte lo-1 yields h[lo-1]
        h = 0
        for b in buf[max(start, lo - 1 - (WINDOW - 1)) : lo - 1]:
            h = ((h << 1) + GEAR[b]) & M64
        ms, ml = self.mask_s, self.mask_l
        i = lo - 1
        while i < mid - 1:
            h = ((h << 1) + GEAR[buf[i]]) & M64
            if not h & ms:
                return i + 1
            i += 1
        while i < hi - 1:
            h = ((h << 1) + GEAR[buf[i]]) & M64
            if not h & ml:
                return i + 1
            i += 1
        return hi

    # ----------------------------------------------------------------- public
    def split_bytes(self, data: bytes) -> list[bytes]:
        out, pos, n = [], 0, len(data)
        while pos < n:
            end = self._cut_numpy(data, pos, n) if self.use_numpy else self._cut_python(data, pos, n)
            out.append(data[pos:end])
            pos = end
        return out

    def stream(self, f: BinaryIO, buffer_chunks: int = 2) -> Iterator[bytes]:
        """Yield chunks from a binary stream using bounded memory."""
        buf = bytearray()
        eof = False
        want = self.max * buffer_chunks
        while True:
            while not eof and len(buf) < want:
                block = f.read(max(self.max, 1 << 20))
                if not block:
                    eof = True
                else:
                    buf += block
            if not buf:
                return
            data = bytes(buf)
            n = len(data)
            pos = 0
            while pos < n and (eof or n - pos >= self.max):
                end = self._cut_numpy(data, pos, n) if self.use_numpy else self._cut_python(data, pos, n)
                yield data[pos:end]
                pos = end
            del buf[:pos]
            if eof and not buf:
                return
