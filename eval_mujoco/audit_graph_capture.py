"""Validate CUDA calls made while TensorRT records the ten-step DDIM graph."""

import argparse
from collections import Counter
import json
from pathlib import Path
import re
import sqlite3


def capture_metrics(database):
    with sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True) as db:
        ranges = db.execute("""SELECT start,end,globalTid FROM NVTX_EVENTS n
            LEFT JOIN StringIds s ON n.textId=s.id
            WHERE COALESCE(n.text,s.value)='ddim_capture' AND n.end IS NOT NULL""").fetchall()
        if len(ranges) != 1:
            raise ValueError(f"Expected one graph recording region, got {len(ranges)}")
        a, b, tid = ranges[0]
        tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        records = []
        sources = []
        for table in ("CUPTI_ACTIVITY_KIND_RUNTIME", "CUPTI_ACTIVITY_KIND_DRIVER"):
            if table in tables:
                sources.append(table)
                records.extend(
                    db.execute(
                        f"SELECT r.start,r.end,r.globalTid,s.value FROM {table} r "
                        "JOIN StringIds s ON r.nameId=s.id "
                        "WHERE r.start>=? AND r.start<?",
                        (a, b),
                    )
                )
    names = Counter(row[3] for row in records if row[2] == tid)
    all_names = Counter(row[3] for row in records)
    prohibited = {
        k: v
        for k, v in all_names.items()
        if re.search(
            r"Synchronize|Alloc|Malloc|Free|Mem(?:cpy|set|Map|Unmap|Create|Release)|"
            r"HostRegister|HostUnregister|Graph(?:Launch|Instantiate)",
            k,
            re.IGNORECASE,
        )
    }
    passed = (
        sum(n for k, n in names.items() if "StreamBeginCapture" in k) == 1
        and sum(n for k, n in names.items() if "StreamEndCapture" in k) == 1
        and any("LaunchKernel" in k for k in names)
        and not prohibited
    )
    return dict(
        passed=passed,
        range="ddim_capture",
        capture_host_ms=(b - a) / 1e6,
        capture_start_ns=a,
        capture_end_ns=b,
        trace_tables=sources,
        capture_thread_api_counts=dict(names),
        all_thread_api_counts=dict(all_names),
        disallowed_observed=prohibited,
    )


def audit(database):
    report = capture_metrics(database)
    print(json.dumps(report, indent=2))
    database.with_suffix(".json").write_text(json.dumps(report, indent=2) + "\n")
    if not report["passed"]:
        raise SystemExit("Unexpected CUDA API calls while recording the DDIM graph")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    audit(parser.parse_args().database)
