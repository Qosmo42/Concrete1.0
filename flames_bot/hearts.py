"""The ten-colour heart cycle, as emojis (for text) and as RGB (for the animated GIFs)."""
from __future__ import annotations

import time
from typing import List, Tuple

# order requested: red, orange, yellow, green, blue, purple, pink, white, brown, light blue
EMOJIS: List[str] = ["❤️", "🧡", "💛", "💚", "💙", "💜", "🩷", "🤍", "🤎", "🩵"]
RGB: List[Tuple[int, int, int]] = [
    (233, 48, 66), (255, 140, 40), (255, 212, 50), (56, 200, 112), (62, 124, 242),
    (152, 92, 222), (255, 118, 170), (250, 250, 255), (150, 96, 66), (120, 216, 246),
]
N = len(EMOJIS)


def heart(i: int) -> str:
    return EMOJIS[i % N]


def heart_now(step: float = 1.2) -> str:
    """A heart whose colour depends on the current time, so successive screens differ."""
    return heart(int(time.time() / step))


def row(start: int = 0, count: int = N) -> str:
    """A rainbow row of hearts starting at `start`, e.g. a decorative divider."""
    return "".join(heart(start + k) for k in range(count))


def color_at(phase: float) -> Tuple[int, int, int]:
    """Smoothly interpolated colour for a phase in [0, N); phase N wraps to phase 0 (seamless loop)."""
    phase %= N
    i = int(phase)
    f = phase - i
    f = f * f * (3 - 2 * f)  # smoothstep: gentle ease in/out, no abrupt changes
    a, b = RGB[i], RGB[(i + 1) % N]
    return tuple(round(a[k] + (b[k] - a[k]) * f) for k in range(3))  # type: ignore[return-value]


def bar(fraction: float, width: int = 10) -> str:
    fraction = max(0.0, min(1.0, fraction))
    filled = round(fraction * width)
    return "▰" * filled + "▱" * (width - filled)


BEAT = ["💓", "💗", "💖", "💘"]


def love_bar(fraction: float, width: int = 10) -> str:
    """Progress made of hearts: filled hearts are red/pink, the rest are white, the leading one beats."""
    fraction = max(0.0, min(1.0, fraction))
    filled = round(fraction * width)
    return "❤️" * filled + "🤍" * (width - filled)


def closing_in(step: int, steps: int, gap: int = 5) -> str:
    """Two hearts drawing closer as the loading progresses: 💗 · · · · 💗  ->  💞 when they meet."""
    left = max(0, round(gap * (1 - (step + 1) / steps)))
    return "💞" if left == 0 else "💗" + " ·" * left + " 💗"
