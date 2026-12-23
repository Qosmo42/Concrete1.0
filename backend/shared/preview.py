import tempfile
from pathlib import Path

from . import parsers, rule_engine, schema_engine
from .config import require
from .records import history, manifest
from .s3_store import run

MAX_BYTES = 1_000_000
MAX_ROWS = 10_000


def evaluate(s, u, d, source_id, draft, approved, schema_version, schema_policy):
    require(type(source_id) is str and source_id, "Select a source run")
    source = s.need(manifest(u, d, source_id))
    require(
        source["status"] not in ("FAILED", "CANCELLED", "UPLOAD_PENDING")
        and source.get("version_id"),
        "Select a profiled source file",
        409,
    )
    source_profile = s.get(run(u, d, source_id) + "profile/data_profile.json", {})
    require(
        approved.get("fingerprint") == source_profile.get("fingerprint")
        or source_profile.get("compatibility", {}).get("compatible")
        and source_profile.get("compared_version") == schema_version
        and source_profile["compatibility"].get("policy") == schema_policy,
        "Approve this source schema before previewing rules",
        409,
    )
    require(source["file_size_bytes"] <= MAX_BYTES, "Preview supports files up to 1 MB", 413)
    rules = rule_engine.validate(draft)
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / ("input." + source["file_format"])
        s.download(source["source_file_key"], source["version_id"], path)
        batches = parsers.batches(
            path, source["file_format"], source["format_options"], MAX_ROWS + 1
        )
        try:
            frame = next(batches, None)
        finally:
            batches.close()
        require(frame is not None, "Source file has no records")
        require(len(frame) <= MAX_ROWS, "Preview supports files up to 10,000 rows", 413)
        prof = schema_engine.profile(frame, source["format_options"])

    baseline = max(s.rows(history(u, d, "quality")), key=lambda x: x["created_at"], default={})
    prior = (
        s.need(run(u, d, baseline["run_id"]) + "results/final_report.json")["profile"]
        if baseline
        else None
    )
    report, _ = rule_engine.evaluate(frame, prof, rules, prior, approved.get("fingerprint"))
    return dict(
        preview=True,
        source_run_id=source_id,
        row_count=len(frame),
        quality_score=report["quality_score"],
        failed_records=report["failed_records"],
        rules=report["rules"],
    )
