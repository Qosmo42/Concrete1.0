#!/usr/bin/env python3
"""Offline bibliographic review. No network calls or library writes."""
import argparse
import html
import json
import re
import unicodedata
from collections import defaultdict
from pathlib import Path
from urllib.parse import unquote

DOI = re.compile(r"10\.\d{4,9}/\S+", re.I)


def normalize_doi(value):
    value = str(value or "").strip()
    if re.match(r"^https?://(?:dx\.)?doi\.org/", value, flags=re.I):
        value = unquote(re.split(r"[?#]", value, maxsplit=1)[0])
    value = re.sub(r"^(?:https?://(?:dx\.)?doi\.org/|doi\s*:\s*)", "", value, flags=re.I)
    value = value.strip().lower()
    return value if DOI.fullmatch(value) else ""


def title_key(title):
    title = html.unescape(re.sub(r"<[^>]*>", "", title))
    return "".join(c for c in unicodedata.normalize("NFKC", title).casefold() if c.isalnum())


def work_id(value):
    s = str(value or "").rstrip("/").split("/")[-1].upper()
    return s if re.fullmatch(r"W\d+", s) else ""


def rows(path, source):
    raw = path.read_text(encoding="utf-8-sig")
    if source == "wos":
        fields = {}
        tag = ""
        for line in raw.splitlines():
            if line.rstrip() == "ER":
                if not fields:
                    raise ValueError("empty WoS record")
                yield fields
                fields, tag = {}, ""
            elif line.startswith("PT "):
                if fields:
                    raise ValueError("missing WoS ER terminator")
                fields = {"PT": [line[3:]]}
                tag = "PT"
            elif fields and line.startswith("   "):
                fields[tag].append(line[3:].strip())
            elif fields and re.match(r"^[A-Z0-9]{2} ", line):
                tag = line[:2]
                fields.setdefault(tag, []).append(line[3:].strip())
        if fields:
            raise ValueError("incomplete WoS export, missing ER")
    else:
        data = json.loads(raw)
        if source == "openalex" and isinstance(data, dict):
            data = data.get("results", [data])
        if not isinstance(data, list) or not all(isinstance(r, dict) for r in data):
            raise ValueError("expected a JSON array of records")
        yield from data


def parse_source(source, row, label):
    links = set()
    if source == "wos":
        title = " ".join(row.get("TI", []))
        year = next(iter(row.get("PY", [])), None)
        value = "".join(row.get("DI", []))
        for ref in row.get("CR", []):
            for match in re.findall(r"\bDOI[\s:]+(10\.\d{4,9}/\S+)", ref, re.I):
                target = normalize_doi(match)
                if target:
                    links.add(target)
        has_refs = "CR" in row
    elif source == "openalex":
        title = row.get("title") or row.get("display_name") or ""
        year = row.get("publication_year")
        value = row.get("doi") or (row.get("ids") or {}).get("doi")
        refs = row.get("referenced_works")
        if refs is not None and not isinstance(refs, list):
            raise ValueError("invalid referenced_works")
        links = {work_id(t) for t in refs or []} - {""}
        has_refs = isinstance(refs, list)
    else:
        title = row.get("title") or ""
        value = row.get("DOI") or row.get("doi")
        dates = (row.get("issued") or {}).get("date-parts") or [[]]
        year = dates[0][0] if dates[0] else None
        has_refs = False
    doi = normalize_doi(value)
    if not isinstance(title, str) or not (title.strip() or doi):
        raise ValueError(f"{label} has neither a title nor a usable DOI")
    return dict(source=source, label=label, title=title.strip(), doi=doi,
                invalid=bool(value and not doi), year=str(year or ""),
                wid=work_id(row.get("id")) if source == "openalex" else "",
                refs=links, has_refs=has_refs)


def review(records):
    # Library-only items are lookup candidates. Never copy the library into the report.
    groups, local, titles, local_titles, works = (defaultdict(list) for _ in range(5))
    for r in records:
        key = title_key(r["title"])
        if r["source"] == "zotero":
            if r["doi"]:
                local[r["doi"]].append(r)
            if key:
                local_titles[key].append(r)
            continue
        identifier = r["doi"] or r["label"]
        groups[identifier].append(r)
        if key:
            titles[key].append(identifier)
        if r["wid"]:
            works[r["wid"]].append(identifier)
    if not groups:
        raise ValueError("no search records to review")
    index, edges = [], defaultdict(set)
    for identifier, group in groups.items():
        doi = group[0]["doi"]
        labels = [r["label"] for r in group]
        keys = {title_key(r["title"]) for r in group} - {""}
        exact = local.get(doi, [])
        related = {i for k in keys for i in titles[k]} - {identifier}
        similar = {r["label"] for k in keys for r in local_titles[k]
                   if not doi or r["doi"] != doi}
        flags = []
        if not doi:
            flags.append("missing_doi")
        if any(r["invalid"] for r in group):
            flags.append("invalid_doi")
        if len(keys | {title_key(r["title"]) for r in exact if r["title"]}) > 1:
            flags.append("conflicting_titles")
        if len({r["year"] for r in group + exact if r["year"]}) > 1:
            flags.append("check_dates")
        if len(exact) > 1:
            flags.append("multiple_library_matches")
        if related or similar:
            flags.append("check_versions")
        if any(not r["title"] for r in group + exact):
            flags.append("missing_title")
        for r in group:
            if r["wid"] and len(set(works[r["wid"]])) > 1:
                flags.append("ambiguous_work_id")
            for ref in sorted(r["refs"]):
                if ref.startswith("W"):
                    targets = set(works.get(ref, []))
                    if len(targets) != 1:
                        continue
                    ref = targets.pop()
                if ref in groups and ref != identifier:
                    edges[identifier, ref].add(r["source"])
        index.append(dict(id=identifier, sources=labels, titles=sorted({r["title"] for r in group}),
                          years=sorted({r["year"] for r in group if r["year"]}),
                          library_doi_hits=len(exact), library_other_title_hits=len(similar),
                          possible_versions=sorted(related), review=sorted(set(flags))))
    return dict(search_rows=sum(map(len, groups.values())), candidate_groups=len(groups),
                library_rows_checked=sum(r["source"] == "zotero" for r in records),
                doi_matched_groups=sum(bool(x["library_doi_hits"]) for x in index),
                rows_without_reference_field=[r["label"] for r in records
                                              if r["source"] != "zotero" and not r["has_refs"]],
                candidates=index,
                direct_citations=[dict(citing=a, cited=b, sources=sorted(s))
                                  for (a, b), s in sorted(edges.items())])


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    for source in ("wos", "openalex", "zotero"):
        ap.add_argument("--" + source, action="append", type=Path, default=[])
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args()
    records = []
    try:
        for source in ("wos", "openalex", "zotero"):
            for batch, path in enumerate(getattr(args, source), 1):
                count = 0
                for count, row in enumerate(rows(path, source), 1):
                    records.append(parse_source(source, row, f"{source}:{batch}:{count}"))
                if not count and source == "wos":
                    raise ValueError("no records found, use WoS plain text with PT and ER")
        report = review(records)
        with args.out.open("x", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
            f.write("\n")
        print(f"{report['search_rows']} rows, {report['candidate_groups']} groups, "
              f"{len(report['direct_citations'])} direct links")
    except (OSError, ValueError, AttributeError, IndexError, TypeError) as error:
        ap.error(str(error))


if __name__ == "__main__":
    main()
