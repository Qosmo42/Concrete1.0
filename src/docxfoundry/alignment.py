"""Match exported pages by body content, without trusting page numbers."""

from collections import Counter, defaultdict
from hashlib import blake2b
from unicodedata import normalize


def fingerprints(lines):
    """Keep line lengths for voting but never include the manuscript text in reports."""
    result = {}
    for line in lines:
        value = "".join(normalize("NFKC", line).split())
        if value:
            result[blake2b(value.encode(), digest_size=16).digest()] = len(value)
    return result


def _unique(pages):
    owners = {}
    for row in pages:
        for key in row["_lines"]:
            owners[key] = row["page"] if key not in owners else None
    return owners


def _majorities(votes):
    winners = {}
    for page, counts in votes.items():
        candidate, score = counts.most_common(1)[0]
        if score * 2 > counts.total():
            winners[page] = candidate
    return winners


def match_pages(current, prior):
    """Two linear inverted indexes. Split or ambiguous pages remain unmatched."""
    new_index, old_index = _unique(current), _unique(prior)
    forward, backward = defaultdict(Counter), defaultdict(Counter)
    for key, page in new_index.items():
        before = old_index.get(key)
        if page and before:
            weight = current[page - 1]["_lines"][key]
            forward[page][before] += weight
            backward[before][page] += weight
    inverse = _majorities(backward)
    pairs = {}
    for page, before in _majorities(forward).items():
        if inverse.get(before) != page:
            continue
        left, right = current[page - 1]["_lines"], prior[before - 1]["_lines"]
        shared = sum(left[k] for k in left if k in right)
        if 2 * shared > sum(left.values()) and 2 * shared > sum(right.values()):
            pairs[page] = before
    return pairs


def compare(current, prior):
    pages, old = current["pages"], prior["pages"]
    pairs = match_pages(pages, old)
    inverse = {before: page for page, before in pairs.items()}

    def group(i):
        return "anchor" if i["code"].startswith("anchor.") else i["code"]

    previous = {(i["page"], group(i)) for i in prior["issues"]}
    present = {(i["page"], group(i)) for i in current["issues"]}
    resolved = []
    for issue in prior["issues"]:
        page = inverse.get(issue["page"])
        if page and (page, group(issue)) not in present:
            resolved.append(issue | {"baseline_page": issue["page"], "page": page})
    counts = Counter()
    for issue in current["issues"]:
        before = pairs.get(issue["page"])
        if before:
            issue["baseline_page"] = before
            change = "persistent" if (before, group(issue)) in previous else "new"
        else:
            change = "unpaired"
        counts[change] += 1
        issue["change"] = change
    for page, before in pairs.items():
        row, baseline = pages[page - 1], old[before - 1]
        row["baseline"] = baseline
        if "x_mm" in row and "x_mm" in baseline:
            row["shift_mm"] = round(row["x_mm"] - baseline["x_mm"], 2)
    for row in old:
        row.pop("_lines", None)
    return dict(
        file=prior["file"],
        page_count=len(old),
        resolved=resolved,
        matched=len(pairs),
        moved=[{"page": p, "baseline_page": q} for p, q in pairs.items() if p != q],
        added_pages=[p["page"] for p in pages if p["page"] not in pairs],
        removed_pages=[p["page"] for p in old if p["page"] not in inverse],
        unmeasured=prior["unmeasured"],
        new=counts["new"],
        persistent=counts["persistent"],
        unpaired=counts["unpaired"],
    )
