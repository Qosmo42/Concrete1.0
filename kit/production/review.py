"""Diagnostic comparison. Frame statistics are hints, never a perceptual pass score."""

import numpy as np


def compare(a, b):
    def measure(s):
        t, motion, light, x, y = np.asarray(s["timeline"]).T
        rise = np.maximum(0, light - np.quantile(light, 0.12))
        highlight = rise / max(rise.max(), 0.001)
        envelope = 0.72 * highlight + 0.28 * motion / max(motion.max(), 0.001)
        duration = s["window"][1] - s["window"][0]
        peak = int(np.argmax(envelope))
        copy = np.interp(np.linspace(0, 1, 151), (t - t[0]) / duration, envelope)
        return copy, dict(
            peak=round(float(t[peak] - t[0]), 3),
            duration=round(duration, 3),
            peakBrightArea=round(float(light.max()), 4),
            focusAtPeak=[float(x[peak]), float(y[peak])],
            activeFraction=round(float(np.mean(envelope > 0.2)), 3),
        )

    pa, ra = measure(a)
    pb, rb = measure(b)
    shifts = {j: float(np.mean(abs(pa[22:-22] - pb[22 + j : 129 + j]))) for j in range(-20, 21)}
    offset = min(shifts, key=shifts.get)
    adv = []
    if abs(offset) > 2:
        adv.append(
            "Check for edits and camera changes, then "
            + ("advance" if offset > 0 else "delay")
            + " the main beats by about %.3f s" % (abs(offset) * rb["duration"] / 150)
        )
    if rb["peakBrightArea"] > ra["peakBrightArea"] * 1.65 + 0.03:
        adv.append("Inspect clipping and merged silhouettes. Reduce secondary glow first.")
    if rb["peakBrightArea"] < ra["peakBrightArea"] * 0.51:
        adv.append("Check camera distance, highlight size and missing secondary passes.")
    if rb["activeFraction"] < ra["activeFraction"] * 0.67:
        adv.append("Check gaps between release, travel, impact and fallout.")
    return dict(
        reference=ra,
        render=rb,
        normalizedEnvelopeDifference=round(shifts[0], 4),
        candidateOffsetFramesAt30=round(offset * rb["duration"] / 5),
        review=adv,
        limitation="Camera, background, edits and UI affect every metric. Inspect images and playback before revising.",
    )
