"""Collect cutoffs for each projection from the output of ./muse DEVICE profile."""

import sys
from collections import defaultdict

timings = defaultdict(list)
for line in sys.stdin:
    cols = line.split()
    if len(cols) == 5 and all(c.isdigit() for c in cols[:3]):
        n, k, rows = map(int, cols[:3])
        marlin, cutlass = map(float, cols[3:])
        if (n, k) in {(39936, 6656), (6656, 19968)}:
            timings[n, k].append((rows, marlin, cutlass))
if len(timings) != 2 or any(
    {m for m, _, _ in values} != {1, 8, 16, 32, 64, 128, 256, 512, 2048, 4096}
    for values in timings.values()
):
    raise SystemExit("Incomplete profile. Capture both shapes at all ten sizes.")
scores = {}
for limit in (32, 64, 128, 256, 512):
    # Equal weight per shape and size. Normalize against the faster path.
    loss = [
        (a if m <= limit else b) / min(a, b)
        for shape in timings.values()
        for m, a, b in shape
    ]
    scores[limit] = sum(loss) / len(loss)
    print(limit, "mean relative runtime", round(scores[limit], 4))
print("Candidate MARLIN_MAX_ROWS=" + str(min(scores, key=scores.get)))
print("Verify generation quality and end-to-end timings before adopting it.")
