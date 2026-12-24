"""Offline Replay-Based Verification Harness using captured benchmark artifacts.

Zero network calls. Zero paid API requests. Replays real captured Luna and Sol
submissions through the exact frozen configuration, R3 failover/safe-stop state
machine, Oracle v2.0.0 evaluators (including bubblewrap sandbox), bounded 1-turn
self-correction, and Human G1 authorization gates.
"""

from __future__ import annotations

from dataclasses import dataclass
import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

from integration.frozen_config import RoleModelConfig, load_frozen_system_config
from integration.orchestrator import (
    LocalSystemOrchestrator,
    TransportResult,
    WorkflowRunReport,
)

REPO_DIR = Path(__file__).resolve().parent.parent  # this source tree, wherever it is installed
ADV_DIR = REPO_DIR / "advanced_benchmark"
FF_RAW_OS = ADV_DIR / "full_fair" / "raw_oneshot"
FF_RAW_CORR = ADV_DIR / "full_fair" / "raw_correction"
SOL_RAW_OS = ADV_DIR / "sol_definitive" / "raw_oneshot"
SOL_RAW_CORR = ADV_DIR / "sol_definitive" / "raw_correction"


@dataclass(frozen=True)
class ReplayResponseSpec:
    """One scripted offline replay outcome for (model_id, turn_type)."""

    completed: bool
    http_status: Optional[int] = 200
    artifact_path: Optional[Path] = None
    response_text: Optional[str] = None
    error_message: Optional[str] = None
    provider_request_id: Optional[str] = None
    catalog_available: bool = True
    endpoint_supported: bool = True
    standard_tariff_verified: bool = True


class OfflineReplayTransport:
    """Strictly offline transport replaying captured responses or injected fault sequences."""

    def __init__(self, script: Dict[Tuple[str, str], Sequence[ReplayResponseSpec]]) -> None:
        self._queues: Dict[Tuple[str, str], List[ReplayResponseSpec]] = {
            k: list(v) for k, v in script.items()
        }
        self.call_log: List[Dict[str, Any]] = []

    def invoke(
        self,
        *,
        role: str,
        model: RoleModelConfig,
        turn_type: str,
        attempt_index: int,
        prompt_context: str,
    ) -> TransportResult:
        key = (model.model_id, turn_type)
        queue = self._queues.get(key)
        if not queue:
            raise AssertionError(
                f"Unexpected replay dispatch to ({model.model_id!r}, {turn_type!r}) on attempt {attempt_index} "
                f"(no scripted replay event configured)."
            )
        spec = queue.pop(0)
        text = spec.response_text or ""
        src = None
        if spec.artifact_path is not None:
            text = spec.artifact_path.read_text(encoding="utf-8")
            src = str(spec.artifact_path.relative_to(REPO_DIR))

        attempt_id = f"replay_{role}_{model.model_id}_{turn_type}_a{attempt_index}_{len(self.call_log) + 1}"
        self.call_log.append({
            "attempt_id": attempt_id,
            "role": role,
            "model_id": model.model_id,
            "turn_type": turn_type,
            "attempt_index": attempt_index,
            "completed": spec.completed,
            "http_status": spec.http_status,
            "source_artifact": src,
            "error_message": spec.error_message,
        })
        return TransportResult(
            model_id=model.model_id,
            attempt_id=attempt_id,
            http_status=spec.http_status,
            completed=spec.completed,
            response_text=text,
            error_message=spec.error_message,
            provider_request_id=spec.provider_request_id or f"replay-req-{len(self.call_log)}",
            is_live_paid_call=False,
            source_artifact=src,
            catalog_available=spec.catalog_available,
            endpoint_supported=spec.endpoint_supported,
            standard_tariff_verified=spec.standard_tariff_verified,
        )


def run_standard_replay_verification(*, sol_sandbox_runs: int = 3) -> Dict[str, Any]:
    """Executes the canonical offline replay verification suite across Luna and Sol."""
    cfg = load_frozen_system_config(verify_manifest=True)
    scenarios: Dict[str, WorkflowRunReport] = {}

    # 1. Luna Primary (deepseek-v4.1-flash): defective one-shot -> 1-turn self-correction -> 0 blockers -> G1 gate
    t1 = OfflineReplayTransport({
        ("deepseek-v4.1-flash", "oneshot"): [
            ReplayResponseSpec(completed=True, artifact_path=FF_RAW_OS / "ff_12_os_w2_deepseek-v4.1-flash_a1.txt"),
        ],
        ("deepseek-v4.1-flash", "correction"): [
            ReplayResponseSpec(completed=True, artifact_path=FF_RAW_CORR / "ff_47_corr_w2_deepseek-v4.1-flash_a2.txt"),
        ],
    })
    o1 = LocalSystemOrchestrator(cfg, t1, campaign_id="replay_luna_primary_correction")
    scenarios["luna_primary_self_correction_to_g1"] = o1.run_verified_workflow(
        role="luna", task_id="taskforge_luna_w2_replay"
    )

    # 2. Luna R3 Failover: 3 transient failures on deepseek-v4.1-flash -> qualified fallback glm-5.3-flash -> correction -> G1 gate
    t2 = OfflineReplayTransport({
        ("deepseek-v4.1-flash", "oneshot"): [
            ReplayResponseSpec(completed=False, http_status=503, error_message="HTTP 503 temporary upstream unavailable"),
            ReplayResponseSpec(completed=False, http_status=503, error_message="HTTP 503 temporary upstream unavailable"),
            ReplayResponseSpec(completed=False, http_status=503, error_message="HTTP 503 temporary upstream unavailable"),
        ],
        ("glm-5.3-flash", "oneshot"): [
            ReplayResponseSpec(completed=True, artifact_path=FF_RAW_OS / "ff_15_os_w2_glm-5.3-flash_a1.txt"),
        ],
        ("deepseek-v4.1-flash", "correction"): [
            ReplayResponseSpec(completed=False, http_status=503, error_message="HTTP 503 temporary upstream unavailable"),
            ReplayResponseSpec(completed=False, http_status=503, error_message="HTTP 503 temporary upstream unavailable"),
            ReplayResponseSpec(completed=False, http_status=503, error_message="HTTP 503 temporary upstream unavailable"),
        ],
        ("glm-5.3-flash", "correction"): [
            ReplayResponseSpec(completed=True, artifact_path=FF_RAW_CORR / "ff_46_corr_w2_glm-5.3-flash_a2.txt"),
        ],
    })
    o2 = LocalSystemOrchestrator(cfg, t2, campaign_id="replay_luna_r3_failover")
    scenarios["luna_r3_failover_to_glm53_flash"] = o2.run_verified_workflow(
        role="luna", task_id="taskforge_luna_failover_replay"
    )

    # 3. Sol Primary (glm-5.4): Wave 3 one-shot (84.524) -> 1-turn self-correction (100.0, 55/55, 0 blockers) -> G1 gate
    t3 = OfflineReplayTransport({
        ("glm-5.4", "oneshot"): [
            ReplayResponseSpec(completed=True, artifact_path=SOL_RAW_OS / "sd_12_os_w3_glm-5.4_a1.txt"),
        ],
        ("glm-5.4", "correction"): [
            ReplayResponseSpec(completed=True, artifact_path=SOL_RAW_CORR / "sd_21_corr_w3_glm-5.4_a1.txt"),
        ],
    })
    o3 = LocalSystemOrchestrator(cfg, t3, campaign_id="replay_sol_primary_zero_blocker")
    scenarios["sol_primary_glm54_100vc_to_g1"] = o3.run_verified_workflow(
        role="sol", task_id="taskforge_sol_w3_replay", sol_sandbox_runs=sol_sandbox_runs
    )

    # 4. Sol Primary (glm-5.4): Wave 2 persistent blocker after 1 correction turn -> safe operator escalation
    t4 = OfflineReplayTransport({
        ("glm-5.4", "oneshot"): [
            ReplayResponseSpec(completed=True, artifact_path=SOL_RAW_OS / "sd_08_os_w2_glm-5.4_a1.txt"),
        ],
        ("glm-5.4", "correction"): [
            ReplayResponseSpec(completed=True, artifact_path=SOL_RAW_CORR / "sd_19_corr_w2_glm-5.4_a1.txt"),
        ],
    })
    o4 = LocalSystemOrchestrator(cfg, t4, campaign_id="replay_sol_persistent_blocker")
    scenarios["sol_primary_glm54_persistent_blocker_alert"] = o4.run_verified_workflow(
        role="sol", task_id="taskforge_sol_w2_replay", sol_sandbox_runs=1
    )

    # 5. Sol R3 Safe Stop: 3 transient failures on glm-5.4 -> disabled gemini-4-argon NEVER dispatched -> SAFE_STOP_NO_QUALIFIED_FALLBACK
    t5 = OfflineReplayTransport({
        ("glm-5.4", "oneshot"): [
            ReplayResponseSpec(completed=False, http_status=200, error_message="Timeout error: stream timeout"),
            ReplayResponseSpec(completed=False, http_status=200, error_message="Timeout error: stream timeout"),
            ReplayResponseSpec(completed=False, http_status=200, error_message="Timeout error: stream timeout"),
        ],
    })
    o5 = LocalSystemOrchestrator(cfg, t5, campaign_id="replay_sol_safe_stop_disabled_fallback")
    scenarios["sol_r3_safe_stop_no_qualified_fallback"] = o5.run_verified_workflow(
        role="sol", task_id="taskforge_sol_safe_stop_replay"
    )

    summary = {}
    for name, rep in scenarios.items():
        summary[name] = {
            "status": rep.status.value,
            "role": rep.role,
            "active_model_id": rep.active_model_id,
            "failover_used": rep.failover_used,
            "turns_executed": rep.turns_executed,
            "correction_turns_used": rep.correction_turns_used,
            "attempts_dispatched": len(rep.attempt_observations),
            "verification_vcs": [v.vc for v in rep.verification_history],
            "verification_blockers": [v.blocker_count for v in rep.verification_history],
            "sandbox_deterministic": [v.sandbox_deterministic for v in rep.verification_history],
            "operator_alert_code": rep.operator_alert.alert_code if rep.operator_alert else None,
            "disabled_conditional_fallback": rep.operator_alert.disabled_conditional_fallback if rep.operator_alert else None,
            "human_g1_action": rep.human_approval_request.action if rep.human_approval_request else None,
            "human_g1_approved": rep.human_approval_request.approved if rep.human_approval_request else None,
            "live_api_dispatches": rep.live_api_dispatches,
            "manual_patch_repairs": rep.manual_patch_repairs,
        }
    return {
        "config_sha256": cfg.config_sha256,
        "total_live_api_dispatches": sum(r.live_api_dispatches for r in scenarios.values()),
        "scenarios": summary,
    }


if __name__ == "__main__":
    print(json.dumps(run_standard_replay_verification(sol_sandbox_runs=3), indent=2))

