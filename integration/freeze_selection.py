"""Cryptographic freeze generator and verifier for the Owner-Frozen Model Selection.

Locks SHA-256 digests for:
  - RECOMMENDED_SYSTEM_CONFIG.json (the frozen model selection)
  - R3_THREE_ATTEMPT_FAIRNESS_POLICY.md & runner/r3_policy.py
  - All 14 historical benchmark SQLite databases (13 prior + sol_definitive.db)
  - Frozen benchmark evidence manifests, ledgers, and telemetry CSVs
  - advanced_benchmark/freeze/FREEZE_MANIFEST.json (175/175 frozen challenge files)

Zero network access, zero paid API dispatches, zero mutation of historical databases.
"""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
from typing import Any, Dict, List, Tuple

REPO_DIR = Path(__file__).resolve().parent.parent  # this source tree, wherever it is installed
ADV_DIR = REPO_DIR / "advanced_benchmark"
MANIFEST_PATH = REPO_DIR / "FROZEN_MODEL_SELECTION_MANIFEST.json"

# The owner's historical benchmark databases (private benchmark archive; absent from other installations).
_BENCH_STATE = Path.home() / ".local" / "state" / "ai_model_benchmark"
HISTORICAL_14_DBS: Dict[str, str] = {
    "workspace_benchmark.db": str(REPO_DIR / "benchmark.db"),
    "gate_b_smoke_real.db": str(_BENCH_STATE / "gate_b_smoke/gate_b_smoke_real.db"),
    "stage2_real.db": str(_BENCH_STATE / "stage2_comparison_30/stage2_real.db"),
    "canary_real.db": str(_BENCH_STATE / "stage2_streaming_canary/canary_real.db"),
    "stage2_responses_final.db": str(_BENCH_STATE / "stage2_responses_final/stage2_responses_final.db"),
    "stage2_native_final.db": str(_BENCH_STATE / "stage2_native_final/stage2_native_final.db"),
    "stage2_sol_recovery.db": str(_BENCH_STATE / "stage2_sol_recovery/stage2_sol_recovery.db"),
    "advanced_round1.db": str(_BENCH_STATE / "advanced_round1/advanced_round1.db"),
    "advanced_recovery.db": str(_BENCH_STATE / "advanced_recovery/advanced_recovery.db"),
    "advanced_stability_campaign.db": str(_BENCH_STATE / "advanced_stability/advanced_stability_campaign.db"),
    "full_fair_campaign.db": str(_BENCH_STATE / "full_fair_campaign/full_fair_campaign.db"),
    "gpt61_sol_diag.db": str(_BENCH_STATE / "gpt61_sol_single_diag/gpt61_sol_diag.db"),
    "sol_r3_diag.db": str(_BENCH_STATE / "sol_independent_diag/r3_continuation/sol_r3_diag.db"),
    "sol_definitive.db": str(_BENCH_STATE / "sol_definitive_campaign/sol_definitive.db"),
}

FROZEN_REPO_ARTIFACTS: List[str] = [
    "RECOMMENDED_SYSTEM_CONFIG.json",
    "R3_THREE_ATTEMPT_FAIRNESS_POLICY.md",
    "runner/r3_policy.py",
    "FULL_FAIR_BENCHMARK_TELEMETRY.csv",
    "SOL_DEFINITIVE_BENCHMARK_TELEMETRY.csv",
    "SOL_DEFINITIVE_ONE_SHOT_COMPARISON.md",
    "SOL_DEFINITIVE_CORRECTION_COMPARISON.md",
    "SOL_DEFINITIVE_BLIND_REVIEW.md",
    "SOL_DEFINITIVE_STABILITY_AND_RELIABILITY_REPORT.md",
    "SOL_DEFINITIVE_FINANCIAL_AND_RELAY_AUDIT.md",
    "advanced_benchmark/freeze/FREEZE_MANIFEST.json",
    "advanced_benchmark/full_fair/full_fair_ledger.json",
    "advanced_benchmark/sol_definitive/sol_definitive_ledger.json",
    "advanced_benchmark/sol_definitive/SOL_DEFINITIVE_COHORT_CONFIG.json",
    "advanced_benchmark/sol_definitive/SOL_DEFINITIVE_ONESHOT_COMPOSITES.json",
    "advanced_benchmark/sol_definitive/results_oneshot_v2/eval_summary_oneshot_v2.json",
    "advanced_benchmark/sol_definitive/results_correction_v2/eval_summary_correction_v2.json",
]


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify_challenge_freeze_manifest(repo_dir: Path = REPO_DIR) -> Tuple[bool, int, List[str]]:
    adv = repo_dir / "advanced_benchmark"
    mf = json.loads((adv / "freeze" / "FREEZE_MANIFEST.json").read_text(encoding="utf-8"))
    files = mf["files"]
    mismatches = [
        rel
        for rel, exp in files.items()
        if not (adv / rel).exists() or _sha256(adv / rel) != exp
    ]
    return len(mismatches) == 0, len(files), mismatches


def build_freeze_manifest(repo_dir: Path = REPO_DIR) -> Dict[str, Any]:
    cfg_path = repo_dir / "RECOMMENDED_SYSTEM_CONFIG.json"
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    challenge_ok, challenge_count, challenge_mismatches = verify_challenge_freeze_manifest(repo_dir)
    if not challenge_ok:
        raise RuntimeError(f"Challenge FREEZE_MANIFEST mismatch: {challenge_mismatches}")

    repo_hashes: Dict[str, str] = {}
    for rel in FROZEN_REPO_ARTIFACTS:
        p = repo_dir / rel
        if not p.exists():
            raise FileNotFoundError(f"Missing required artifact for freeze: {p}")
        repo_hashes[rel] = _sha256(p)

    db_hashes: Dict[str, Dict[str, Any]] = {}
    for name, raw_p in HISTORICAL_14_DBS.items():
        p = Path(raw_p)
        if not p.exists():
            raise FileNotFoundError(f"Missing historical benchmark DB: {p}")
        db_hashes[name] = {
            "path": str(p),
            "size_bytes": p.stat().st_size,
            "sha256": _sha256(p),
        }

    return {
        "schema_version": "1.0.0",
        "frozen_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "decision_authority": "OWNER_DECISION_FREEZE_MODEL_SELECTION",
        "selection_summary": {
            "luna_primary": cfg["roles"]["luna_orchestration"]["primary"]["model_id"],
            "luna_fallback": cfg["roles"]["luna_orchestration"]["fallback"]["model_id"],
            "sol_primary": cfg["roles"]["sol_principal_engineering"]["primary"]["model_id"],
            "sol_fallback_active": cfg["roles"]["sol_principal_engineering"]["fallback"]["model_id"],
            "sol_fallback_enabled": cfg["roles"]["sol_principal_engineering"]["fallback"]["enabled"],
            "sol_conditional_fallback_candidate": cfg["roles"]["sol_principal_engineering"]["fallback"][
                "conditional_fallback_candidate"
            ]["model_id"],
            "paid_benchmark_dispatch_allowed": cfg["paid_benchmark_dispatch_allowed"],
            "production_deployment_allowed": cfg["production_deployment_allowed"],
        },
        "challenge_freeze_verified": {
            "ok": challenge_ok,
            "file_count": challenge_count,
            "mismatches": challenge_mismatches,
        },
        "frozen_repo_artifacts": repo_hashes,
        "historical_14_databases": db_hashes,
    }


def write_freeze_manifest(repo_dir: Path = REPO_DIR) -> Dict[str, Any]:
    doc = build_freeze_manifest(repo_dir)
    out = repo_dir / "FROZEN_MODEL_SELECTION_MANIFEST.json"
    out.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    return doc


def verify_freeze_manifest(repo_dir: Path = REPO_DIR) -> Dict[str, Any]:
    mf_path = repo_dir / "FROZEN_MODEL_SELECTION_MANIFEST.json"
    if not mf_path.exists():
        raise FileNotFoundError(f"Missing freeze manifest: {mf_path}")
    mf = json.loads(mf_path.read_text(encoding="utf-8"))

    repo_diffs: List[str] = []
    for rel, exp in mf["frozen_repo_artifacts"].items():
        p = repo_dir / rel
        if not p.exists() or _sha256(p) != exp:
            repo_diffs.append(rel)

    db_diffs: List[str] = []
    for name, info in mf["historical_14_databases"].items():
        p = Path(info["path"])
        if not p.exists() or _sha256(p) != info["sha256"]:
            db_diffs.append(name)

    challenge_ok, challenge_count, challenge_mismatches = verify_challenge_freeze_manifest(repo_dir)
    ok = (len(repo_diffs) == 0) and (len(db_diffs) == 0) and challenge_ok
    return {
        "ok": ok,
        "repo_artifacts_checked": len(mf["frozen_repo_artifacts"]),
        "repo_artifact_diffs": repo_diffs,
        "historical_dbs_checked": len(mf["historical_14_databases"]),
        "historical_db_diffs": db_diffs,
        "challenge_files_checked": challenge_count,
        "challenge_mismatches": challenge_mismatches,
    }


if __name__ == "__main__":
    manifest = write_freeze_manifest()
    check = verify_freeze_manifest()
    print(json.dumps({"written": str(MANIFEST_PATH), "verification": check}, indent=2))

