"""Enforce project-wide and critical-module coverage thresholds for CI."""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

TOTAL_MIN_PERCENT = 85.0
PER_FILE_MINIMUMS: dict[str, float] = {
    "occi/system/offline_guard.py": 90.0,
    "occi/conversation/redact.py": 90.0,
    "occi/intelligence/process_llm.py": 90.0,
    "occi/intelligence/llm_worker.py": 90.0,
}


def check_coverage_report(coverage_json_path: Path) -> tuple[bool, list[str]]:
    """Validate total and critical per-file line coverage from a ``coverage json`` report."""
    data = json.loads(coverage_json_path.read_text(encoding="utf-8"))
    totals = data.get("totals", {})
    total_pct = float(totals.get("percent_covered", 0.0))

    messages = [
        f"Total occi/ coverage: {total_pct:.2f}% (min {TOTAL_MIN_PERCENT:.1f}%)"
    ]
    passed = total_pct >= TOTAL_MIN_PERCENT
    if not passed:
        messages.append(
            f"FAIL: Total occi/ coverage {total_pct:.2f}% is below {TOTAL_MIN_PERCENT:.1f}%"
        )

    files_raw = data.get("files", {})
    normalized_files: dict[str, dict[str, object]] = {
        str(k).replace("\\", "/").lstrip("./"): v for k, v in files_raw.items()
    }
    for rel_path, min_pct in PER_FILE_MINIMUMS.items():
        norm_target = rel_path.replace("\\", "/").lstrip("./")
        entry = normalized_files.get(norm_target)
        if entry is None:
            for key, value in normalized_files.items():
                if key.endswith(f"/{norm_target}") or key.endswith(norm_target):
                    entry = value
                    break
        if entry is None:
            passed = False
            messages.append(f"FAIL: Missing coverage entry for {rel_path}")
            continue
        summary = entry.get("summary", {})
        pct = float(summary.get("percent_covered", 0.0))  # type: ignore[arg-type]
        messages.append(f"{rel_path}: {pct:.2f}% (min {min_pct:.1f}%)")
        if pct < min_pct:
            passed = False
            messages.append(
                f"FAIL: {rel_path} coverage {pct:.2f}% is below {min_pct:.1f}%"
            )

    return passed, messages


def main() -> int:
    """Export ``coverage json`` into a temporary file and enforce thresholds."""
    with tempfile.TemporaryDirectory() as tmp_dir:
        json_path = Path(tmp_dir) / "coverage.json"
        proc = subprocess.run(
            [sys.executable, "-m", "coverage", "json", "-o", str(json_path)],
            check=False,
        )
        if proc.returncode != 0 or not json_path.is_file():
            print("FAIL: Could not generate coverage.json from current .coverage data.")
            return 1
        passed, messages = check_coverage_report(json_path)
        for line in messages:
            print(line)
        return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
