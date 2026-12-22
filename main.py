#!/usr/bin/env python3
"""First-to-Pass Even-Square Sum.

Reads the single ``<id>.in`` file in ``/input`` (one line of
space-separated integers, possibly negative, zero, or up to 1000 digits)
and writes the sum of the squares of the even integers to
``/output/<id>.out`` as one decimal line.

Parity is decided by the last digit, so ``int()`` is only called for even
tokens; Python's exact integers handle the huge values.
"""

import sys
from pathlib import Path

INPUT_DIR = Path("/input")
OUTPUT_DIR = Path("/output")


def main() -> int:
    if not INPUT_DIR.is_dir():
        print(f"input directory not found: {INPUT_DIR}", file=sys.stderr)
        return 1
    inputs = sorted(INPUT_DIR.glob("*.in"))
    if not inputs:
        print(f"no .in file in {INPUT_DIR}", file=sys.stderr)
        return 1

    total = 0
    squares: dict[bytes, int] = {}
    for token in inputs[0].read_bytes().split():
        # Last byte is the last digit; even digits are 0,2,4,6,8.
        if token[-1:] in b"02468":
            # Cache squares: some tests repeat a few values many times.
            square = squares.get(token)
            if square is None:
                value = int(token)
                square = value * value
                squares[token] = square
            total += square

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUTPUT_DIR / (inputs[0].stem + ".out")
    out_path.write_text(f"{total}\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
