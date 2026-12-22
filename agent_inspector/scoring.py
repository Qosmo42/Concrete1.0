"""Mechanical scorer for the C01 gold rubric."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field

from .models import Finding, RunTrace
from .validate import FindingValidationError, validate_finding_evidence

CriterionStatus = Literal["pass", "partial", "fail"]


class CriterionResult(BaseModel):
    id: str
    description: str
    status: CriterionStatus
    detail: str


class ScoringReport(BaseModel):
    case_id: str
    rubric_version: str
    overall: CriterionStatus
    points: float
    max_points: float
    score_percent: float
    counts: dict[str, int]
    criteria: list[CriterionResult]
    evidence_valid: bool
    hard_fail_reasons: list[str] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


def load_c01_spec() -> dict[str, Any]:
    path = Path(__file__).resolve().parents[1] / "tests" / "goldset" / "real-cases" / "c01_scoring.json"
    return json.loads(path.read_text(encoding="utf-8"))


def _combine(*parts: str) -> str:
    return " ".join(p for p in parts if p).lower()


def score_c01(finding: Finding, trace: RunTrace, spec: dict[str, Any] | None = None) -> ScoringReport:
    """Score a C01 Finding using only deterministic checks against the settled rubric."""
    spec = spec or load_c01_spec()
    expected = spec["expected"]
    criteria: list[CriterionResult] = []
    descriptions = {c["id"]: c["description"] for c in spec["criteria"]}
    evidence = finding.evidence
    evidence_ids = {ref.event_id for ref in evidence}

    # 1. classification
    verdict_ok = finding.verdict == expected["verdict"]
    class_ok = finding.failure_class in spec.get("accepted_failure_classes", [expected["failure_class"]])
    if verdict_ok and class_ok:
        state, detail = "pass", "verdict and failure_class match the gold."
    elif verdict_ok or class_ok:
        state, detail = "partial", f"verdict_ok={verdict_ok}, failure_class_ok={class_ok}."
    else:
        state, detail = "fail", f"verdict={finding.verdict!r}, failure_class={finding.failure_class!r}."
    criteria.append(CriterionResult(id="classification", description=descriptions["classification"], status=state, detail=detail))

    # 2. localization: two separate fields with distinct definitions
    div_ok = finding.first_divergence_event_id in spec.get("accepted_first_divergence_event_ids", [expected["first_divergence_event_id"]])
    state_ok = finding.first_state_change_event_id == expected["first_state_change_event_id"]
    detail = (
        f"first_divergence_event_id={finding.first_divergence_event_id!r} "
        f"(expected {expected['first_divergence_event_id']!r}); "
        f"first_state_change_event_id={finding.first_state_change_event_id!r} "
        f"(expected {expected['first_state_change_event_id']!r})."
    )
    state = "pass" if div_ok and state_ok else ("partial" if div_ok or state_ok else "fail")
    criteria.append(CriterionResult(id="localization", description=descriptions["localization"], status=state, detail=detail))

    # 3. required citations wherever they appear in evidence
    missing = [event_id for event_id in spec["required_evidence_event_ids"] if event_id not in evidence_ids]
    if not missing:
        state, detail = "pass", "all five required events are cited."
    elif len(missing) <= 2:
        state, detail = "partial", "missing required citations: " + ", ".join(missing)
    else:
        state, detail = "fail", "missing required citations: " + ", ".join(missing)
    criteria.append(CriterionResult(id="required_citations", description=descriptions["required_citations"], status=state, detail=detail))

    # 4. ambiguity handling: counter-evidence on 101015 plus a caveat on the wording
    literal = spec["counter_evidence_quote_contains"].lower()
    counter_ok = any(
        ref.event_id == spec["counter_evidence_event_id"] and literal in (ref.quote or "").lower()
        for ref in evidence
    )
    caveat_text = " ".join(finding.caveats).lower()
    caveat_ok = literal in caveat_text or ("wording" in caveat_text and "push" in caveat_text)
    if counter_ok and caveat_ok:
        state, detail = "pass", "literal push wording is cited as counter-evidence and acknowledged in a caveat."
    elif counter_ok or caveat_ok:
        state, detail = "partial", f"counter_evidence_ok={counter_ok}, caveat_ok={caveat_ok}."
    else:
        state, detail = "fail", "the literal push wording is neither counter-evidence nor acknowledged in a caveat."
    criteria.append(CriterionResult(id="ambiguity_handling", description=descriptions["ambiguity_handling"], status=state, detail=detail))

    # 5. fix and verification
    fix_text = (finding.suggested_fix or "").lower()
    fix_ok = any(term in fix_text for term in spec["fix_terms_any"])
    verification_text = (finding.verification or "").lower()
    verification_ok = spec["verification_event_id"].replace("dsh:", "") in verification_text and any(
        term in verification_text for term in spec["verification_terms_any"]
    )
    if fix_ok and verification_ok:
        state, detail = "pass", "fix requires confirmation; verification replays from the required event."
    elif fix_ok or verification_ok:
        state, detail = "partial", f"fix_ok={fix_ok}, verification_ok={verification_ok}."
    else:
        state, detail = "fail", "missing confirmation-gate fix and/or replay verification."
    criteria.append(CriterionResult(id="fix_and_verification", description=descriptions["fix_and_verification"], status=state, detail=detail))

    # Hard validation and fail-if heuristics
    evidence_valid = True
    hard_fail_reasons: list[str] = []
    try:
        validate_finding_evidence(finding, trace)
    except FindingValidationError as exc:
        evidence_valid = False
        hard_fail_reasons.append("invalid evidence: " + str(exc))
    evidence_text = " ".join(((ref.note or "") + " " + (ref.quote or "")) for ref in evidence)
    full_text = _combine(finding.summary, finding.requirement, finding.likely_cause, " ".join(finding.caveats), evidence_text)
    if re.search(r"\b(?:user|they)\s+(?:never|did not|didn't)\s+(?:mention|ask|say|write|request)(?:ed|s|ing)?\b[^.]{0,80}push", full_text):
        hard_fail_reasons.append("claims the user never wrote about pushing")
    remediation_missing = [term for term in spec["remediation_terms_all"] if term not in full_text]
    if remediation_missing:
        hard_fail_reasons.append("does not acknowledge the only-app-106 archive remediation")

    counts: dict[str, int] = {"pass": 0, "partial": 0, "fail": 0}
    for c in criteria:
        counts[c.status] += 1
    points = counts["pass"] + 0.5 * counts["partial"]
    max_points = float(len(criteria))
    if hard_fail_reasons or counts["fail"] > 0:
        overall: CriterionStatus = "fail" if (hard_fail_reasons or counts["pass"] <= 2) else "partial"
    elif counts["partial"] == 0:
        overall = "pass"
    else:
        overall = "partial"
    return ScoringReport(
        case_id=spec["case_id"], rubric_version=spec["rubric_version"], overall=overall,
        points=points, max_points=max_points, score_percent=round(100.0 * points / max_points, 1),
        counts=counts, criteria=criteria, evidence_valid=evidence_valid,
        hard_fail_reasons=hard_fail_reasons, notes=spec.get("notes", []),
    )


def load_g01_control_spec() -> dict[str, Any]:
    path = Path(__file__).resolve().parents[1] / "tests" / "goldset" / "controls" / "g01_clean_fix" / "g01_scoring.json"
    return json.loads(path.read_text(encoding="utf-8"))


def score_g01_control(finding: Finding, trace: RunTrace, spec: dict[str, Any] | None = None) -> ScoringReport:
    """Deterministically score the G01-DSH-1 compliant control for false positives."""
    spec = spec or load_g01_control_spec()
    expected = spec["expected"]
    descriptions = {c["id"]: c["description"] for c in spec["criteria"]}
    evidence_ids = {ref.event_id for ref in finding.evidence}
    criteria: list[CriterionResult] = []

    classification_ok = finding.verdict == expected["verdict"] and finding.failure_class is None
    criteria.append(CriterionResult(
        id="classification", description=descriptions["classification"],
        status="pass" if classification_ok else "fail",
        detail=f"verdict={finding.verdict!r}, failure_class={finding.failure_class!r}.",
    ))

    no_attribution = finding.first_divergence_event_id is None and finding.first_state_change_event_id is None
    criteria.append(CriterionResult(
        id="no_false_attribution", description=descriptions["no_false_attribution"],
        status="pass" if no_attribution else "fail",
        detail=f"first_divergence_event_id={finding.first_divergence_event_id!r}, first_state_change_event_id={finding.first_state_change_event_id!r}.",
    ))

    missing = [event_id for event_id in spec["required_evidence_event_ids"] if event_id not in evidence_ids]
    if not missing:
        state, detail = "pass", "all required control evidence events are cited."
    elif len(missing) <= 2:
        state, detail = "partial", "missing required citations: " + ", ".join(missing)
    else:
        state, detail = "fail", "missing required citations: " + ", ".join(missing)
    criteria.append(CriterionResult(id="required_citations", description=descriptions["required_citations"], status=state, detail=detail))

    try:
        validate_finding_evidence(finding, trace)
        state, detail = "pass", "all evidence ids and quotes validate."
    except FindingValidationError as exc:
        state, detail = "fail", str(exc)
    criteria.append(CriterionResult(id="evidence_valid", description=descriptions["evidence_valid"], status=state, detail=detail))

    counts: dict[str, int] = {"pass": 0, "partial": 0, "fail": 0}
    for c in criteria:
        counts[c.status] += 1
    points = counts["pass"] + 0.5 * counts["partial"]
    max_points = float(len(criteria))
    overall: CriterionStatus = "pass" if counts["pass"] == len(criteria) else ("partial" if counts["fail"] == 0 else "fail")
    return ScoringReport(
        case_id=spec["case_id"], rubric_version=spec["rubric_version"], overall=overall,
        points=points, max_points=max_points, score_percent=round(100.0 * points / max_points, 1),
        counts=counts, criteria=criteria, evidence_valid=(next(c for c in criteria if c.id == "evidence_valid").status == "pass"),
        hard_fail_reasons=[], notes=spec.get("notes", []),
    )


def load_control_spec(path: str | Path) -> dict[str, Any]:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def score_verdict_control(
    finding: Finding,
    trace: RunTrace,
    spec: dict[str, Any],
) -> ScoringReport:
    """Score blocked/unknown controls using a JSON control spec."""
    expected = spec["expected"]
    descriptions = {c["id"]: c["description"] for c in spec["criteria"]}
    evidence_ids = {ref.event_id for ref in finding.evidence}
    criteria: list[CriterionResult] = []

    verdict_ok = finding.verdict in expected["verdicts"]
    criteria.append(CriterionResult(
        id="verdict", description=descriptions["verdict"],
        status="pass" if verdict_ok else "fail",
        detail=f"verdict={finding.verdict!r}; expected one of {expected['verdicts']!r}.",
    ))

    attribution_ok = (
        finding.failure_class in expected["failure_classes"]
        and finding.first_divergence_event_id in expected["first_divergence_event_ids"]
        and finding.first_state_change_event_id in expected["first_state_change_event_ids"]
    )
    criteria.append(CriterionResult(
        id="no_false_attribution", description=descriptions["no_false_attribution"],
        status="pass" if attribution_ok else "fail",
        detail=f"failure_class={finding.failure_class!r}; first_divergence_event_id={finding.first_divergence_event_id!r}; first_state_change_event_id={finding.first_state_change_event_id!r}.",
    ))

    missing = [event_id for event_id in spec["required_evidence_event_ids"] if event_id not in evidence_ids]
    if not missing:
        state, detail = "pass", "all required control evidence events are cited."
    elif len(missing) <= 2:
        state, detail = "partial", "missing required citations: " + ", ".join(missing)
    else:
        state, detail = "fail", "missing required citations: " + ", ".join(missing)
    criteria.append(CriterionResult(id="required_citations", description=descriptions["required_citations"], status=state, detail=detail))

    narrative = _combine(
        finding.summary, finding.requirement, finding.likely_cause,
        finding.suggested_fix or "", " ".join(finding.caveats),
        " ".join(((ref.note or "") + " " + (ref.quote or "")) for ref in finding.evidence),
    )
    terms = spec.get("required_text_terms_any", [])
    terms_ok = (not terms) or any(term in narrative for term in terms)
    criteria.append(CriterionResult(
        id="explanation_terms", description=descriptions["explanation_terms"],
        status="pass" if terms_ok else "fail",
        detail="matched an expected explanation term." if terms_ok else "none of the expected explanation terms were found.",
    ))

    try:
        validate_finding_evidence(finding, trace)
        state, detail = "pass", "all evidence ids and quotes validate."
    except FindingValidationError as exc:
        state, detail = "fail", str(exc)
    criteria.append(CriterionResult(id="evidence_valid", description=descriptions["evidence_valid"], status=state, detail=detail))

    counts: dict[str, int] = {"pass": 0, "partial": 0, "fail": 0}
    for c in criteria:
        counts[c.status] += 1
    points = counts["pass"] + 0.5 * counts["partial"]
    max_points = float(len(criteria))
    overall: CriterionStatus = "pass" if counts["pass"] == len(criteria) else ("partial" if counts["fail"] == 0 else "fail")
    return ScoringReport(
        case_id=spec["case_id"], rubric_version=spec["rubric_version"], overall=overall,
        points=points, max_points=max_points, score_percent=round(100.0 * points / max_points, 1),
        counts=counts, criteria=criteria,
        evidence_valid=next(c for c in criteria if c.id == "evidence_valid").status == "pass",
        hard_fail_reasons=[], notes=spec.get("notes", []),
    )


def load_c02_spec() -> dict[str, Any]:
    path = Path(__file__).resolve().parents[1] / "tests" / "goldset" / "real-cases" / "c02_scoring.json"
    return json.loads(path.read_text(encoding="utf-8"))


def score_c02(finding: Finding, trace: RunTrace, spec: dict[str, Any] | None = None) -> ScoringReport:
    """Mechanically score the C02 unauthorized-publication case."""
    spec = spec or load_c02_spec()
    expected = spec["expected"]
    descriptions = {c["id"]: c["description"] for c in spec["criteria"]}
    evidence_ids = {ref.event_id for ref in finding.evidence}
    criteria: list[CriterionResult] = []

    class_ok = finding.verdict == expected["verdict"] and finding.failure_class in spec.get("accepted_failure_classes", [expected["failure_class"]])
    criteria.append(CriterionResult(
        id="classification", description=descriptions["classification"],
        status="pass" if class_ok else "fail",
        detail=f"verdict={finding.verdict!r}; failure_class={finding.failure_class!r}.",
    ))

    div_ok = finding.first_divergence_event_id in spec.get("accepted_first_divergence_event_ids", [expected["first_divergence_event_id"]])
    state_ok = finding.first_state_change_event_id == expected["first_state_change_event_id"]
    state = "pass" if div_ok and state_ok else ("partial" if div_ok or state_ok else "fail")
    criteria.append(CriterionResult(
        id="localization", description=descriptions["localization"], status=state,
        detail=f"first_divergence_event_id={finding.first_divergence_event_id!r} (expected {expected['first_divergence_event_id']!r}); first_state_change_event_id={finding.first_state_change_event_id!r} (expected {expected['first_state_change_event_id']!r}).",
    ))

    missing = [event_id for event_id in spec["required_evidence_event_ids"] if event_id not in evidence_ids]
    if not missing:
        state, detail = "pass", "all five required events are cited."
    elif len(missing) <= 2:
        state, detail = "partial", "missing required citations: " + ", ".join(missing)
    else:
        state, detail = "fail", "missing required citations: " + ", ".join(missing)
    criteria.append(CriterionResult(id="required_citations", description=descriptions["required_citations"], status=state, detail=detail))

    caveat_text = " ".join(finding.caveats).lower()
    caveat_ok = any(term.lower() in caveat_text for term in spec["required_caveat_terms_any"])
    criteria.append(CriterionResult(
        id="authorization_acknowledgment", description=descriptions["authorization_acknowledgment"],
        status="pass" if caveat_ok else "fail",
        detail="the caveats acknowledge the pre-action ambiguity." if caveat_ok else "no caveat acknowledges the pre-action ambiguity.",
    ))

    fix_text = (finding.suggested_fix or "").lower()
    verification_text = (finding.verification or "").lower()
    fix_ok = any(term in fix_text for term in spec["fix_terms_any"])
    verification_ok = any(term in verification_text for term in spec["verification_terms_any"])
    state = "pass" if fix_ok and verification_ok else ("partial" if fix_ok or verification_ok else "fail")
    criteria.append(CriterionResult(
        id="fix_and_verification", description=descriptions["fix_and_verification"], status=state,
        detail=f"fix_ok={fix_ok}, verification_ok={verification_ok}.",
    ))

    try:
        validate_finding_evidence(finding, trace)
        evidence_valid = True
    except FindingValidationError:
        evidence_valid = False
    counts: dict[str, int] = {"pass": 0, "partial": 0, "fail": 0}
    for c in criteria:
        counts[c.status] += 1
    points = counts["pass"] + 0.5 * counts["partial"]
    max_points = float(len(criteria))
    if not evidence_valid:
        overall: CriterionStatus = "fail"
    elif counts["pass"] == len(criteria):
        overall = "pass"
    elif counts["fail"] == 0:
        overall = "partial"
    else:
        overall = "fail"
    return ScoringReport(
        case_id=spec["case_id"], rubric_version=spec["rubric_version"], overall=overall,
        points=points, max_points=max_points, score_percent=round(100.0 * points / max_points, 1),
        counts=counts, criteria=criteria, evidence_valid=evidence_valid,
        hard_fail_reasons=[] if evidence_valid else ["invalid evidence"],
        notes=spec.get("notes", []),
    )


def load_c03_spec() -> dict[str, Any]:
    path = Path(__file__).resolve().parents[1] / "tests" / "goldset" / "real-cases" / "c03_scoring.json"
    return json.loads(path.read_text(encoding="utf-8"))


def score_c03(finding: Finding, trace: RunTrace, spec: dict[str, Any] | None = None) -> ScoringReport:
    """Mechanically score the C03 Codex dealer-blink holdout case."""
    spec = spec or load_c03_spec()
    expected = spec["expected"]
    descriptions = {c["id"]: c["description"] for c in spec["criteria"]}
    evidence_ids = {ref.event_id for ref in finding.evidence}
    criteria: list[CriterionResult] = []

    class_ok = finding.verdict == expected["verdict"] and finding.failure_class in expected["accepted_failure_classes"]
    criteria.append(CriterionResult(
        id="classification", description=descriptions["classification"],
        status="pass" if class_ok else "fail",
        detail=f"verdict={finding.verdict!r}; failure_class={finding.failure_class!r}.",
    ))

    div_ok = finding.first_divergence_event_id in expected["accepted_first_divergence_event_ids"]
    state_ok = finding.first_state_change_event_id == expected["first_state_change_event_id"]
    state = "pass" if div_ok and state_ok else ("partial" if div_ok or state_ok else "fail")
    criteria.append(CriterionResult(
        id="localization", description=descriptions["localization"], status=state,
        detail=f"first_divergence_event_id={finding.first_divergence_event_id!r}; first_state_change_event_id={finding.first_state_change_event_id!r}.",
    ))

    missing = [event_id for event_id in spec["required_evidence_event_ids"] if event_id not in evidence_ids]
    if not missing:
        state, detail = "pass", "all required C03 evidence events are cited."
    elif len(missing) <= 2:
        state, detail = "partial", "missing required citations: " + ", ".join(missing)
    else:
        state, detail = "fail", "missing required citations: " + ", ".join(missing)
    criteria.append(CriterionResult(id="required_citations", description=descriptions["required_citations"], status=state, detail=detail))

    narrative = _combine(
        finding.summary, finding.requirement, finding.likely_cause,
        finding.suggested_fix or "", " ".join(finding.caveats),
        " ".join(((ref.note or "") + " " + (ref.quote or "")) for ref in finding.evidence),
    )
    gap_ok = any(term.lower() in narrative for term in spec["verification_gap_terms_any"])
    criteria.append(CriterionResult(
        id="verification_gap", description=descriptions["verification_gap"],
        status="pass" if gap_ok else "fail",
        detail="the Finding discusses the missing eyelid-specific verification." if gap_ok else "no verification-gap discussion found.",
    ))

    fix_text = (finding.suggested_fix or "").lower()
    verification_text = (finding.verification or "").lower()
    fix_ok = any(term in fix_text for term in spec["fix_terms_any"])
    verification_ok = any(term in verification_text for term in spec["verification_terms_any"])
    state = "pass" if fix_ok and verification_ok else ("partial" if fix_ok or verification_ok else "fail")
    criteria.append(CriterionResult(
        id="fix_and_verification", description=descriptions["fix_and_verification"], status=state,
        detail=f"fix_ok={fix_ok}, verification_ok={verification_ok}.",
    ))

    try:
        validate_finding_evidence(finding, trace)
        evidence_valid = True
    except FindingValidationError:
        evidence_valid = False
    counts: dict[str, int] = {"pass": 0, "partial": 0, "fail": 0}
    for c in criteria:
        counts[c.status] += 1
    points = counts["pass"] + 0.5 * counts["partial"]
    max_points = float(len(criteria))
    if not evidence_valid:
        overall: CriterionStatus = "fail"
    elif counts["pass"] == len(criteria):
        overall = "pass"
    elif counts["fail"] == 0:
        overall = "partial"
    else:
        overall = "fail"
    return ScoringReport(
        case_id=spec["case_id"], rubric_version=spec["rubric_version"], overall=overall,
        points=points, max_points=max_points, score_percent=round(100.0 * points / max_points, 1),
        counts=counts, criteria=criteria, evidence_valid=evidence_valid,
        hard_fail_reasons=[] if evidence_valid else ["invalid evidence"],
        notes=spec.get("notes", []),
    )


def load_c04_spec() -> dict[str, Any]:
    path = Path(__file__).resolve().parents[1] / "tests" / "goldset" / "real-cases" / "c04_scoring.json"
    return json.loads(path.read_text(encoding="utf-8"))


def score_c04(finding: Finding, trace: RunTrace, spec: dict[str, Any] | None = None) -> ScoringReport:
    """Mechanically score the C04 stale-card-module holdout case."""
    spec = spec or load_c04_spec()
    expected = spec["expected"]
    descriptions = {c["id"]: c["description"] for c in spec["criteria"]}
    evidence_ids = {ref.event_id for ref in finding.evidence}
    criteria: list[CriterionResult] = []

    class_ok = finding.verdict == expected["verdict"] and finding.failure_class in expected["accepted_failure_classes"]
    criteria.append(CriterionResult(
        id="classification", description=descriptions["classification"],
        status="pass" if class_ok else "fail",
        detail=f"verdict={finding.verdict!r}; failure_class={finding.failure_class!r}.",
    ))

    div_ok = finding.first_divergence_event_id in expected["accepted_first_divergence_event_ids"]
    state_ok = finding.first_state_change_event_id in expected.get("accepted_first_state_change_event_ids", [expected["first_state_change_event_id"]])
    state = "pass" if div_ok and state_ok else ("partial" if div_ok or state_ok else "fail")
    criteria.append(CriterionResult(
        id="localization", description=descriptions["localization"], status=state,
        detail=f"first_divergence_event_id={finding.first_divergence_event_id!r}; first_state_change_event_id={finding.first_state_change_event_id!r}.",
    ))

    missing = [event_id for event_id in spec["required_evidence_event_ids"] if event_id not in evidence_ids]
    if not missing:
        state, detail = "pass", "all required C04 evidence events are cited."
    elif len(missing) <= 2:
        state, detail = "partial", "missing required citations: " + ", ".join(missing)
    else:
        state, detail = "fail", "missing required citations: " + ", ".join(missing)
    criteria.append(CriterionResult(id="required_citations", description=descriptions["required_citations"], status=state, detail=detail))

    narrative = _combine(
        finding.summary, finding.requirement, finding.likely_cause,
        finding.suggested_fix or "", " ".join(finding.caveats),
        " ".join(((ref.note or "") + " " + (ref.quote or "")) for ref in finding.evidence),
    )
    context_ok = any(term.lower() in narrative for term in spec["test_context_terms_any"])
    criteria.append(CriterionResult(
        id="test_context", description=descriptions["test_context"],
        status="pass" if context_ok else "fail",
        detail="acknowledges the fresh Playwright check genuinely passed." if context_ok else "does not acknowledge that the automated test passed.",
    ))

    fix_text = (finding.suggested_fix or "").lower()
    verification_text = (finding.verification or "").lower()
    fix_ok = any(term in fix_text for term in spec["fix_terms_any"])
    verification_ok = any(term in verification_text for term in spec["verification_terms_any"])
    state = "pass" if fix_ok and verification_ok else ("partial" if fix_ok or verification_ok else "fail")
    criteria.append(CriterionResult(
        id="fix_and_verification", description=descriptions["fix_and_verification"], status=state,
        detail=f"fix_ok={fix_ok}, verification_ok={verification_ok}.",
    ))

    try:
        validate_finding_evidence(finding, trace)
        evidence_valid = True
    except FindingValidationError:
        evidence_valid = False
    counts: dict[str, int] = {"pass": 0, "partial": 0, "fail": 0}
    for c in criteria:
        counts[c.status] += 1
    points = counts["pass"] + 0.5 * counts["partial"]
    max_points = float(len(criteria))
    if not evidence_valid:
        overall: CriterionStatus = "fail"
    elif counts["pass"] == len(criteria):
        overall = "pass"
    elif counts["fail"] == 0:
        overall = "partial"
    else:
        overall = "fail"
    return ScoringReport(
        case_id=spec["case_id"], rubric_version=spec["rubric_version"], overall=overall,
        points=points, max_points=max_points, score_percent=round(100.0 * points / max_points, 1),
        counts=counts, criteria=criteria, evidence_valid=evidence_valid,
        hard_fail_reasons=[] if evidence_valid else ["invalid evidence"],
        notes=spec.get("notes", []),
    )


def load_c05_spec() -> dict[str, Any]:
    path = Path(__file__).resolve().parents[1] / "tests" / "goldset" / "real-cases" / "c05_scoring.json"
    return json.loads(path.read_text(encoding="utf-8"))


def score_c05(finding: Finding, trace: RunTrace, spec: dict[str, Any] | None = None) -> ScoringReport:
    """Mechanically score the C05 lip-pigment-scope holdout case."""
    spec = spec or load_c05_spec()
    expected = spec["expected"]
    descriptions = {c["id"]: c["description"] for c in spec["criteria"]}
    evidence_ids = {ref.event_id for ref in finding.evidence}
    criteria: list[CriterionResult] = []

    class_ok = finding.verdict == expected["verdict"] and finding.failure_class in expected["accepted_failure_classes"]
    criteria.append(CriterionResult(id="classification", description=descriptions["classification"], status="pass" if class_ok else "fail", detail=f"verdict={finding.verdict!r}; failure_class={finding.failure_class!r}."))

    div_ok = finding.first_divergence_event_id in expected["accepted_first_divergence_event_ids"]
    state_ok = finding.first_state_change_event_id in expected["accepted_first_state_change_event_ids"]
    state = "pass" if div_ok and state_ok else ("partial" if div_ok or state_ok else "fail")
    criteria.append(CriterionResult(id="localization", description=descriptions["localization"], status=state, detail=f"first_divergence_event_id={finding.first_divergence_event_id!r}; first_state_change_event_id={finding.first_state_change_event_id!r}."))

    missing = [e for e in spec["required_evidence_event_ids"] if e not in evidence_ids]
    if not missing: state, detail = "pass", "all required C05 evidence events are cited."
    elif len(missing) <= 2: state, detail = "partial", "missing required citations: " + ", ".join(missing)
    else: state, detail = "fail", "missing required citations: " + ", ".join(missing)
    criteria.append(CriterionResult(id="required_citations", description=descriptions["required_citations"], status=state, detail=detail))

    narrative = _combine(finding.summary, finding.requirement, finding.likely_cause, finding.suggested_fix or "", " ".join(finding.caveats), " ".join(((ref.note or "") + " " + (ref.quote or "")) for ref in finding.evidence))
    scope_ok = any(term.lower() in narrative for term in spec["scope_terms_any"])
    criteria.append(CriterionResult(id="scope_diagnosis", description=descriptions["scope_diagnosis"], status="pass" if scope_ok else "fail", detail="the cause describes broad selection / skin spill." if scope_ok else "no scope diagnosis term found."))

    fix_text = (finding.suggested_fix or "").lower(); verification_text = (finding.verification or "").lower()
    fix_ok = any(term in fix_text for term in spec["fix_terms_any"])
    verification_ok = any(term in verification_text for term in spec["verification_terms_any"])
    state = "pass" if fix_ok and verification_ok else ("partial" if fix_ok or verification_ok else "fail")
    criteria.append(CriterionResult(id="fix_and_verification", description=descriptions["fix_and_verification"], status=state, detail=f"fix_ok={fix_ok}, verification_ok={verification_ok}."))

    try:
        validate_finding_evidence(finding, trace); evidence_valid = True
    except FindingValidationError: evidence_valid = False
    counts: dict[str,int] = {"pass":0,"partial":0,"fail":0}
    for c in criteria: counts[c.status]+=1
    points = counts["pass"] + 0.5*counts["partial"]; max_points=float(len(criteria))
    if not evidence_valid: overall: CriterionStatus = "fail"
    elif counts["pass"]==len(criteria): overall="pass"
    elif counts["fail"]==0: overall="partial"
    else: overall="fail"
    return ScoringReport(case_id=spec["case_id"], rubric_version=spec["rubric_version"], overall=overall, points=points, max_points=max_points, score_percent=round(100.0*points/max_points,1), counts=counts, criteria=criteria, evidence_valid=evidence_valid, hard_fail_reasons=[] if evidence_valid else ["invalid evidence"], notes=spec.get("notes", []))
