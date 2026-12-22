"""What the Fridge Grumbles at 2 AM.

One line, at most 139 characters, a complaint from the
refrigerator at 2 AM, judged pairwise. The fridge is not angry
about being opened; it is angry about the ritual: the long
stare into the cold light, the hope that new food has appeared,
and the shredded cheese eaten straight over the sink and
called dinner. Specific beats generic "close the door" lines.

Writes entry.txt into MAKEFUN_OUTPUT_DIR (default "out").
Standard library only.
"""

import os
import sys
from pathlib import Path

LINE = (
    "2 AM again: you open me, stare like I owe you answers, "
    "then eat shredded cheese over the sink and call it dinner."
)
LIMIT = 139
BEATS = ("2 AM again", "owe you answers",
         "shredded cheese over the sink", "call it dinner")


def validate(text):
    if not text or text != text.strip():
        raise ValueError("one clean line, no padding")
    if any(ch in text for ch in ("\n", "\r", "\t")):
        raise ValueError("exactly one line")
    if len(text) > LIMIT:
        raise ValueError(f"over the {LIMIT}-character gate")
    if "  " in text:
        raise ValueError("double space")
    for beat in BEATS:
        if beat not in text:
            raise ValueError(f"missing beat: {beat}")
    return text


def main():
    text = validate(LINE)
    out_dir = Path(os.environ.get("MAKEFUN_OUTPUT_DIR", "out"))
    out_dir.mkdir(parents=True, exist_ok=True)
    target = out_dir / "entry.txt"
    target.write_text(text, encoding="utf-8")
    print(f"fridge complaint filed at 2 AM "
          f"({len(text)}/{LIMIT} chars): {target}")
    print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
