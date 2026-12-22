#!/usr/bin/env python3
"""The Backup Chain — one-line out-of-office auto-reply entry.

Writes a single out-of-office line (200 characters or fewer) to
/output/entry.txt for the make.fun judge.
"""

import os

LINE = (
    "I'm out of office until Monday. For urgent matters, contact my "
    "backup; for emergencies, contact his backup; we've formed a chain "
    "so nobody has to feel responsible."
)


def main() -> None:
    # Gate: UTF-8 text of 1-200 characters, a single line.
    assert 1 <= len(LINE) <= 200 and "\n" not in LINE
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(LINE + "\n")
    print(LINE)


if __name__ == "__main__":
    main()
