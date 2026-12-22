"""Check a file for carriage returns."""
import argparse
from pathlib import Path

def line_endings(path):
    """Count LF, CRLF and bare CR without loading the whole file."""
    cr = lf = pairs = 0
    previous_cr = False
    with path.open("rb") as stream:
        while chunk := stream.read(65536):
            cr += chunk.count(b"\r")
            lf += chunk.count(b"\n")
            pairs += chunk.count(b"\r\n") + int(previous_cr and chunk.startswith(b"\n"))
            previous_cr = chunk.endswith(b"\r")
    return lf - pairs, pairs, cr - pairs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("--details", action="store_true", help="show counts by line ending type")
    args = parser.parse_args()
    try:
        lf, crlf, bare_cr = line_endings(args.file)
    except OSError as exc:
        parser.exit(2, f"{exc}\n")
    count = crlf + bare_cr
    print(f"{count} carriage return(s)")
    if args.details:
        print(f"LF: {lf}, CRLF: {crlf}, bare CR: {bare_cr}")
    return int(count > 0)

if __name__ == "__main__":
    raise SystemExit(main())
