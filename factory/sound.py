"""Original generated music for the story reels, made to be heard on a phone speaker (melody lives at 220-1800 Hz).

Eerie track: minor-key music-box/piano arpeggio, a mid pad, a ticking clock on every beat, a kick with a click
transient, and from 55% in, faster hats and a higher octave so the tension builds into the ending.
"""
import wave
import numpy as np

SR = 44100


def _note(f, dur, kind="pluck"):
    t = np.arange(int(dur * SR)) / SR
    if kind == "pluck":                       # piano / music box: bright harmonics, fast decay
        w = (np.sin(2 * np.pi * f * t) + 0.45 * np.sin(4 * np.pi * f * t) + 0.18 * np.sin(6 * np.pi * f * t + 0.3)
             + 0.25 * np.sin(2 * np.pi * f * 1.003 * t))
        env = np.exp(-t * 3.2) * np.minimum(1, t / 0.004)
    else:                                     # pad: soft detuned saw-ish chord tone
        w = sum(np.sin(2 * np.pi * f * d * k * t) / k for k in range(1, 6) for d in (0.996, 1.004))
        a = min(0.6, dur / 3)
        env = np.minimum(1, t / a) * np.minimum(1, (dur - t) / a)
    return w * env


def _add(buf, sig, at):
    i = int(at * SR)
    if i >= len(buf):
        return
    sig = sig[: len(buf) - i]
    buf[i:i + len(sig)] += sig


def eerie(path, dur, bpm=92, seed=1):
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    mel, pad, perc = np.zeros(n), np.zeros(n), np.zeros(n)
    beat = 60 / bpm
    hz = lambda m: 440 * 2 ** ((m - 69) / 12)
    prog = [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]]       # Am  F  Dm  E
    pattern = [0, 1, 2, 3, 2, 1, 2, 3]                                     # arpeggio over root,3rd,5th,octave
    bar = 4 * beat
    tick = np.exp(-np.arange(int(0.03 * SR)) / SR * 220) * rng.uniform(-1, 1, int(0.03 * SR))
    tick = np.convolve(tick, [1, -1], "same")                              # thin high click
    kt = np.arange(int(0.35 * SR)) / SR
    kick = np.sin(2 * np.pi * (50 + 90 * np.exp(-kt * 30)) * kt) * np.exp(-kt * 9)
    kick[: int(0.006 * SR)] += rng.uniform(-0.6, 0.6, int(0.006 * SR))     # click so phones hear it
    hat = rng.uniform(-1, 1, int(0.05 * SR)) * np.exp(-np.arange(int(0.05 * SR)) / SR * 90)
    hat = np.convolve(hat, [1, -1], "same")
    b = 0
    while b * bar < dur:
        t0 = b * bar
        ch = prog[b % 4]
        late = t0 > dur * 0.55
        for k in range(8):                                                  # eighth-note arpeggio
            notes = ch + [ch[0] + 12]
            m = notes[pattern[k] % 4] + 12 + (12 if late and k % 2 else 0)
            _add(mel, _note(hz(m), 1.2) * (0.5 if k % 2 else 0.7), t0 + k * beat / 2)
        for m in ch:
            _add(pad, _note(hz(m), bar + 0.4, "pad") * 0.10, t0)
        for k in range(4):
            _add(perc, tick * 0.5, t0 + k * beat)
            if k in (0, 2) and b >= 1:
                _add(perc, kick * 0.9, t0 + k * beat)
            if late:
                for h in range(4):
                    _add(perc, hat * 0.25, t0 + k * beat + h * beat / 4)
        b += 1
    mix = 0.55 * mel + pad + perc
    fade = np.minimum(1, np.minimum(np.arange(n) / SR / 1.0, (dur - np.arange(n) / SR) / 1.5))
    mix *= np.clip(fade, 0, 1)
    mix /= max(1e-6, np.abs(mix).max()) / 0.9
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((mix * 32767).astype("<i2").tobytes())


def _save(path, x, sr=SR):
    x = np.asarray(x, dtype=float)
    x /= max(1e-6, np.abs(x).max()) / 0.9
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((x * 32767).astype("<i2").tobytes())


def effect(kind, path, dur=2.0, seed=2):
    """Generated sound effects: knock, sting, gasp, steps. Returns path or None."""
    rng = np.random.default_rng(seed)
    if kind == "knock":                       # three hollow knocks on wood
        x = np.zeros(int(1.4 * SR))
        t = np.arange(int(0.18 * SR)) / SR
        k = (np.sin(2 * np.pi * 180 * t) + 0.6 * np.sin(2 * np.pi * 410 * t)) * np.exp(-t * 38)
        k[:200] += rng.uniform(-1, 1, 200) * 0.8
        for i, at in enumerate((0.0, 0.32, 0.64)):
            _add(x, k * (1 - 0.1 * i), at)
    elif kind == "sting":                     # dissonant piano cluster, low + high
        x = np.zeros(int(2.6 * SR))
        for m in (45, 46, 57, 58, 69, 70, 75):
            _add(x, _note(440 * 2 ** ((m - 69) / 12), 2.5) * (0.8 if m < 60 else 0.5), 0)
    elif kind == "gasp":                      # breathy inhale
        n = int(0.55 * SR)
        t = np.arange(n) / n
        x = rng.uniform(-1, 1, n)
        y = np.zeros(n)
        for i in range(1, n):                 # resonant band around 1-2 kHz
            y[i] = 0.82 * y[i - 1] + 0.18 * x[i]
        x = (x - y) * np.sin(np.pi * t) ** 0.6 * (0.4 + 0.6 * t)
    elif kind == "steps":                     # footsteps for the length of the shot
        x = np.zeros(int(dur * SR))
        t = np.arange(int(0.12 * SR)) / SR
        st = np.sin(2 * np.pi * 95 * t) * np.exp(-t * 45) + rng.uniform(-0.3, 0.3, len(t)) * np.exp(-t * 80)
        at = 0.05
        while at < dur - 0.1:
            _add(x, st * rng.uniform(0.7, 1.0), at)
            at += 0.36 + rng.uniform(-0.03, 0.03)
        x *= 0.6
    else:
        return None
    _save(path, x)
    return path
