"""Estimate source ranges for a short reference edit using matching speech audio."""
import argparse
from pathlib import Path

import numpy as np

from media import samples

RATE = 4000


def matches(source, reference):
    # Normalized cross-correlation tolerates gain changes and recompression.
    if min(len(source), len(reference)) < RATE:
        raise ValueError("Both clips need at least one second of audio")
    n = 1 << (len(source) + RATE - 1).bit_length()
    spectrum = np.fft.rfft(source, n)
    energy = np.r_[0, np.cumsum(source.astype(float) ** 2)]
    power = np.maximum(energy[RATE:] - energy[:-RATE], 1e-12)
    for start in range(0, len(reference) - RATE + 1, RATE):
        chunk = reference[start:start + RATE]
        if np.max(np.abs(chunk)) < .001:
            continue
        corr = np.fft.irfft(spectrum * np.fft.rfft(chunk[::-1], n), n)[RATE - 1:len(source)]
        scores = corr / np.sqrt(power * np.dot(chunk, chunk))
        peak = int(scores.argmax())
        if scores[peak] >= .70:
            yield start / RATE, (peak - start) / RATE, float(scores[peak])


def ranges(hits):
    group = []
    for hit in hits:
        if group and (hit[0] - group[-1][0] > 3 or abs(hit[1] - group[-1][1]) > .06):
            if len(group) >= 2:
                yield group
            group = []
        group.append(hit)
    if len(group) >= 2:
        yield group


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Local candidate excerpt")
    parser.add_argument("reference", type=Path, help="Local reference edit at original speed")
    parser.add_argument("--offset", type=float, default=0, help="Candidate start on full video, in seconds")
    args = parser.parse_args()
    source, reference = samples(args.source, RATE), samples(args.reference, RATE)
    groups = list(ranges(matches(source, reference)))
    if not groups:
        raise SystemExit("No reliable match. Check source, language, speed and edit.")
    print("Matched windows only. Listen at each edge before cutting.")
    for group in groups:
        start, end = group[0][0], group[-1][0] + 1
        delta = args.offset + float(np.median([hit[1] for hit in group]))
        print(f"Reference {start:.1f}–{end:.1f}s → source {start+delta:.3f}–{end+delta:.3f}s "
              f"({len(group)} matches, median correlation {np.median([hit[2] for hit in group]):.2f})")


if __name__ == "__main__":
    main()
