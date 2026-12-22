#!/usr/bin/env python3
"""First-to-Pass Even-Square Sum.

Reads the single ``<id>.in`` file from the input directory
(``MAKEFUN_INPUT_DIR`` or ``/input``), containing one line of
space-separated decimal integers (1 to 500,000 of them, each up to
1,000 digits, possibly negative), and writes the sum of the squares
of the even integers as one decimal line to ``<id>.out`` in the
output directory (``MAKEFUN_OUTPUT_DIR`` or ``/output``).

Parity is decided from the last decimal digit of each token, so odd
integers -- however large -- are skipped without ever converting
them.  Even integers are converted with Python's exact ``int`` and
squared exactly; no floating point is involved anywhere.

When no input directory/file is present (local use), the line is
read from standard input and the answer printed to standard output.
"""

import os
import sys


def even_square_sum(data: bytes) -> int:
    """Sum of squares of the even integers in whitespace-split bytes."""
    total = 0
    # bytes.split() also tolerates a missing final LF / extra whitespace.
    for token in data.split():
        # Last byte is the final decimal digit; even iff it is one of
        # 0, 2, 4, 6, 8 (byte values 48, 50, 52, 54, 56).  This works
        # for negatives too: the sign is at the front, never the end.
        if token[-1] & 1 == 0:
            value = int(token)
            total += value * value
    return total


def main() -> int:
    input_dir = os.environ.get("MAKEFUN_INPUT_DIR") or "/input"
    output_dir = os.environ.get("MAKEFUN_OUTPUT_DIR") or "/output"

    names = []
    if os.path.isdir(input_dir):
        names = sorted(
            name for name in os.listdir(input_dir) if name.endswith(".in")
        )

    if not names:
        # Local mode: read stdin, print the answer.
        data = sys.stdin.buffer.read()
        sys.stdout.write(f"{even_square_sum(data)}\n")
        return 0

    os.makedirs(output_dir, exist_ok=True)
    for name in names:
        with open(os.path.join(input_dir, name), "rb") as handle:
            data = handle.read()
        answer = even_square_sum(data)
        out_name = name[: -len(".in")] + ".out"
        with open(os.path.join(output_dir, out_name), "w") as handle:
            handle.write(f"{answer}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
