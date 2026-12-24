"""Find doubled carriage returns in text logs without removing blank lines."""
import argparse
from collections import Counter
from pathlib import Path
import re
import sys

END = re.compile(rb'\r*\n')
BOMS = (b'\xff\xfe', b'\xfe\xff', b'\x00\x00\xfe\xff')


def findings(data):
    if data.startswith(BOMS) or b'\0' in data:
        raise ValueError("expected a text log with ASCII-compatible line endings, not UTF-16/32 or binary")
    return [(line, m.start(), len(m[0]) - 1)
            for line, m in enumerate(END.finditer(data), 1) if len(m[0]) > 2]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('log', type=Path)
    p.add_argument('--repair', action='store_true',
                   help='write a corrected copy to stdout instead of a diagnostic')
    args = p.parse_args()
    try:
        data = args.log.read_bytes()
        issues = findings(data)
    except (OSError, ValueError) as exc:
        print(f'{args.log}: {exc}', file=sys.stderr)
        return 2
    if args.repair:
        import os
        if os.name == 'nt':
            import msvcrt
            msvcrt.setmode(sys.stdout.fileno(), os.O_BINARY)
        sys.stdout.buffer.write(re.sub(rb'\r{2,}\n', b'\r\n', data))
        return 0
    for line, offset, repeats in issues[:20]:
        print(f'line {line}, byte {offset}: {repeats} CR bytes before LF')
    if issues:
        counts = Counter(n for _, _, n in issues)
        print(f'{len(issues)} malformed line endings ({dict(sorted(counts.items()))}); showing up to 20')
        return 1
    print('No duplicate CR bytes before LF.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
