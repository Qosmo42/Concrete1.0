"""Deterministic, explainable choice of the outside executor AND the individual model for one Sol engineering task.

Sol stays the planner and reviewer; Luna/Sol model routing is untouched. This module only decides which owner-authorized
outside executor (Codex, Claude Code, Antigravity) carries out a task, and with which model.

Inputs are facts, not opinions:
  - the task (scope paths, description, dependencies, Sol's optional recommendation);
  - for each executor: signed authorization, adapter registered, CLI present, sign-in and availability state, the model
    list its CLI gave for the signed-in account, and per-model quota where the CLI reports it;
  - GENUINE recorded outcomes only: verified results of runs of the real installed CLI (never test doubles or simulations),
    from this project and the owner's other authorized projects, plus run reliability and duration;
  - frozen benchmark results, kept separate and labelled with the harness they came from;
  - the owner's limits: privacy level, configured preference order, pinned models, an optional quota reserve (none unless set).

Rules:
  1. Hard limits first: not authorized, not installed, not signed in, usage-limited, privacy, missing capability, or a model
     whose quota group is used up (0% left) is never chosen. There is no reserve unless the owner sets one in
     executor_routing.json; with one set, a model whose group is below it is not chosen either.
  2. Evidence ranks only when it is real and sufficient: at least MIN_EVIDENCE genuine verified outcomes for that executor
     (and model) on tasks of the same category. Ranking uses the Wilson lower bound of the pass rate; ties go to reliability,
     then speed, then remaining quota. Benchmark results rank only with MIN_EVIDENCE evaluable runs of the same model family.
  3. Without enough evidence the choice is PROVISIONAL and says why: executor by Sol's recommendation, else the owner's
     order, else the fixed order; model by (a) the quota group with the most remaining quota, (b) the vendor's own published
     positioning where one exists (Anthropic: Opus for the most demanding work, Sonnet for balanced work), else the CLI's
     documented default family, and (c) a reasoning level matched to the task's complexity. None of this is a ranking.
  4. A model is sent only when the CLI listed it for a signed-in account (or the owner pinned it and the CLI listed it).
  5. Same inputs, same decision: the decision carries a hash of its inputs.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
import statistics
from dataclasses import asdict, dataclass
from pathlib import Path, PurePosixPath
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple
from integration.role_names import ARCHITECT

ROUTING_POLICY_VERSION = "executor-routing-v2"
MIN_EVIDENCE = 3
WILSON_Z = 1.96
DEFAULT_QUOTA_RESERVE = 0.0  # no reserve unless the owner sets `quota_reserve`; a group with 0% left is never used

DEFAULT_EXECUTOR_ORDER: Tuple[str, ...] = ("codex", "claude_code", "antigravity")

EXECUTOR_CAPABILITIES: Dict[str, frozenset] = {
    "codex": frozenset({"edit_files", "read_workspace"}),
    "claude_code": frozenset({"edit_files", "read_workspace"}),
    "antigravity": frozenset({"edit_files", "read_workspace"}),
}
EXECUTOR_DATA_LOCATION = {"codex": "VENDOR_CLOUD", "claude_code": "VENDOR_CLOUD", "antigravity": "VENDOR_CLOUD"}
EXECUTOR_COST_BASIS = {
    "codex": "SUBSCRIPTION_QUOTA (ChatGPT plan; no per-run price)",
    "claude_code": "SUBSCRIPTION_QUOTA (Claude plan; no per-run price)",
    "antigravity": "SUBSCRIPTION_QUOTA (Antigravity plan; AI-credit overage switched off by Deciplain)",
}
EXECUTOR_NAMES = {"codex": "Codex", "claude_code": "Claude Code", "antigravity": "Antigravity"}

# Vendor-published positioning, used ONLY to match a provisional choice to the task's reasoning need. Not a measured ranking.
# Anthropic documents Opus as its most capable model and Sonnet as the balance of capability and speed.
_PUBLISHED_TIERS: Dict[str, str] = {"claude-opus": "deep", "claude-sonnet": "balanced"}
# The Antigravity docs name Gemini 4 Neon the default model for new conversations on paid plans; they do not rank families.
_DOCUMENTED_DEFAULT_FAMILIES: Tuple[str, ...] = ("gemini-4-neon",)
# Multi-agent "Orchestrator" models are used only when the owner pins them or genuine evidence supports them.
_NOT_PROVISIONAL_PREFIXES: Tuple[str, ...] = ("gemini-pro-orchestrator",)
_EFFORTS = ("low", "medium", "high", "xhigh")
_EFFORT_FOR_COMPLEXITY = {"low": "medium", "medium": "high", "high": "xhigh"}
_SLUG_RE = re.compile(r"^(?P<family>.+?)-(?P<effort>low|medium|high|xhigh)$")

_EXT_CATEGORY = {
    ".py": "python_code", ".pyi": "python_code",
    ".ts": "frontend_code", ".tsx": "frontend_code", ".js": "frontend_code", ".jsx": "frontend_code",
    ".css": "frontend_code", ".scss": "frontend_code", ".html": "frontend_code", ".vue": "frontend_code",
    ".md": "documentation", ".rst": "documentation", ".txt": "documentation",
    ".json": "configuration", ".toml": "configuration", ".yaml": "configuration", ".yml": "configuration", ".ini": "configuration",
    ".sh": "shell_script", ".sql": "sql",
}


def classify_task(task: Mapping[str, Any]) -> Dict[str, Any]:
    """Category and complexity from the task's own scope and text (no model involved)."""
    scope = [str(p) for p in (task.get("scope_paths") or [])]
    cats = set()
    for p in scope:
        pp = PurePosixPath(p)
        if pp.parts and pp.parts[0] in ("tests", "test") or pp.name.startswith("test_"):
            cats.add("tests")
        else:
            cats.add(_EXT_CATEGORY.get(pp.suffix.lower(), "other_files"))
    category = cats.pop() if len(cats) == 1 else ("mixed" if cats else "unscoped")
    desc_len = len(str(task.get("description") or ""))
    deps = len(task.get("dependencies") or [])
    if len(scope) >= 4 or desc_len > 2000 or deps >= 3:
        complexity = "high"
    elif len(scope) <= 1 and desc_len <= 600 and deps == 0:
        complexity = "low"
    else:
        complexity = "medium"
    return {"category": category, "complexity": complexity, "required_capabilities": ["edit_files", "read_workspace"],
            "scope_file_count": len(scope), "dependency_count": deps}


def model_family(model_id: Optional[str]) -> Optional[str]:
    if not model_id:
        return None
    m = _SLUG_RE.match(model_id)
    return m.group("family") if m else model_id


def model_effort(model_id: Optional[str]) -> Optional[str]:
    m = _SLUG_RE.match(model_id or "")
    return m.group("effort") if m else None


@dataclass(frozen=True)
class ExecutorFacts:
    """Everything Deciplain knows about one executor at decision time. Unknown stays unknown."""

    agent_kind: str
    authorized: bool
    registered: bool
    binary_present: bool
    availability_status: str = "AVAILABLE"
    availability_detail: str = ""
    sign_in: str = "NOT_CHECKED"  # VERIFIED, UNVERIFIABLE, NOT_SIGNED_IN, NOT_CHECKED
    models: Optional[Tuple[str, ...]] = None  # None: this CLI offers no model list to Deciplain
    models_verified_for_account: bool = False
    excluded_reason: Optional[str] = None
    # slug -> {"group": str, "remaining_fraction": float, "reset_time": str|None}; None: the CLI reports no quota
    model_quota: Optional[Mapping[str, Mapping[str, Any]]] = None
    quota_checked_at: Optional[str] = None


@dataclass(frozen=True)
class EvidenceRecord:
    """One GENUINE outcome. Records from test doubles or simulations must never be built (see evidence_from_store_rows)."""

    agent_kind: str
    model_id: Optional[str]
    category: str
    passed: bool
    source: str
    run_completed: bool = True  # False: the run itself failed, crashed or hit a limit (counts for reliability only)
    duration_s: Optional[float] = None


@dataclass(frozen=True)
class BenchmarkRecord:
    """Frozen benchmark result for a model family, from a different harness (kept separate from executor evidence)."""

    model_family: str
    evaluable_runs: int
    passed_runs: int
    harness: str
    source: str


def wilson_lower_bound(passed: int, total: int, z: float = WILSON_Z) -> float:
    if total <= 0:
        return 0.0
    p = passed / total
    denom = 1 + z * z / total
    centre = p + z * z / (2 * total)
    margin = z * math.sqrt((p * (1 - p) + z * z / (4 * total)) / total)
    return max(0.0, (centre - margin) / denom)


def _stats(records: Sequence[EvidenceRecord]) -> Dict[str, Any]:
    verified = [r for r in records if r.run_completed]
    passed = sum(1 for r in verified if r.passed)
    durations = [r.duration_s for r in records if r.duration_s is not None]
    return {
        "verified_total": len(verified), "verified_passed": passed,
        "lower_bound": round(wilson_lower_bound(passed, len(verified)), 4) if verified else None,
        "runs_total": len(records),
        "reliability": round(len(verified) / len(records), 4) if records else None,
        "median_duration_s": round(statistics.median(durations), 1) if durations else None,
    }


def _quota_of(fx: ExecutorFacts, model_id: Optional[str]) -> Optional[Mapping[str, Any]]:
    if fx.model_quota is None or not model_id:
        return None
    return fx.model_quota.get(model_id)


def _pick_effort(slugs_by_effort: Mapping[str, str], wanted: str) -> Optional[str]:
    """The wanted reasoning level, else the nearest lower one, else the nearest higher one."""
    i = _EFFORTS.index(wanted)
    for e in list(reversed(_EFFORTS[: i + 1])) + list(_EFFORTS[i + 1:]):
        if e in slugs_by_effort:
            return slugs_by_effort[e]
    return None


def _provisional_model(fx: ExecutorFacts, options: Sequence[str], complexity: str) -> Tuple[Optional[str], str]:
    """Model choice without enough evidence. Returns (model, reason). Never invents a ranking."""
    fams: Dict[str, Dict[str, str]] = {}
    for m in options:
        mm = _SLUG_RE.match(m)
        if mm and not m.startswith(_NOT_PROVISIONAL_PREFIXES):
            fams.setdefault(mm.group("family"), {})[mm.group("effort")] = m
    if not fams:
        return None, "the executor's own default model (no listed model has a known reasoning level)"

    def quota(fam: str) -> Optional[Mapping[str, Any]]:
        return _quota_of(fx, next(iter(fams[fam].values())))

    def remaining(fam: str) -> float:
        q = quota(fam)
        return float(q["remaining_fraction"]) if q and q.get("remaining_fraction") is not None else -1.0

    best_rem = max(remaining(f) for f in fams)
    pool = sorted(f for f in fams if remaining(f) == best_rem)
    q0 = quota(pool[0])
    quota_note = (f"the {q0.get('group')} quota group has the most left ({best_rem:.0%})" if q0 and best_rem >= 0
                  else "the CLI reports no quota figures")
    need = "deep" if complexity == "high" else "balanced"
    tiered = [f for f in pool if any(f.startswith(p) for p in _PUBLISHED_TIERS)]
    if tiered:
        def tier(f: str) -> str:
            return next(v for p, v in _PUBLISHED_TIERS.items() if f.startswith(p))
        match = [f for f in tiered if tier(f) == need]
        fam = (match or tiered)[0]
        fam_note = (f"its vendor positions {fam} for {'the most demanding' if tier(fam) == 'deep' else 'balanced'} work "
                    f"and this task is {complexity} complexity")
    else:
        default = [f for f in pool if f in _DOCUMENTED_DEFAULT_FAMILIES]
        fam = (default or pool)[0]
        fam_note = (f"{fam} is the CLI's documented default family" if default else f"{fam} is first alphabetically in that group")
    wanted = _EFFORT_FOR_COMPLEXITY[complexity]
    slug = _pick_effort(fams[fam], wanted)
    got = model_effort(slug)
    level = (f"reasoning level {got} for a {complexity}-complexity task" if got == wanted
             else f"reasoning level {got}, the nearest the account lists to {wanted} for a {complexity}-complexity task")
    return slug, f"{quota_note}; {fam_note}; {level}"


def route_task(
    *,
    task: Mapping[str, Any],
    executors: Sequence[ExecutorFacts],
    evidence: Sequence[EvidenceRecord] = (),
    benchmark: Sequence[BenchmarkRecord] = (),
    preference_order: Sequence[str] = (),
    pinned_models: Optional[Mapping[str, str]] = None,
    executor_privacy: str = "standard",
    trigger: str = "TASK_START",
    quota_reserve: float = DEFAULT_QUOTA_RESERVE,
) -> Dict[str, Any]:
    """Returns the decision as a plain dict (stored as-is and shown to the owner)."""
    cls = classify_task(task)
    category, complexity = cls["category"], cls["complexity"]
    pinned = {str(k): str(v) for k, v in (pinned_models or {}).items() if v}
    sol_rec = str(task.get("recommended_execution_agent") or "").strip().lower() or None
    ev_list = [e for e in evidence if e.category == category]
    bench = {b.model_family: b for b in benchmark}

    candidates: List[Dict[str, Any]] = []
    for fx in executors:
        reasons: List[str] = []
        if fx.excluded_reason:
            reasons.append(fx.excluded_reason)
        if not fx.registered:
            reasons.append("ADAPTER_NOT_REGISTERED")
        if not fx.authorized:
            reasons.append("NOT_AUTHORIZED_BY_OWNER_POLICY")
        if not fx.binary_present:
            reasons.append("CLI_NOT_INSTALLED")
        if fx.availability_status != "AVAILABLE":
            reasons.append(f"AVAILABILITY_{fx.availability_status}")
        if fx.sign_in in ("UNVERIFIABLE", "NOT_SIGNED_IN"):
            reasons.append(f"SIGN_IN_{fx.sign_in}")
        if executor_privacy == "no_external_executors" and EXECUTOR_DATA_LOCATION.get(fx.agent_kind) != "LOCAL":
            reasons.append("PRIVACY_NO_EXTERNAL_EXECUTORS")
        missing = sorted(set(cls["required_capabilities"]) - set(EXECUTOR_CAPABILITIES.get(fx.agent_kind, frozenset())))
        if missing:
            reasons.append("MISSING_CAPABILITY:" + ",".join(missing))

        quota_excluded: List[str] = []
        options: List[str] = []
        if fx.models is not None and fx.models_verified_for_account:
            for m in fx.models:
                q = _quota_of(fx, m)
                rem = float(q["remaining_fraction"]) if q is not None and q.get("remaining_fraction") is not None else None
                if rem is not None and (rem <= 0.0 or rem < quota_reserve):
                    quota_excluded.append(m)
                else:
                    options.append(m)
        model_id: Optional[str] = None
        model_basis = "EXECUTOR_DEFAULT"
        model_reason = "the executor's own default model (the run records what it used, if the executor reports it)"
        if fx.agent_kind in pinned:
            want = pinned[fx.agent_kind]
            if fx.models is None or want not in fx.models:
                reasons.append(f"PINNED_MODEL_UNAVAILABLE:{want}")
            elif not fx.models_verified_for_account:
                reasons.append(f"PINNED_MODEL_NOT_VERIFIED_FOR_ACCOUNT:{want}")
            elif want in quota_excluded:
                q = _quota_of(fx, want) or {}
                rem = float(q.get("remaining_fraction") or 0)
                why = "PINNED_MODEL_QUOTA_EXHAUSTED" if rem <= 0.0 else "PINNED_MODEL_QUOTA_BELOW_OWNER_RESERVE"
                reasons.append(f"{why}:{want}:{rem:.0%}")
            else:
                model_id, model_basis, model_reason = want, "OWNER_PINNED", f"the owner pinned {want}"
        elif fx.models is not None and fx.models_verified_for_account and not options and quota_excluded:
            groups = sorted({str((_quota_of(fx, m) or {}).get("group")) for m in quota_excluded})
            used_up = all(float((_quota_of(fx, m) or {}).get("remaining_fraction") or 0) <= 0.0 for m in quota_excluded)
            reasons.append(("QUOTA_EXHAUSTED:" if used_up else "QUOTA_BELOW_OWNER_RESERVE:") + ",".join(groups))

        ev_exec = [e for e in ev_list if e.agent_kind == fx.agent_kind]
        per_model = {m: _stats([e for e in ev_exec if e.model_id == m]) for m in sorted({e.model_id for e in ev_exec if e.model_id})}
        exec_stats = _stats(ev_exec)
        if model_id is None and not reasons:
            usable = options if fx.models is not None and fx.models_verified_for_account else []
            ranked = [((s["lower_bound"] or 0), (s["reliability"] or 0), -(s["median_duration_s"] or 1e9), m)
                      for m, s in per_model.items() if s["verified_total"] >= MIN_EVIDENCE and m in usable]
            if ranked:
                ranked.sort(reverse=True)
                m = ranked[0][3]
                s = per_model[m]
                model_id, model_basis = m, "EVIDENCE"
                model_reason = f"{m} passed {s['verified_passed']} of {s['verified_total']} genuine verified {category} runs"
            else:
                bench_ranked = []
                demoted = {model_family(m) for m in usable
                           if (lambda b: b is not None and b.evaluable_runs >= MIN_EVIDENCE and b.passed_runs == 0)(bench.get(model_family(m) or ""))}
                for m in usable:
                    b = bench.get(model_family(m) or "")
                    if b and b.evaluable_runs >= MIN_EVIDENCE and b.passed_runs > 0:
                        bench_ranked.append((wilson_lower_bound(b.passed_runs, b.evaluable_runs), m, b))
                if demoted and any(model_family(m) not in demoted for m in usable):
                    usable = [m for m in usable if model_family(m) not in demoted]  # a family that failed every benchmark run is avoided
                if bench_ranked:
                    bench_ranked.sort(key=lambda t: (-t[0], t[1]))
                    _lb, fam_best, b = bench_ranked[0]
                    fam_opts = {model_effort(m) or "": m for m in usable if model_family(m) == model_family(fam_best)}
                    model_id = _pick_effort(fam_opts, _EFFORT_FOR_COMPLEXITY[complexity]) or fam_best
                    model_basis = "BENCHMARK_PROVISIONAL"
                    model_reason = (f"frozen benchmark ({b.harness}): {b.passed_runs} of {b.evaluable_runs} evaluable runs of "
                                    f"{b.model_family} passed; no genuine Deciplain evidence yet")
                elif usable:
                    model_id, model_reason = _provisional_model(fx, usable, complexity)
                    model_basis = "PROVISIONAL_RULE" if model_id else "EXECUTOR_DEFAULT"
        q = _quota_of(fx, model_id)
        b = bench.get(model_family(model_id) or "")
        bench_note = ({"model_family": b.model_family, "evaluable_runs": b.evaluable_runs, "passed_runs": b.passed_runs,
                       "harness": b.harness, "source": b.source, "ranks": b.evaluable_runs >= MIN_EVIDENCE} if b else None)
        candidates.append({
            "agent_kind": fx.agent_kind,
            "eligible": not reasons,
            "exclusion_reasons": reasons,
            "availability": fx.availability_status,
            "availability_detail": fx.availability_detail[:300],
            "sign_in": fx.sign_in,
            "models_listed": list(fx.models) if fx.models is not None else None,
            "models_verified_for_account": fx.models_verified_for_account,
            "models_excluded_for_quota": quota_excluded,
            "model_id": model_id,
            "model_basis": model_basis,
            "model_reason": model_reason,
            "model_quota": dict(q) if q else None,
            "quota_checked_at": fx.quota_checked_at,
            "cost_basis": EXECUTOR_COST_BASIS.get(fx.agent_kind, "UNKNOWN"),
            "data_location": EXECUTOR_DATA_LOCATION.get(fx.agent_kind, "UNKNOWN"),
            "evidence_passed": exec_stats["verified_passed"],
            "evidence_total": exec_stats["verified_total"],
            "evidence_lower_bound": exec_stats["lower_bound"],
            "reliability": exec_stats["reliability"],
            "median_duration_s": exec_stats["median_duration_s"],
            "evidence_by_model": per_model,
            "benchmark": bench_note,
        })

    eligible = [c for c in candidates if c["eligible"]]
    order = [k for k in preference_order if k] + [k for k in DEFAULT_EXECUTOR_ORDER if k not in preference_order]
    rank_of = {k: i for i, k in enumerate(order)}
    chosen: Optional[Dict[str, Any]] = None
    basis = "NO_ELIGIBLE_EXECUTOR"
    provisional = True

    def evkey(c: Dict[str, Any], s: Mapping[str, Any]) -> Tuple:
        rem = (c["model_quota"] or {}).get("remaining_fraction")
        return (-(s.get("lower_bound") or 0), -(s.get("reliability") or 0), s.get("median_duration_s") or 1e9,
                -(rem if rem is not None else 0), rank_of.get(c["agent_kind"], 99))

    with_model_evidence = [c for c in eligible if c["model_basis"] == "EVIDENCE"]
    with_exec_evidence = [c for c in eligible if c["evidence_total"] >= MIN_EVIDENCE]
    if with_model_evidence:
        with_model_evidence.sort(key=lambda c: evkey(c, c["evidence_by_model"][c["model_id"]]))
        chosen, basis, provisional = with_model_evidence[0], "VERIFIED_EVIDENCE", False
    elif with_exec_evidence:
        with_exec_evidence.sort(key=lambda c: evkey(c, {"lower_bound": c["evidence_lower_bound"], "reliability": c["reliability"],
                                                        "median_duration_s": c["median_duration_s"]}))
        chosen, basis = with_exec_evidence[0], "VERIFIED_EXECUTOR_EVIDENCE"
        provisional = chosen["model_basis"] in ("PROVISIONAL_RULE", "BENCHMARK_PROVISIONAL")
    elif eligible:
        rec = next((c for c in eligible if c["agent_kind"] == sol_rec), None)
        if rec is not None:
            chosen, basis = rec, "SOL_RECOMMENDATION_PROVISIONAL"
        else:
            eligible.sort(key=lambda c: rank_of.get(c["agent_kind"], 99))
            chosen = eligible[0]
            basis = "OWNER_ORDER_PROVISIONAL" if preference_order else "DEFAULT_ORDER_PROVISIONAL"

    inputs = {
        "policy": ROUTING_POLICY_VERSION, "task_id": task.get("task_id"), "task_revision": int(task.get("task_revision") or 0),
        "scope_paths": sorted(str(p) for p in (task.get("scope_paths") or [])), "sol_recommendation": sol_rec,
        "executors": [asdict(fx) for fx in executors],
        "evidence": sorted([asdict(e) for e in ev_list], key=lambda d: json.dumps(d, sort_keys=True, default=str)),
        "benchmark": sorted([asdict(b) for b in benchmark], key=lambda d: json.dumps(d, sort_keys=True)),
        "preference_order": list(preference_order), "pinned_models": pinned, "executor_privacy": executor_privacy,
        "trigger": trigger, "quota_reserve": quota_reserve,
    }
    inputs_sha = hashlib.sha256(json.dumps(inputs, sort_keys=True, default=str).encode("utf-8")).hexdigest()
    return {
        "policy_version": ROUTING_POLICY_VERSION,
        "task_id": str(task.get("task_id")),
        "task_revision": int(task.get("task_revision") or 0),
        "trigger": trigger,
        "category": category,
        "complexity": complexity,
        "required_capabilities": cls["required_capabilities"],
        "sol_recommendation": sol_rec,
        "executor_privacy": executor_privacy,
        "quota_reserve": quota_reserve,
        "chosen_agent_kind": chosen["agent_kind"] if chosen else None,
        "chosen_model_id": chosen["model_id"] if chosen else None,
        "model_basis": chosen["model_basis"] if chosen else "NONE",
        "basis": basis,
        "provisional": provisional,
        "candidates": candidates,
        "explanation": explain(chosen, basis, category, candidates, sol_rec),
        "inputs_sha256": inputs_sha,
    }


def explain(chosen: Optional[Dict[str, Any]], basis: str, category: str, candidates: Sequence[Dict[str, Any]], sol_rec: Optional[str]) -> str:
    """A short plain-language reason for the owner, built only from the decision's own facts."""
    names = EXECUTOR_NAMES
    excluded = [f"{names.get(c['agent_kind'], c['agent_kind'])} ({', '.join(c['exclusion_reasons'])})" for c in candidates if not c["eligible"]]
    tail = (" Not eligible: " + "; ".join(excluded) + ".") if excluded else ""
    if chosen is None:
        return f"No authorized executor can take this {category} task right now.{tail}"
    who = names.get(chosen["agent_kind"], chosen["agent_kind"])
    model = f" with {chosen['model_id']}" if chosen["model_id"] else " with its own default model"
    if basis == "VERIFIED_EVIDENCE":
        why = f"it has the strongest genuine verified record for this model on {category} tasks"
    elif basis == "VERIFIED_EXECUTOR_EVIDENCE":
        why = (f"it has the strongest genuine verified record on {category} tasks "
               f"({chosen['evidence_passed']} of {chosen['evidence_total']} passed Deciplain's own checks)")
    elif basis == "SOL_RECOMMENDATION_PROVISIONAL":
        why = f"{ARCHITECT} recommended it and there is not yet enough genuine verified evidence on {category} tasks to compare executors"
    elif basis == "OWNER_ORDER_PROVISIONAL":
        why = f"it is first in the owner's configured order; there is not yet enough genuine verified evidence on {category} tasks"
    else:
        why = f"it is first in the default order; there is not yet enough genuine verified evidence on {category} tasks" + (
            f" and {ARCHITECT}'s recommendation ({names.get(sol_rec, sol_rec)}) is not eligible" if sol_rec else "")
    model_why = f" Model: {chosen['model_reason']}." if chosen.get("model_reason") else ""
    b = chosen.get("benchmark")
    bench = (f" Benchmark note: {b['passed_runs']} of {b['evaluable_runs']} evaluable {b['model_family']} runs passed "
             f"({b['harness']}){'' if b['ranks'] else ', too few to rank'}." if b else "")
    return f"{who}{model}: {why}.{model_why}{bench}{tail}"


def evidence_from_store_rows(
    decisions: Sequence[Mapping[str, Any]],
    runs: Sequence[Mapping[str, Any]],
    *,
    source_label: str = "",
) -> List[EvidenceRecord]:
    """Genuine evidence only: a routing decision counts when the run it points to was the real installed CLI
    (execution_origin INSTALLED_CLI). Test doubles, substitutes and runs without a recorded origin never count.
    Verified outcomes count toward the pass rate; runs that failed, crashed or hit a limit count only against reliability."""
    runs_by_id = {str(r.get("run_id")): r for r in runs if r.get("run_id")}
    out: List[EvidenceRecord] = []
    for d in decisions:
        kind = d.get("chosen_agent_kind")
        run = runs_by_id.get(str(d.get("run_id") or ""))
        if not kind or run is None or str(run.get("execution_origin") or "") != "INSTALLED_CLI":
            continue
        outcome = str(d.get("outcome") or "")
        common = dict(agent_kind=str(kind), model_id=d.get("chosen_model_id"), category=str(d.get("category") or ""),
                      source=f"{source_label}routing_decision:{d.get('decision_id')}", duration_s=_duration(run))
        if outcome in ("VERIFIED_PASSED", "VERIFIED_FAILED"):
            out.append(EvidenceRecord(passed=outcome == "VERIFIED_PASSED", run_completed=True, **common))
        elif outcome.startswith("RUN_") and outcome != "RUN_COMPLETED":
            out.append(EvidenceRecord(passed=False, run_completed=False, **common))
    return out


def evidence_from_decisions(decisions: Sequence[Mapping[str, Any]]) -> List[EvidenceRecord]:
    """Kept for compatibility: without run records nothing can be shown to be genuine, so nothing counts."""
    del decisions
    return []


def _duration(run: Mapping[str, Any]) -> Optional[float]:
    from datetime import datetime

    try:
        a = datetime.fromisoformat(str(run.get("started_at_utc")).replace("Z", "+00:00"))
        b = datetime.fromisoformat(str(run.get("finished_at_utc")).replace("Z", "+00:00"))
        return max(0.0, (b - a).total_seconds())
    except (TypeError, ValueError):
        return None


BENCHMARK_SOURCE_RELPATH = "advanced_benchmark/results_stability_v2/composite_scores_v3.json"


def load_benchmark_evidence(repo_dir: Path) -> List[BenchmarkRecord]:
    """Reads the frozen benchmark aggregate (read-only). A run passes only with zero blockers. The benchmark measured
    one-shot patches through the FloodGate API in Luna/Sol roles, a different harness from agentic execution."""
    p = Path(repo_dir) / BENCHMARK_SOURCE_RELPATH
    try:
        raw = p.read_bytes()
        doc = json.loads(raw.decode("utf-8"))
    except (OSError, ValueError):
        return []
    sha = hashlib.sha256(raw).hexdigest()[:16]
    out: List[BenchmarkRecord] = []
    for model, agg in sorted((doc.get("aggregate_oneshot_stability") or {}).items()):
        if not isinstance(agg, dict):
            continue
        try:
            n = int(agg.get("n_evaluable") or 0)
            passed = int(agg.get("zero_blocker_runs") or 0)
        except (TypeError, ValueError):
            continue
        out.append(BenchmarkRecord(model_family=str(model), evaluable_runs=n, passed_runs=passed,
                                   harness=f"frozen FloodGate one-shot benchmark, {agg.get('role', '?')} role",
                                   source=f"{BENCHMARK_SOURCE_RELPATH}@sha256:{sha}"))
    return out
