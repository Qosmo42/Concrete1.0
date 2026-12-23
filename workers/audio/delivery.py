"""Voice colours and note-local dynamics and pitch for VOICEVOX."""

from math import pi, sin, tau


# Broad tone controls (dB). Keep the sibilant band restrained even on bright voices.
BANDS = (0, 250, 600, 1100, 2200, 3800, 6500, 12000)
TONE = {
    6000: (-1, -1, -1, 0, 2, 1, 1, 0),  # Ritsu: clear lead
    3003: (-3, -3, -2, 2, 3, 0, -2, -2),  # Zundamon: light, forward
    3002: (2, 2, 3, -1, -2, -2, -1, -1),  # Metan: velvet
    3013: (1, 1, -2, -2, 1, 2, 0, -1),  # Ryusei: bass with clear diction
    3008: (-1, -1, 1, 3, -1, -2, -1, 0),  # Tsumugi: rounded midrange
    3010: (0, 0, -2, -3, -1, 2, 3, 1),  # Hau: airy
    3011: (-3, -3, 1, 2, 3, 1, -1, -2),  # Takehiro: resonant baritone
    3012: (-2, -2, 2, -2, 1, 2, -2, -3),  # Kotaro: glassy
}

# Mid-note swell and attack-to-release contrast, in dB.
EXPRESSION = {
    6000: (0.5, 0),
    3003: (0, 2.4),
    3002: (2.2, -0.5),
    3013: (1.5, -1.1),
    3008: (1, -1.8),
    3010: (-1.4, 1.8),
    3011: (0.5, 1.2),
    3012: (0, 0),
}


def dynamics(frames: int, style: int, expression: int = 50) -> list[float]:
    # Return to unity at both edges. Avoid pumping on fast runs of short notes.
    if frames < 3:
        return [1.0] * frames
    swell, accent = EXPRESSION[style]
    # The upper half adds an accent even to the straight, robotic voice.
    depth = min(1.0, frames / 22) * min(1, expression / 50)
    accent += max(0, expression - 50) * 0.035
    gains = []
    for i in range(frames):
        t = i / (frames - 1)
        db = swell * sin(pi * t) ** 2 + accent * sin(tau * t)
        gains.append(10 ** (depth * db / 20))
    return gains


def delivery(
    pitch: list[float],
    style: int,
    target: float,
    *,
    vibrato: int | None = None,
    tuning: int | None = None,
    expression: int = 50,
) -> list[float]:
    # Tuning tightens the natural pitch BEFORE applying deliberate bends/vibrato.
    if tuning is None:
        tuning = 100 if style == 3012 else 84
    if vibrato is None:
        vibrato = {3002: 75, 3013: 70, 3010: 25}.get(style, 0)
    rate = {3013: 4.6, 3010: 6.1}.get(style, 5.4)
    lock = max(0.0, (tuning - 84) / 16)
    result = []
    voiced = 0
    for hz in pitch:
        if hz <= 0:
            result.append(0.0)
            continue
        time = voiced * 256 / 24000
        voiced += 1
        hold = min(1.0, max(0.0, (time - 0.08) / 0.14))
        shift = -12 if style in (3013, 3011) else 0
        bend = 0.0
        if style == 3003:
            bend = 1.1 * max(0, 1 - time / 0.075)
        elif style == 3008:
            bend = -1.7 * max(0, 1 - time / 0.10)
        elif style == 3010:
            bend = -min(0.28, 0.6 * time)
        shift += bend * expression / 50 + vibrato * 0.006 * hold * sin(
            tau * rate * time
        )
        result.append((hz + lock * (target - hz)) * 2 ** (shift / 12))
    return result
