"""Out-of-office auto-reply entry.

Writes exactly one fixed line to entry.txt in the output folder, so every
run is deterministic and byte-identical.
"""

import os

LINE = (
    "Out of office until Monday. Dave has my password, my parking spot "
    "and, as of this auto-reply, my job. Congratulations, Dave — the "
    "3 a.m. deploy is yours now."
)


def validate(text):
    # Competition gate: UTF-8 text of 1 to 200 characters, one line.
    if not isinstance(text, str):
        raise TypeError("line must be text")
    if not 1 <= len(text) <= 200:
        raise ValueError("line length outside 1..200 characters")
    if not text.strip():
        raise ValueError("line must not be blank")
    if text != text.strip():
        raise ValueError("line must not carry edge whitespace")
    if "\n" in text or "\r" in text:
        raise ValueError("line must be a single line")
    text.encode("utf-8")
    return text


def main():
    folder = os.environ.get("MAKEFUN_OUTPUT_DIR") or "/output"
    if not os.path.isdir(folder):
        folder = "."
    path = os.path.join(folder, "entry.txt")
    data = validate(LINE).encode("utf-8")
    # Write via a temp file then rename, so entry.txt is never partial.
    tmp = path + ".tmp"
    with open(tmp, "wb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)
    with open(path, "rb") as f:
        if f.read() != data:
            raise RuntimeError("entry.txt verification failed")


if __name__ == "__main__":
    main()
