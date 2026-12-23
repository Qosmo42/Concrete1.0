"""Stream the RRC PDQ dump and keep only what this project needs.

The uncompressed dump is about 36 GB and the machine it was built on had about
40 GB free, so nothing is extracted. Each member is read straight out of the
zip, line by line. In-scope lines are written to data/filtered/ unchanged,
except that each one is prefixed with its line number in the original dump
member (header = line 1). That number becomes raw._source_row, so any row in
the warehouse can be traced to the exact line it came from.

Lines whose field count does not match the header cannot be bulk loaded
safely. They are not dropped: they go to data/filtered/<TABLE>.malformed.json
with their line number, are landed in raw.malformed_line, and are counted as
rejects by data-quality rule DQ01.

In scope:
  * OG_COUNTY_LEASE_CYCLE: every county row of each lease that reports in at
    least one of the 19 counties in
    config/puf_counties.csv (the counties University Lands lists as holding
    PUF lands).
  * OG_LEASE_CYCLE rows for every lease that appears in the rows above, so the
    county split can be reconciled against the lease totals.
  * Small reference tables, whole: GP_COUNTY, GP_DISTRICT, GP_DATE_RANGE_CYCLE,
    OG_OPERATOR_DW, OG_REGULATORY_LEASE_DW.

Usage:
    python -I scripts/ingest/filter_dump.py <PDQ_DSV.zip> <out_dir> <counties.csv> <manifest.json>
"""
import csv
import hashlib
import io
import json
import os
import sys
import time
import zipfile
from datetime import datetime, timezone

DELIM = "}"
ENC = "latin-1"  # decodes every byte, so lines are written back byte for byte

WHOLE_TABLES = [
    "GP_COUNTY",
    "GP_DISTRICT",
    "GP_DATE_RANGE_CYCLE",
    "OG_OPERATOR_DW",
    "OG_REGULATORY_LEASE_DW",
]


def member(name):
    return f"{name}_DATA_TABLE.dsv"


def lease_key(oil_gas_code, district_no, lease_no):
    """Match key only. LEASE_NO is zero-padded in some tables and not others."""
    ln = lease_no.strip().lstrip("0") or "0"
    return (oil_gas_code.strip(), district_no.strip(), ln)


class Writer:
    """Writes in-scope lines with their dump line number, and quarantines malformed ones."""

    def __init__(self, out_dir, table, header):
        self.table = table
        self.ncols = header.rstrip("\r\n").count(DELIM) + 1
        self.f = open(os.path.join(out_dir, f"{table}.dsv"), "w", encoding=ENC, errors="strict", newline="")
        self.f.write("_SOURCE_ROW" + DELIM + header.rstrip("\r\n") + "\n")
        self.malformed = []
        self.kept = 0
        self.non_ascii = 0

    def write(self, line_no, line):
        body = line.rstrip("\r\n")
        if body.count(DELIM) + 1 != self.ncols:
            self.malformed.append({"source_row": line_no, "field_count": body.count(DELIM) + 1,
                                   "expected": self.ncols, "line": body})
            return
        if not body.isascii():
            self.non_ascii += 1
        self.f.write(f"{line_no}{DELIM}{body}\n")
        self.kept += 1

    def close(self, out_dir):
        self.f.close()
        with open(os.path.join(out_dir, f"{self.table}.malformed.json"), "w", encoding="utf-8") as f:
            json.dump(self.malformed, f, ensure_ascii=True)  # ASCII so SQL can read it as SINGLE_CLOB


def stream(z, name):
    """Yield (line_no, line) for data lines; header returned first via next()."""
    return io.TextIOWrapper(z.open(member(name)), encoding=ENC, errors="strict", newline="")


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 22), b""):
            h.update(chunk)
    return h.hexdigest()


def filter_table(z, out_dir, name, keep):
    """keep(fields_prefix) -> bool. Returns stats dict."""
    total = 0
    with stream(z, name) as src:
        header = src.readline()
        hdr = header.rstrip("\r\n").split(DELIM)
        w = Writer(out_dir, name, header)
        for line_no, line in enumerate(src, start=2):
            total += 1
            if keep is None or keep(hdr, line):
                w.write(line_no, line)
        w.close(out_dir)
    return {"rows_in_dump": total, "rows_written": w.kept, "rows_malformed": len(w.malformed),
            "rows_non_ascii": w.non_ascii}


def main(zip_path, out_dir, counties_csv, manifest_path):
    t0 = time.time()
    os.makedirs(out_dir, exist_ok=True)
    with open(counties_csv, newline="", encoding="utf-8") as f:
        wanted = {r["rrc_county_name"].strip().upper(): r for r in csv.DictReader(f)}

    z = zipfile.ZipFile(zip_path)
    man = {
        "source_zip": os.path.basename(zip_path),
        "members": {i.filename: {"bytes": i.file_size, "modified": "%04d-%02d-%02dT%02d:%02d:%02d" % i.date_time}
                    for i in z.infolist()},
        "tables": {},
        "filter": {},
        "run_started_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }

    # 1. Reference tables, whole.
    for name in WHOLE_TABLES:
        man["tables"][name] = dict(filter_table(z, out_dir, name, None), filter="none")

    # 2. Resolve the 19 county names to RRC county numbers. Every one must resolve.
    county_no = {}
    with open(os.path.join(out_dir, "GP_COUNTY.dsv"), encoding=ENC, newline="") as f:
        hdr = f.readline().rstrip("\r\n").split(DELIM)
        for line in f:
            r = dict(zip(hdr, line.rstrip("\r\n").split(DELIM)))
            nm = r["COUNTY_NAME"].strip().upper()
            if nm in wanted and r["ON_SHORE_FLAG"].strip() == "Y":
                county_no[nm] = r["COUNTY_NO"].strip()
    missing = sorted(set(wanted) - set(county_no))
    if missing:
        raise SystemExit(f"county names that did not resolve in GP_COUNTY: {missing}")
    in_scope = set(county_no.values())
    man["filter"]["counties"] = {nm: county_no[nm] for nm in sorted(county_no)}

    # 3a. First pass: which leases report production in at least one in-scope county.
    keys = set()
    with stream(z, "OG_COUNTY_LEASE_CYCLE") as src:
        hdr = src.readline().rstrip("\r\n").split(DELIM)
        i_ogc, i_dist, i_lease, i_cty = (hdr.index(c) for c in ("OIL_GAS_CODE", "DISTRICT_NO", "LEASE_NO", "COUNTY_NO"))
        for line in src:
            p = line.split(DELIM, i_cty + 1)
            if len(p) > i_cty and p[i_cty].strip() in in_scope:
                keys.add(lease_key(p[i_ogc], p[i_dist], p[i_lease]))
    man["filter"]["distinct_leases_in_scope"] = len(keys)
    print(f"pass 1 done, {len(keys):,} leases touch an in-scope county  ({time.time() - t0:.0f}s)", flush=True)

    # 3b. Second pass: every county row of those leases, including the rows for
    # counties outside the nineteen. A lease that crosses a county line needs all
    # of its county rows for the county split to be reconciled against the lease
    # total. Out-of-scope county rows are kept and marked later
    # (dw.dim_county.is_puf_county = 0), never mixed into the in-scope figures.
    def keep_county(hdr, line, _idx={}):
        if not _idx:
            _idx.update({c: hdr.index(c) for c in ("OIL_GAS_CODE", "DISTRICT_NO", "LEASE_NO")})
        p = line.split(DELIM, _idx["LEASE_NO"] + 1)
        return len(p) > _idx["LEASE_NO"] and lease_key(p[_idx["OIL_GAS_CODE"]], p[_idx["DISTRICT_NO"]],
                                                       p[_idx["LEASE_NO"]]) in keys

    man["tables"]["OG_COUNTY_LEASE_CYCLE"] = dict(
        filter_table(z, out_dir, "OG_COUNTY_LEASE_CYCLE", keep_county),
        filter="every county row of a lease that reports in at least one of the 19 in-scope counties")
    print(f"pass 2 done  ({time.time() - t0:.0f}s)", flush=True)

    # 4. Third pass: lease-level totals for those leases (to reconcile the county split).
    def keep_lease(hdr, line, _idx={}):
        if not _idx:
            _idx.update({c: hdr.index(c) for c in ("OIL_GAS_CODE", "DISTRICT_NO", "LEASE_NO")})
        p = line.split(DELIM, _idx["LEASE_NO"] + 1)
        return len(p) > _idx["LEASE_NO"] and lease_key(p[_idx["OIL_GAS_CODE"]], p[_idx["DISTRICT_NO"]],
                                                       p[_idx["LEASE_NO"]]) in keys

    man["tables"]["OG_LEASE_CYCLE"] = dict(filter_table(z, out_dir, "OG_LEASE_CYCLE", keep_lease),
                                           filter="lease (OIL_GAS_CODE, DISTRICT_NO, LEASE_NO) appears in the in-scope county-lease rows")
    print(f"lease done  ({time.time() - t0:.0f}s)", flush=True)

    man["source_zip_bytes"] = os.path.getsize(zip_path)
    man["source_zip_sha256"] = sha256(zip_path)
    man["run_finished_utc"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    man["seconds"] = round(time.time() - t0, 1)
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(man, f, indent=2)
    print(json.dumps({k: man[k] for k in ("tables", "filter", "seconds")}, indent=2))


if __name__ == "__main__":
    if len(sys.argv) != 5:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
