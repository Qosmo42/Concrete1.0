"""Stage normalized rows, validate independent checks, then reconcile globally in source order."""

import io, tempfile, os, shutil
from pathlib import Path
import pandas as pd
from .config import PART, now, require
from .s3_store import Store, run, encode, table, digest
from .records import FINISHED, move, manifest, sync, version, publish
from .queues import send
from . import parsers, schema_engine, anomaly_engine, rule_engine, quarantine, certificate
from . import alerts

GLOBAL = {
    "unique",
    "unique_combination",
    "duplicate_row_percentage_max",
    "null_percentage_max",
    "required_column",
    "min_max_threshold",
    "mean_range",
    "standard_deviation_threshold",
    "distribution_change",
    "row_count_min",
    "row_count_max",
    "row_count_change_percentage",
    "column_count_expected",
    "schema_fingerprint_match",
}


def frames(s, m):
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / ("input." + m["file_format"])
        s.download(m["source_file_key"], m["version_id"], path)
        yield from parsers.batches(
            path, m["file_format"], m["format_options"], 50000 if m["file_format"] == "csv" else 10000
        )


def chunk(base, i):
    return base + "chunks/chunk_%06d_" % i


def rules_for(s, m):
    return version(s, m["user_id"], m["dataset_id"], "rule", m["rule_version"])["rules"]


def part_frame(s, prefix):
    import pyarrow.parquet as pq

    body = s.read(prefix + "input.parquet")[0]
    df = pq.read_table(io.BytesIO(body), use_threads=False).to_pandas().astype(object)
    return df.where(df.notna(), None), digest(body)


def process(u, d, r, part):
    s = Store()
    base = run(u, d, r)
    m = s.need(manifest(u, d, r))
    if m["status"] in FINISHED:
        return
    require(m["status"] in ("PROCESSING", "AGGREGATING") and 1 <= part <= m["chunks"])
    prefix = chunk(base, part)
    if not s.get(prefix + "result.json"):
        df, checksum = part_frame(s, prefix)
        checks = [a for a in rules_for(s, m) if a["rule_type"] not in GLOBAL]
        prof = schema_engine.profile(df, m["format_options"])
        result, masks = rule_engine.evaluate(df, prof, checks)
        clean, bad, counts = quarantine.exports(df, checks, masks)
        for suffix, body in [("provisional_clean.csv", clean), ("provisional_quarantine.csv", bad)]:
            s.immutable(prefix + suffix, body)
        stats = {
            k: {k2: v for k2, v in col.items() if k2 in ("nulls", "mean", "std", "min", "max")}
            for k, col in prof["columns"].items()
        }
        s.immutable(
            prefix + "result.json",
            encode(
                dict(
                    part=part,
                    rows=len(df),
                    checksum=checksum,
                    statistics=stats,
                    checks=result["rules"],
                    local_split=counts,
                )
            ),
        )

    def mark(x):
        if x["status"] != "PROCESSING":
            return x
        return x | dict(done=sorted(set(x.get("done", [])) | {part}))

    x = s.update(manifest(u, d, r), mark)
    if len(x.get("done", [])) == x["chunks"]:
        send("MAIN", u, d, r, -1)


def joined(s, m, base):
    for i in range(1, m["chunks"] + 1):
        prefix = chunk(base, i)
        record = s.need(prefix + "result.json")
        frame, h = part_frame(s, prefix)
        require(
            h == record["checksum"] and len(frame) == record["rows"] and i == record["part"],
            "Chunk integrity error",
        )
        yield frame


def store_file(s, key, path):
    if s.local:
        from .s3_store import _LOCK

        with _LOCK:
            dest = s.base / key
            dest.parent.mkdir(parents=True, exist_ok=True)
            if not dest.exists():
                temp = dest.with_suffix(".writing")
                shutil.copyfile(path, temp)
                os.replace(temp, dest)
    else:
        with path.open("rb") as f:
            try:
                s.s3.put_object(Bucket=s.bucket, Key=key, Body=f, IfNoneMatch="*")
            except s.s3.exceptions.ClientError as e:
                if e.response["ResponseMetadata"]["HTTPStatusCode"] != 412:
                    raise


def finalize(s, m, df):
    u, d, r = [m[k] for k in ("user_id", "dataset_id", "run_id")]
    base = run(u, d, r)
    out = base + "results/"
    rules = rules_for(s, m)
    approved = version(s, u, d, "schema", m["schema_version"])
    prior = (
        s.need(run(u, d, m["prior"]) + "results/final_report.json")["profile"] if m["prior"] else None
    )
    prof = schema_engine.profile(df, m["format_options"])
    report, masks = rule_engine.evaluate(df, prof, rules, prior, approved["fingerprint"])
    events = anomaly_engine.detect(df, prof, prior)
    status = (
        "COMPLETED_WITH_WARNINGS"
        if events or report["rules_failed"] or report["failed_records"]
        else "COMPLETED"
    )
    counts = [0, 0]
    with tempfile.TemporaryDirectory() as td:
        clean_path = Path(td) / "clean.csv"
        bad_path = Path(td) / "bad.csv"
        with (
            clean_path.open("w", encoding="utf8", newline="") as clean,
            bad_path.open("w", encoding="utf8", newline="") as bad,
        ):
            if m.get("chunks"):
                start = 0
                for i in range(1, m["chunks"] + 1):
                    prefix = chunk(base, i)
                    stop = start + s.need(prefix + "result.json")["rows"]
                    first, second, nums = quarantine.exports(df.iloc[start:stop], rules, masks, start)
                    for body, dest, label in ((first, clean, "clean"), (second, bad, "quarantine")):
                        s.immutable(prefix + label + ".csv", body)
                        dest.write((body if i == 1 else body.partition(b"\r\n")[2]).decode())
                    counts = [a + b for a, b in zip(counts, nums)]
                    start = stop
            else:
                counts = quarantine.split(df, rules, masks, clean, bad)
        require(
            sum(counts) == len(df) and counts[1] == report["failed_records"], "Row reconciliation failed"
        )
        store_file(s, out + "clean_records.csv", clean_path)
        store_file(s, out + "quarantined_records.csv", bad_path)
    fields = dict(
        status=status,
        quality_score=report["quality_score"],
        rules_passed=report["rules_passed"],
        rules_failed=report["rules_failed"],
        anomaly_count=len(events),
        clean_row_count=counts[0],
        quarantined_row_count=counts[1],
        row_count=len(df),
    )
    report_alerts = alerts.evaluate(
        m.get("alert_settings", {}),
        report["quality_score"],
        counts[1],
        len(df),
    )
    report.update(
        fields,
        threshold_alerts=report_alerts,
        **{
            k: m[k]
            for k in [
                "run_id",
                "dataset_id",
                "dataset_name",
                "created_at",
                "schema_version",
                "rule_version",
            ]
        },
        profile=prof,
        anomalies=events,
        null_count=sum(x["nulls"] for x in prof["columns"].values()),
    )

    def csvfile(name, rows, keys):
        s.immutable(
            out + name + ".csv",
            table([{k: quarantine.safe(v) for k, v in x.items()} for x in rows], keys),
        )

    csvfile("rule_results", report["rules"], list(report["rules"][0]))
    csvfile(
        "column_metrics",
        [dict(column=k, **c) for k, c in prof["columns"].items()],
        ["column", "type", "nulls", "distinct", "mean", "std", "min", "max"],
    )
    csvfile("anomaly_samples", events, ["method", "column", "samples", "affected_count"])
    for name, body in [
        ("anomaly_summary.json", encode(events)),
        ("quality_certificate.html", certificate.certificate(report)),
        ("final_report.json", encode(report)),
    ]:
        s.immutable(out + name, body)
    move(s, u, d, r, ["PROCESSING", "AGGREGATING"], fields.pop("status"), completed_at=now(), **fields)
    publish(s, u, d, r)


def coordinate(u, d, r, part=0):
    s = Store()
    base = run(u, d, r)
    key = manifest(u, d, r)
    m = s.need(key)
    if m["status"] in FINISHED:
        if m["status"] != "CANCELLED":
            publish(s, u, d, r)
        return
    if m["status"] == "SCHEMA_REVIEW_REQUIRED":
        sync(s, u, d, r)
        return
    if m["status"] == "QUEUED":
        m = move(
            s,
            u,
            d,
            r,
            ["QUEUED"],
            "PROFILING" if m["kind"] == "profile" else "PROCESSING",
            started_at=now(),
        )
    if m["status"] == "PROFILING":
        df = pd.concat(frames(s, m), ignore_index=True)
        prof = schema_engine.profile(df, m["format_options"])
        old = version(s, u, d, "schema", m["schema_version"])
        prof.update(
            compatibility=schema_engine.compare(old, prof, m["policy"]),
            compared_version=m["schema_version"],
        )
        s.immutable(base + "profile/data_profile.json", encode(prof))
        move(s, u, d, r, ["PROFILING"], "SCHEMA_REVIEW_REQUIRED", row_count=len(df))
        sync(s, u, d, r)
        return
    require(m["status"] in ("PROCESSING", "AGGREGATING"))
    if m["file_size_bytes"] <= PART:
        finalize(s, m, pd.concat(frames(s, m), ignore_index=True))
        return
    if not m.get("chunks"):
        chunks = 0
        for chunks, df in enumerate(frames(s, m), 1):
            buf = io.BytesIO()
            df.to_parquet(buf, index=False, engine="pyarrow")
            s.immutable(chunk(base, chunks) + "input.parquet", buf.getvalue())
        require(chunks > 0)
        m = s.update(key, lambda x: x if x.get("chunks") else x | dict(chunks=chunks, done=[]))
    if len(m["done"]) < m["chunks"]:
        for i in range(1, m["chunks"] + 1):
            if i not in m["done"]:
                send("CHUNK", u, d, r, i)
        return
    if m["status"] == "PROCESSING":
        m = move(s, u, d, r, ["PROCESSING"], "AGGREGATING")
    finalize(s, m, pd.concat(joined(s, m, base), ignore_index=True))
