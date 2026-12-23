"""Read benchmark manifests for scoring. Never pass row metadata to an estimator."""
import collections
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
import re
import unicodedata

HEADER = 'bid,name,pattern,subPattern,expected,got,delta,deltaAbs'


@dataclass(frozen=True)
class Row:
    bid: str
    name: str
    pattern: str
    sub: str
    expected: str
    got: str
    delta: str
    absolute: str

    @property
    def original(self):
        return (self.bid, self.name, self.pattern, self.sub, self.expected)


def read_rows(path):
    # The website treats commas before the six right-hand columns as name text.
    lines = Path(path).read_text(encoding="utf-8-sig").splitlines()
    if not lines or lines[0].strip() != HEADER:
        raise ValueError(f"Wrong header in {path}")
    rows = []
    for line in lines[1:]:
        if not line.strip():
            continue
        label, *fields = line.rsplit(',', 6)
        rows.append(Row(*label.split(',', 1), *fields))
    return rows


def normalize(s, loose):
    s = ' '.join(unicodedata.normalize('NFC', s).casefold().split())
    return re.sub(r'\s+\(', '(', s) if loose else s


def match_files(requests, files):
    indexes = []
    for loose in (False, True):
        lookup = collections.defaultdict(list)
        for name in files:
            lookup[normalize(name, loose)].append(name)
        indexes.append(lookup)
    for request in requests:
        if request in files:
            yield request
            continue
        for loose, lookup in enumerate(indexes):
            matches = lookup.get(normalize(request, loose), [])
            if len(matches) == 1:
                yield matches[0]
                break
            if len(matches) > 1:
                raise ValueError('Ambiguous match')
        else:
            yield None


def load_charts(samples, rows):
    """Read regular .osu entries into memory. No archive entries touch the disk."""
    import libarchive
    files = {}
    with libarchive.file_reader(str(Path(samples) / 'samples.7z')) as archive:
        for entry in archive:
            name = PurePosixPath(entry.pathname)
            if not entry.isfile or name.suffix.lower() != '.osu':
                continue
            if len(name.parts) != 2 or name.is_absolute() or '..' in name.parts:
                continue
            if str(name) in files:
                raise ValueError("Duplicate archive entry")
            files[str(name)] = b''.join(entry.get_blocks())
    names = [f"{r.pattern}/{r.name}.osu" for r in rows]
    matches = list(match_files(names, files))
    return [files.get(path) for path in matches], {
        'exact': sum(a == b for a, b in zip(names, matches)),
        'normalized': sum(a != b and b is not None for a, b in zip(names, matches)),
        'missing': matches.count(None),
        'unreferenced': len(files.keys() - set(matches)),
    }
