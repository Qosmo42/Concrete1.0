"""Trusted Local Operator CLI for the Luna-Sol Local Orchestrator.

Provides a minimal, scriptable local operator interface (zero manual SQLite editing,
no elaborate frontend) using a host-local POSIX 0600 HMAC-SHA256 operator key boundary
(`TrustedLocalOperatorBoundary`) so a plain string such as `human_operator_local` or a
model-generated actor name is NEVER sufficient proof of human authorization.

Supported commands:
  - init-operator-key
  - project create | inspect
  - plan inspect
  - run start | step | pause | stop | resume
  - tasks inspect
  - artifacts inspect
  - decision approve | reject
  - hold trigger | clarify | inspect | release
  - incidents inspect
  - recovery report | verify | restore
  - spending inspect | reconcile
  - auth grant | inspect | revoke
  - agents probe | grant | grants | revoke | runs | events | check-isolation | availability | handoffs | restore-verify | restore-apply
  - service run | status | logs | pause | resume | stop | wakeup | render-systemd
"""

from __future__ import annotations

import argparse
import getpass
import json
import httpx
import os
from pathlib import Path
import sys
from typing import Any, Dict, List, Optional, Sequence

from integration.antigravity_adapter import AntigravityAgentAdapter, resolve_antigravity_profile_home
from integration.claude_code_adapter import ClaudeCodeAgentAdapter
from integration.codex_adapter import CodexAgentAdapter
from integration.external_agent_controller import ExternalAgentController
from integration.frozen_config import FrozenSystemConfig, load_frozen_system_config
from integration.live_floodgate_transport import (
    LiveFloodgateWorkflowTransport,
    OFFICIAL_PAYG_CATALOG_URL,
    OFFICIAL_USAGE_TOKEN_URL,
    fetch_and_verify_live_floodgate_preflight,
    load_and_verify_preflight_evidence,
)
from integration.live_project_auth import (
    LiveAuthorizationError,
    OperatorAuthenticationError,
    TrustedLocalOperatorBoundary,
    create_signed_external_agent_grant,
    create_signed_live_project_grant,
    default_frozen_live_routes,
)
from integration.local_execution_service import (
    LocalExecutionService,
    ServiceConfig,
    inspect_local_service_status,
    notify_local_service_wakeup,
    read_redacted_service_log_tail,
    render_systemd_user_unit,
)
from integration.pilot_project import (
    PILOT_CONSTRAINTS,
    PILOT_OBJECTIVE,
    seed_quotaguard_pilot_project,
)
from integration.project_store import DEFAULT_ORCHESTRATOR_STATE_ROOT, HOLD_REQUESTED, ProjectStateStore
from integration.project_verifier import (
    IsolatedProjectVerifier,
    ProjectVerificationContract,
)
from integration.workflow_engine import LunaSolWorkflowEngine
from integration.role_names import ARCHITECT
from backend.platform_support.secrets import default_keyring


def _resolve_db_path(state_dir: str | Path, explicit_db_path: str = "") -> Path:
    if str(explicit_db_path or "").strip():
        return Path(explicit_db_path).expanduser().resolve()
    sdir = Path(state_dir).expanduser().resolve()
    orch_db = sdir / "orchestrator.db"
    wf_db = sdir / "workflow_state.db"
    if orch_db.exists() and not wf_db.exists():
        return orch_db
    return wf_db


def _resolve_reservation_db_path(state_dir: str | Path) -> Path:
    return Path(state_dir).expanduser().resolve() / "live_reservations.db"


def _resolve_preflight_evidence_path(state_dir: str | Path) -> Path:
    return Path(state_dir).expanduser().resolve() / "preflight_evidence.json"


def _load_supplied_operator_secret(args: argparse.Namespace) -> str:
    """Obtains the operator secret strictly through a trusted local secret channel.

    Accepted channels:
      1. `--operator-secret-file <path>` (owner-only 0600 file on local host)
      2. `LUNA_SOL_OPERATOR_SECRET` environment variable (for automated tests / local env)
      3. Interactive TTY `getpass.getpass(...)` prompt
    NEVER accepts a plain `--actor` string alone as proof!
    """
    sec_file = getattr(args, "operator_secret_file", "") or ""
    if sec_file:
        p = Path(sec_file).expanduser().resolve()
        if not p.exists():
            raise OperatorAuthenticationError(f"Operator secret file not found: {p}")
        return p.read_text(encoding="utf-8").strip()
    env_sec = os.getenv("LUNA_SOL_OPERATOR_SECRET", "").strip()
    if env_sec:
        return env_sec
    if not getattr(args, "non_interactive", False) and sys.stdin.isatty():
        return getpass.getpass("Local operator key secret: ").strip()
    raise OperatorAuthenticationError(
        "Trusted local operator secret is required (pass --operator-secret-file <0600 key path>, "
        "set LUNA_SOL_OPERATOR_SECRET, or run interactively in a TTY). A plain actor name is NOT sufficient."
    )


def _issue_cli_proof(
    boundary: TrustedLocalOperatorBoundary,
    args: argparse.Namespace,
    *,
    action: str,
    target_id: str,
):
    secret = _load_supplied_operator_secret(args)
    return boundary.issue_proof(
        actor_id=str(args.actor),
        action=action,
        target_id=target_id,
        supplied_secret=secret,
    )


def _load_contract_for_project(
    store: ProjectStateStore,
    project_id: str,
    explicit_contract: str = "",
    *,
    allow_read_only_default: bool = False,
) -> ProjectVerificationContract:
    if explicit_contract:
        return ProjectVerificationContract.from_json_file(Path(explicit_contract).expanduser().resolve())
    proj = store.get_project(project_id)
    if proj is None:
        raise KeyError(f"Project {project_id!r} not found.")
    cpath = Path(proj["workspace_path"]) / "verification_contract.json"
    if not cpath.exists():
        if allow_read_only_default:
            return ProjectVerificationContract.read_only_inspection_default(project_id)
        raise FileNotFoundError(f"verification_contract.json not found at {cpath}")
    return ProjectVerificationContract.from_json_file(cpath)


def _build_external_agent_controller(
    *,
    store: ProjectStateStore,
    boundary: TrustedLocalOperatorBoundary,
    codex_bin: Optional[str] = None,
    claude_bin: Optional[str] = None,
    agy_bin: Optional[str] = None,
    account_actor: Optional[str] = None,
) -> ExternalAgentController:
    from integration.executor_accounts import AccountStore, resolve_account_actor

    return ExternalAgentController(
        store=store,
        adapters={
            "codex": CodexAgentAdapter(executable=codex_bin),
            "claude_code": ClaudeCodeAgentAdapter(executable=claude_bin),
            "antigravity": AntigravityAgentAdapter(executable=agy_bin),
        },
        operator_boundary=boundary,
        require_owner_authorization=True,
        antigravity_profile_home=resolve_antigravity_profile_home(),
        # The owner's connected accounts: each run and check uses the profile the owner made active for that executor.
        account_store=AccountStore(actor=resolve_account_actor(account_actor),
                                   legacy_antigravity_home=resolve_antigravity_profile_home()),
    )


def _operational_system_config(*roots: Any) -> FrozenSystemConfig:
    """The role configuration for CLI and worker runs: the installation's signed operational configuration
    (integration/runtime_config.py) if one of these state folders has it, else the frozen selection read-only where
    the benchmark archive exists, else both roles not configured. Never requires the historical databases."""
    from integration.runtime_config import config_path, default_state_root, load_operational_config

    clean = [Path(str(r)).expanduser().resolve() for r in roots if r is not None and str(r).strip()]
    for r in clean:
        if config_path(r).is_file():
            return load_operational_config(r).system
    return load_operational_config(clean[0] if clean else default_state_root()).system


def _operational_config(*roots: Any) -> Any:
    """The OperationalConfig behind `_operational_system_config` (same lookup order), or None without one."""
    from integration.runtime_config import config_path, default_state_root, load_operational_config

    clean = [Path(str(r)).expanduser().resolve() for r in roots if r is not None and str(r).strip()]
    for r in clean:
        if config_path(r).is_file():
            return load_operational_config(r)
    return load_operational_config(clean[0] if clean else default_state_root())


def _build_engine(
    *,
    state_dir: Path,
    store: ProjectStateStore,
    boundary: TrustedLocalOperatorBoundary,
    project_id: str,
    mode: str,
    base_url: str = "https://api.floodgate.dev/v1",
    external_agent: Optional[str] = None,
    external_agent_fallback: Optional[Sequence[str]] = None,
    enable_automatic_agent_handoff: bool = False,
    credential_state_root: Optional[Path] = None,
) -> LunaSolWorkflowEngine:
    cfg = _operational_system_config(credential_state_root, state_dir)
    proj = store.get_project(project_id)
    if proj is None:
        raise KeyError(f"Project {project_id!r} not found.")
    ws = Path(proj["workspace_path"])
    ext_kind = external_agent if external_agent in ("codex", "claude_code", "antigravity") else None
    fb_order = tuple(str(k).strip().lower() for k in (external_agent_fallback or ()) if str(k).strip())
    if ext_kind is None and fb_order:
        ext_kind = fb_order[0]
    ext_ctl = (
        _build_external_agent_controller(store=store, boundary=boundary)
        if (ext_kind is not None or fb_order or enable_automatic_agent_handoff)
        else None
    )

    if mode == "live":
        from backend.kde_keyring import resolve_floodgate_api_key

        cred_root = (credential_state_root or state_dir).expanduser().resolve()
        op = _operational_config(credential_state_root, state_dir)

        def floodgate_transport(fg_base_url: str, api_key: Optional[str]) -> LiveFloodgateWorkflowTransport:
            if not api_key:
                raise LiveAuthorizationError(
                    "FLOODGATE_API_KEY is not configured in KDE Wallet or process environment for --mode live."
                )
            preflight_path = _resolve_preflight_evidence_path(state_dir)
            if not preflight_path.exists():
                alt_pre = _resolve_preflight_evidence_path(cred_root)
                if alt_pre.exists() or cred_root != state_dir:
                    preflight_path = alt_pre
            return LiveFloodgateWorkflowTransport(
                project_id=project_id,
                workspace_dir=ws,
                frozen_config=cfg,
                project_store=store,
                reservation_db_path=_resolve_reservation_db_path(state_dir),
                operator_boundary=boundary,
                api_key=api_key,
                base_url=fg_base_url,
                preflight_evidence_path=preflight_path,
                require_fresh_preflight=True,
                auto_refresh_preflight=True,
            )

        if op is None or op.uses_only_floodgate():
            api_key, _src = resolve_floodgate_api_key(state_root=cred_root, allow_env_fallback=True)
            transport: Any = floodgate_transport(base_url, api_key)
        else:
            # Roles on configured providers: route each request to its provider (integration/provider_transport.py).
            from integration.provider_transport import ProviderWorkflowTransport, RoleRoutedTransport
            from integration.runtime_config import binding_for_profile, resolve_profile_credential

            def _fg(profile: Dict[str, Any]) -> Any:
                if binding_for_profile(profile) is None:
                    key, _s = resolve_floodgate_api_key(state_root=cred_root, allow_env_fallback=True)
                    return floodgate_transport(base_url, key)
                key, _s = resolve_profile_credential(profile, state_root=cred_root)
                return floodgate_transport(profile["base_url"], key)

            transport = RoleRoutedTransport(
                operational=op,
                provider_factory=lambda profile: ProviderWorkflowTransport(
                    project_id=project_id, workspace_dir=ws, frozen_config=cfg, operational=op, project_store=store,
                    operator_boundary=boundary, credential_state_root=cred_root),
                floodgate_factory=_fg,
            )
        return LunaSolWorkflowEngine(
            config=cfg,
            store=store,
            transport=transport,
            verifier=IsolatedProjectVerifier(),
            replay_only=False,
            allow_authorized_live_project_dispatch=True,
            operator_boundary=boundary,
            require_trusted_operator_proof=True,
            external_agent_controller=ext_ctl,
            default_external_agent_kind=ext_kind,
            external_agent_fallback_order=fb_order,
            enable_automatic_agent_handoff=bool(enable_automatic_agent_handoff or len(fb_order) >= 2),
            enable_executor_routing=ext_ctl is not None,
            executor_model_pins=_load_executor_routing_config(state_dir)["pinned_models"],
            executor_preference_order=_load_executor_routing_config(state_dir)["preference_order"],
            executor_quota_reserve=_load_executor_routing_config(state_dir)["quota_reserve"],
            cross_project_evidence_dbs=_cross_project_evidence_dbs(credential_state_root or state_dir),
        )

    # Default offline-readonly / offline-demo mode (zero paid API calls)
    from integration.demo_local_workflow import SimulatedLedgerLiteTransport, TaskScopedProjectVerifier
    return LunaSolWorkflowEngine(
        config=cfg,
        store=store,
        transport=SimulatedLedgerLiteTransport(inject_sol_outage=False),
        verifier=TaskScopedProjectVerifier(),
        replay_only=True,
        allow_authorized_live_project_dispatch=False,
        operator_boundary=boundary,
        require_trusted_operator_proof=True,
        external_agent_controller=ext_ctl,
        default_external_agent_kind=ext_kind,
        external_agent_fallback_order=fb_order,
        enable_automatic_agent_handoff=bool(enable_automatic_agent_handoff or len(fb_order) >= 2),
        enable_executor_routing=ext_ctl is not None,
        executor_model_pins=_load_executor_routing_config(state_dir)["pinned_models"],
        executor_preference_order=_load_executor_routing_config(state_dir)["preference_order"],
        executor_quota_reserve=_load_executor_routing_config(state_dir)["quota_reserve"],
        cross_project_evidence_dbs=_cross_project_evidence_dbs(credential_state_root or state_dir),
    )


def _load_executor_routing_config(state_dir: Path) -> Dict[str, Any]:
    """Optional owner file `executor_routing.json` in the project state dir:
        {"preference_order": ["claude_code", "codex"], "pinned_models": {"antigravity": "gemini-4-carbon-high"},
         "quota_reserve": 0.05}
    `quota_reserve` (optional, 0 to 0.5) is the share of a model group's 5-hour or weekly quota Deciplain leaves unused.
    Without it there is no reserve: only a group with 0% left is skipped.
    The order only breaks ties when there is not enough verified evidence; a pinned model is used only if the
    executor's CLI lists it for a signed-in account (otherwise that executor is not chosen, and the decision says
    why). Missing or malformed file: no owner order and no pins."""
    kinds = ("codex", "claude_code", "antigravity")
    empty: Dict[str, Any] = {"preference_order": [], "pinned_models": {}, "quota_reserve": None}
    try:
        doc = json.loads((Path(state_dir) / "executor_routing.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return empty
    if not isinstance(doc, dict):
        return empty
    order = [str(k) for k in (doc.get("preference_order") or []) if str(k) in kinds] if isinstance(doc.get("preference_order"), list) else []
    pins = doc.get("pinned_models") if isinstance(doc.get("pinned_models"), dict) else {}
    reserve = doc.get("quota_reserve")
    reserve = float(reserve) if isinstance(reserve, (int, float)) and 0 <= float(reserve) <= 0.5 else None
    return {"preference_order": list(dict.fromkeys(order)),
            "pinned_models": {str(k): str(v) for k, v in pins.items() if str(k) in kinds and isinstance(v, str) and v},
            "quota_reserve": reserve}


def _cross_project_evidence_dbs(state_root: Path) -> List[Path]:
    """The stores of the owner's registered projects under the same Deciplain state root (read-only evidence sources)."""
    root = Path(state_root).expanduser()
    for base in (root / "projects", root.parent if root.parent.name == "projects" else None):
        if base is not None and base.is_dir():
            return sorted(p for p in base.glob("*/orchestrator.db") if p.is_file())
    return []


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(
        prog="python3 -m integration.operator_cli",
        description="Trusted local operator CLI for Deciplain.",
    )
    ap.add_argument(
        "--state-dir",
        default="",
        help="Isolated local project state directory (required for project/plan/run/service commands; optional for `auth proof` and `project register`).",
    )
    ap.add_argument(
        "--db-path",
        default="",
        help="Optional explicit project SQLite database path (e.g., orchestrator.db or workflow_state.db) to avoid creating a parallel DB.",
    )
    ap.add_argument("--operator-key-path", default="", help="Path to host-local POSIX 0600 operator.key.")
    ap.add_argument("--operator-secret-file", default="", help="Path to read operator secret for proof issuance.")
    ap.add_argument(
        "--credential-state-root",
        default="",
        help="Optional orchestrator state root used to load FloodGate credentials from KDE Wallet in-process.",
    )
    ap.add_argument("--non-interactive", action="store_true", help="Fail closed instead of prompting for secret on TTY.")
    ap.add_argument("--base-url", default="https://api.floodgate.dev/v1", help="FloodGate API base URL (for --mode live).")
    sub = ap.add_subparsers(dest="group", required=True)

    # 1. init-operator-key
    sub.add_parser("init-operator-key", help="Initialize host-local POSIX 0600 operator key.")

    # 1a. credentials (KDE Wallet in-process FloodGate vault; never stores plaintext)
    p_cred = sub.add_parser("credentials", help="Manage FloodGate provider credentials in KDE Wallet (zero plaintext).")
    p_cred_sub = p_cred.add_subparsers(dest="action", required=True)
    p_cred_set = p_cred_sub.add_parser("set-floodgate", help="Store FLOODGATE_API_KEY securely inside KDE Wallet.")
    p_cred_set.add_argument(
        "--state-root",
        default=str(DEFAULT_ORCHESTRATOR_STATE_ROOT),
    )
    p_cred_set.add_argument("--key-file", default="", help="Optional 0600 file to import FloodGate API key from.")
    p_cred_st = p_cred_sub.add_parser("status", help="Check whether FloodGate credential is configured (never prints secret).")
    p_cred_st.add_argument(
        "--state-root",
        default=str(DEFAULT_ORCHESTRATOR_STATE_ROOT),
    )
    p_cred_del = p_cred_sub.add_parser("delete-floodgate", help="Remove FloodGate API key from KDE Wallet.")
    p_cred_del.add_argument(
        "--state-root",
        default=str(DEFAULT_ORCHESTRATOR_STATE_ROOT),
    )

    # 1b. preflight (strictly read-only authenticated catalog/routing/quota check; 0 paid POSTs)
    p_pre = sub.add_parser("preflight", help="Run or inspect read-only FloodGate catalog, routing, and quota preflight.")
    p_pre_sub = p_pre.add_subparsers(dest="action", required=True)
    p_pre_run = p_pre_sub.add_parser("run", help="Fetch fresh GET /v1/models, /api/payg/catalog, and /api/usage/token/.")
    p_pre_run.add_argument("--catalog-url", default=OFFICIAL_PAYG_CATALOG_URL)
    p_pre_run.add_argument("--usage-url", default=OFFICIAL_USAGE_TOKEN_URL)
    p_pre_sub.add_parser("inspect", help="Inspect and verify stored preflight_evidence.json.")

    # 2. project
    p_proj = sub.add_parser("project", help="Create or inspect projects.")
    p_proj_sub = p_proj.add_subparsers(dest="action", required=True)
    p_create = p_proj_sub.add_parser("create", help="Create a new project (or seed QuotaGuard pilot).")
    p_create.add_argument("--project-id", required=True)
    p_create.add_argument("--workspace", required=True)
    p_create.add_argument("--objective", default="")
    p_create.add_argument("--constraint", action="append", default=[])
    p_create.add_argument("--seed-quotaguard-pilot", action="store_true")
    p_insp = p_proj_sub.add_parser("inspect", help="Inspect project status, run-state, holds, and spending.")
    p_insp.add_argument("--project-id", required=True)
    p_reg = p_proj_sub.add_parser(
        "register",
        help="Explicitly register an approved local repository in the Orchestrator UI project registry (read-only by default).",
    )
    p_reg.add_argument(
        "--state-root",
        default=str(DEFAULT_ORCHESTRATOR_STATE_ROOT),
        help="Isolated Orchestrator state root containing project_registry.json.",
    )
    p_reg.add_argument("--project-id", required=True, help="Allowlist project identifier (e.g. my_repo_readonly).")
    p_reg.add_argument("--workspace", required=True, help="Absolute path to the explicitly approved local repository directory.")
    p_reg.add_argument("--label", default="", help="Human-friendly display label shown in the Orchestrator UI.")
    p_reg.add_argument("--objective", required=True, help="Initial project objective.")
    p_reg.add_argument("--constraint", action="append", default=[], help="Optional project constraint (repeatable).")

    # 3. plan
    p_plan = sub.add_parser("plan", help=f"Generate or inspect the {ARCHITECT}'s validated task plan.")
    p_plan_sub = p_plan.add_subparsers(dest="action", required=True)
    p_plan_gen = p_plan_sub.add_parser("generate", help=f"Run {ARCHITECT} planning & deterministic validation only (Stage 1).")
    p_plan_gen.add_argument("--project-id", required=True)
    p_plan_gen.add_argument("--mode", choices=("offline-demo", "live"), default="offline-demo")
    p_plan_gen.add_argument("--contract", default="")
    p_plan_insp = p_plan_sub.add_parser("inspect", help="Inspect tasks, dependencies, revisions, and plan hash.")
    p_plan_insp.add_argument("--project-id", required=True)

    # 4. run
    p_run = sub.add_parser("run", help="Start, step, pause, stop, or resume execution.")
    p_run_sub = p_run.add_subparsers(dest="action", required=True)
    for act in ("start", "step", "resume"):
        pr = p_run_sub.add_parser(act, help=f"{act.title()} project execution.")
        pr.add_argument("--project-id", required=True)
        pr.add_argument("--mode", choices=("offline-demo", "live"), default="offline-demo")
        pr.add_argument("--external-agent", choices=("none", "codex", "claude_code", "antigravity"), default="none")
        pr.add_argument(
            "--external-agent-fallback",
            default="",
            help="Comma-separated ordered external agent fallback chain (e.g. codex,claude_code) enabling Phase 3B handoff.",
        )
        pr.add_argument(
            "--auto-handoff",
            action="store_true",
            help="Enable automatic persistent cross-provider handoff between authorized external agents.",
        )
        pr.add_argument("--contract", default="")
        if act == "step":
            pr.add_argument(
                "--task-id",
                default="",
                help="Optional specific task ID to step (still strictly enforces dependencies and human gates).",
            )
            pr.add_argument(
                "--max-correction-turns",
                type=int,
                default=None,
                help="Optional override for bounded correction turns on this step (e.g. 0 for single-attempt no-retry).",
            )
    for act in ("pause", "stop"):
        pr = p_run_sub.add_parser(act, help=f"{act.title()} project execution.")
        pr.add_argument("--project-id", required=True)
        pr.add_argument("--actor", required=True)

    # 5. tasks
    p_tasks = sub.add_parser("tasks", help="Inspect task progress, dependencies, and checkpoints.")
    p_tasks_sub = p_tasks.add_subparsers(dest="action", required=True)
    p_ti = p_tasks_sub.add_parser("inspect", help="Inspect tasks and checkpoints.")
    p_ti.add_argument("--project-id", required=True)

    # 6. artifacts
    p_art = sub.add_parser("artifacts", help="Review proposals, diffs/payloads, and verification results.")
    p_art_sub = p_art.add_subparsers(dest="action", required=True)
    p_ai = p_art_sub.add_parser("inspect", help="Inspect model artifacts and verification results.")
    p_ai.add_argument("--project-id", required=True)
    p_ai.add_argument("--task-id", default="")
    p_ai.add_argument("--include-payload", action="store_true")

    # 7. decision
    p_dec = sub.add_parser("decision", help="Approve or reject pending human decisions (trusted operator auth required).")
    p_dec_sub = p_dec.add_subparsers(dest="action", required=True)
    for act in ("approve", "reject"):
        pd = p_dec_sub.add_parser(act, help=f"{act.title()} a pending human decision.")
        pd.add_argument("--project-id", required=True)
        pd.add_argument("--decision-id", required=True)
        pd.add_argument("--actor", required=True)
        pd.add_argument("--note", default="")
        pd.add_argument("--expected-task-revision", type=int, default=None)
        pd.add_argument("--expected-artifact-sha256", default=None)

    # 8. hold
    p_hold = sub.add_parser("hold", help="Manage durable GLOBAL_HUMAN_REJECTION_HOLD.")
    p_hold_sub = p_hold.add_subparsers(dest="action", required=True)
    p_ht = p_hold_sub.add_parser("trigger", help="Trigger GLOBAL_HUMAN_REJECTION_HOLD.")
    p_ht.add_argument("--project-id", required=True)
    p_ht.add_argument("--statement", required=True)
    p_ht.add_argument("--actor", required=True)
    p_hc = p_hold_sub.add_parser("clarify", help="Record owner clarification and produce updated plan.")
    p_hc.add_argument("--project-id", required=True)
    p_hc.add_argument("--hold-id", required=True)
    p_hc.add_argument("--clarification", required=True)
    p_hc.add_argument("--changed-req", action="append", default=[])
    p_hc.add_argument("--affected-task", action="append", default=[])
    p_hc.add_argument("--mode", choices=("offline-demo", "live"), default="offline-demo")
    p_hi = p_hold_sub.add_parser("inspect", help="Inspect global rejection holds and revised plans.")
    p_hi.add_argument("--project-id", required=True)
    p_hr = p_hold_sub.add_parser("release", help="Explicitly authorize releasing GLOBAL_HUMAN_REJECTION_HOLD.")
    p_hr.add_argument("--project-id", required=True)
    p_hr.add_argument("--hold-id", required=True)
    p_hr.add_argument("--actor", required=True)
    p_hr.add_argument("--note", default="")

    # 9. incidents
    p_inc = sub.add_parser("incidents", help="Inspect model route states and redacted incident reports.")
    p_inc_sub = p_inc.add_subparsers(dest="action", required=True)
    p_ii = p_inc_sub.add_parser("inspect", help="List model route states and redacted support reports.")
    p_ii.add_argument("--project-id", required=True)

    # 10. recovery
    p_rec = sub.add_parser("recovery", help="Report provider repair and authorize Primary recovery verification.")
    p_rec_sub = p_rec.add_subparsers(dest="action", required=True)
    p_rr = p_rec_sub.add_parser("report", help="Record RECOVERY_REQUESTED.")
    p_rr.add_argument("--project-id", required=True)
    p_rr.add_argument("--role", choices=("luna", "sol"), required=True)
    p_rr.add_argument("--model-id", required=True)
    p_rr.add_argument("--actor", required=True)
    p_rr.add_argument("--note", default="")
    p_rv = p_rec_sub.add_parser("verify", help="Run separately authorized recovery verification probe.")
    p_rv.add_argument("--project-id", required=True)
    p_rv.add_argument("--role", choices=("luna", "sol"), required=True)
    p_rv.add_argument("--model-id", required=True)
    p_rv.add_argument("--actor", required=True)
    p_rv.add_argument("--auth-ref", required=True)
    p_rv.add_argument("--mode", choices=("offline-demo", "live"), default="offline-demo")
    p_rs = p_rec_sub.add_parser("restore", help="Restore RECOVERY_VERIFIED Primary at a safe task boundary.")
    p_rs.add_argument("--project-id", required=True)
    p_rs.add_argument("--role", choices=("luna", "sol"), required=True)

    # 11. spending
    p_sp = sub.add_parser("spending", help="Inspect spending, reservations, and unresolved liabilities.")
    p_sp_sub = p_sp.add_subparsers(dest="action", required=True)
    p_si = p_sp_sub.add_parser("inspect", help="Inspect spending and unresolved liabilities.")
    p_si.add_argument("--project-id", required=True)
    p_sr = p_sp_sub.add_parser("reconcile", help="Explicitly reconcile an UNRESOLVED_LIABILITY.")
    p_sr.add_argument("--project-id", required=True)
    p_sr.add_argument("--outcome-id", required=True)
    p_sr.add_argument("--status", choices=("RECONCILED_ZERO_COST", "RECONCILED_COMMITTED"), required=True)
    p_sr.add_argument("--actual-micro-usd", type=int, default=0)
    p_sr.add_argument("--actor", required=True)
    p_sr.add_argument("--note", default="")

    # 12. auth (separate project-scoped live authorization, disabled by default)
    p_auth = sub.add_parser("auth", help="Manage separate project-scoped live authorization grants.")
    p_auth_sub = p_auth.add_subparsers(dest="action", required=True)
    p_ag = p_auth_sub.add_parser("grant", help="Issue an owner-signed project-scoped live authorization grant.")
    p_ag.add_argument("--project-id", required=True)
    p_ag.add_argument("--actor", required=True)
    p_ag.add_argument("--actions", required=True, help="Comma-separated approved actions (e.g. plan,oneshot,correction,state_update).")
    p_ag.add_argument("--max-spend-micro-usd", type=int, default=0, help="Deprecated no-op (local budget ceilings removed).")
    p_ag.add_argument("--max-request-micro-usd", type=int, default=0, help="Deprecated no-op (local budget ceilings removed).")
    p_ag.add_argument("--max-dispatches", type=int, default=0, help="Deprecated no-op (local dispatch ceilings removed).")
    p_ag.add_argument(
        "--cumulative-max-dispatches",
        type=int,
        default=None,
        help="Deprecated no-op (local dispatch ceilings removed).",
    )
    p_ag.add_argument(
        "--ttl-seconds", type=float, default=0.0,
        help="Deprecated no-op (live grants have no local expiry since 2026-12-07; use `auth revoke` to end one).",
    )
    p_ag.add_argument("--note", default="")
    p_ai2 = p_auth_sub.add_parser("inspect", help="Inspect live authorization grants for a project.")
    p_ai2.add_argument("--project-id", required=True)
    p_ar = p_auth_sub.add_parser("revoke", help="Revoke an active live authorization grant.")
    p_ar.add_argument("--project-id", required=True)
    p_ar.add_argument("--grant-id", required=True)
    p_ar.add_argument("--actor", required=True)
    p_ap = p_auth_sub.add_parser(
        "proof",
        help="Generate a single-use, target-bound HMAC-SHA256 OperatorAuthProof JSON for a privileged action (never prints key).",
    )
    p_ap.add_argument(
        "--action",
        dest="proof_action",
        required=True,
        choices=(
            "resolve_human_decision",
            "trigger_global_human_rejection",
            "authorize_global_rejection_resume",
            "append_global_rejection_clarification_turn",
        ),
        help="Exact privileged orchestrator action to bind this single-use proof to.",
    )
    p_ap.add_argument("--target-id", required=True, help="Exact decision_id, project_id, or hold_id to bind this proof to.")
    p_ap.add_argument("--actor", default="local_owner", help="Human owner actor identifier (default: local_owner).")

    # 13. agents (Phase 3A external coding-agent controller: Codex & Claude Code, disabled by default)
    p_ext = sub.add_parser("agents", help="Probe, authorize, inspect, or revoke external coding agents (Codex/Claude Code).")
    p_ext_sub = p_ext.add_subparsers(dest="action", required=True)
    p_ext_sub.add_parser("probe", help="Read-only local Codex & Claude Code CLI version/auth probe (zero inference).")
    p_eg = p_ext_sub.add_parser("grant", help="Issue an owner-signed external coding-agent authorization grant.")
    p_eg.add_argument("--project-id", required=True)
    p_eg.add_argument("--actor", required=True)
    p_eg.add_argument("--agents", required=True, help="Comma-separated agent kinds (codex, claude_code, antigravity).")
    p_eg.add_argument(
        "--max-runs", type=int, default=0,
        help="Optional explicit limit on runs under this grant, enforced for initial, handoff and correction runs. "
        "Default 0 = standing authorization with no local run limit (owner decision 2026-12-07).",
    )
    p_eg.add_argument(
        "--cumulative-max-runs", type=int, default=None,
        help="Optional explicit project-wide external-run limit across all grants (defaults to --max-runs when that is set).",
    )
    p_eg.add_argument("--allow-dirty-git", action="store_true")
    p_eg.add_argument(
        "--ttl-seconds", type=float, default=0.0,
        help="Optional explicit expiry in seconds, enforced for every run. Default 0 = no expiry (revoke to end it).",
    )
    p_eg.add_argument("--note", default="")
    p_egi = p_ext_sub.add_parser("grants", help="Inspect external coding-agent authorization grants.")
    p_egi.add_argument("--project-id", required=True)
    p_er = p_ext_sub.add_parser("revoke", help="Revoke an active external coding-agent authorization grant.")
    p_er.add_argument("--project-id", required=True)
    p_er.add_argument("--grant-id", required=True)
    p_er.add_argument("--actor", required=True)
    p_eruns = p_ext_sub.add_parser("runs", help="Inspect external coding-agent runs and preserved sessions.")
    p_eruns.add_argument("--project-id", required=True)
    p_eruns.add_argument("--task-id", default="")
    p_eev = p_ext_sub.add_parser("events", help="Inspect redacted structured events for an external agent run.")
    p_eev.add_argument("--run-id", required=True)
    p_eiso = p_ext_sub.add_parser("check-isolation", help="Read-only OS-level bwrap isolation, canary, and subscription-auth check (0 inference).")
    p_eiso.add_argument("--agent", choices=("codex", "claude_code", "antigravity"), required=True)
    p_eiso.add_argument("--canary", action="append", default=[])
    p_eav = p_ext_sub.add_parser("availability", help="Inspect persistent external coding-agent availability & restore state.")
    p_eav.add_argument("--project-id", required=True)
    p_ehoff = p_ext_sub.add_parser("handoffs", help="Inspect persistent cross-provider handoff records.")
    p_ehoff.add_argument("--project-id", required=True)
    p_ehoff.add_argument("--task-id", default="")
    p_ehoff.add_argument("--status", default="")
    p_erv = p_ext_sub.add_parser("restore-verify", help="Verify legitimate external agent availability (0 inference) and schedule safe-boundary restore.")
    p_erv.add_argument("--project-id", required=True)
    p_erv.add_argument("--agent", choices=("codex", "claude_code", "antigravity"), required=True)
    p_erv.add_argument("--actor", required=True)
    p_erv.add_argument("--note", default="")
    p_era = p_ext_sub.add_parser("restore-apply", help="Apply pending safe-boundary restoration for a RECOVERY_VERIFIED external agent.")
    p_era.add_argument("--project-id", required=True)
    p_era.add_argument("--agent", choices=("codex", "claude_code", "antigravity"), required=True)

    # 14. service (Phase 3C persistent local execution service)
    # 1b. notion (Deciplain's own Notion integration; token in KDE Wallet only)
    _default_sroot = str(DEFAULT_ORCHESTRATOR_STATE_ROOT)
    p_notion = sub.add_parser("notion", help="Connect a project to owner-approved Notion tasks (intake + honest writeback).")
    p_notion_sub = p_notion.add_subparsers(dest="action", required=True)
    p_nc = p_notion_sub.add_parser("connect", help="Store your Notion token (internal integration or personal token) in the system keyring (never printed).")
    p_nc.add_argument("--state-root", default=_default_sroot)
    p_nc.add_argument("--token-file", default="", help="Optional 0600 file to import the token from.")
    p_ns = p_notion_sub.add_parser("status", help="Check token presence and Notion connectivity (GET /users/me only).")
    p_ns.add_argument("--state-root", default=_default_sroot)
    p_ns.add_argument("--project-id", default="")
    p_ns.add_argument("--offline", action="store_true", help="Do not contact Notion; report local configuration only.")
    p_nd = p_notion_sub.add_parser("disconnect", help="Remove the Notion token from the system keyring.")
    p_nd.add_argument("--state-root", default=_default_sroot)
    p_nu = p_notion_sub.add_parser("users", help="List Notion people (id, name) to choose owner user ids for a binding.")
    p_nu.add_argument("--state-root", default=_default_sroot)
    p_np = p_notion_sub.add_parser("probe", help="Read-only: verify auth + data-source access and classify linked pages (writes nothing).")
    p_np.add_argument("--state-root", default=_default_sroot)
    p_np.add_argument("--data-source", required=True)
    p_np.add_argument("--project-page", required=True)
    p_np.add_argument("--owner-user", action="append", default=[])
    p_np.add_argument("--max-pages", type=int, default=25)
    p_nw = p_notion_sub.add_parser(
        "writeback-test",
        help="Explicit TEST-only writeback to one NOT EXECUTION-AUTHORIZED record (Deciplain Status/Evidence only).",
    )
    p_nw.add_argument("--state-root", default=_default_sroot)
    p_nw.add_argument("--data-source", required=True)
    p_nw.add_argument("--project-page", required=True)
    p_nw.add_argument("--page", required=True, help="The TEST record to write to.")
    p_nw.add_argument("--effect-key", required=True, help="Stable key; repeating it must not duplicate any effect.")
    p_nw.add_argument("--include-comment", action="store_true")
    p_nw.add_argument("--simulate-lost-response", choices=("none", "properties", "comment"), default="none",
                      help="Send the real write but discard its response, to exercise read-back reconciliation.")
    p_nw.add_argument("--receipts-dir", default="", help="Where to append the JSONL receipt log (default: <state-root>/notion_writeback_test).")
    p_nsrc = p_notion_sub.add_parser("sources", help="Register the ONE shared Projects and Tasks source (owner proof required), or show them.")
    p_nsrc.add_argument("sources_action", choices=("set", "show"))
    p_nsrc.add_argument("--state-root", default=_default_sroot)
    p_nsrc.add_argument("--actor", default="")
    p_nsrc.add_argument("--projects", default="", help="Projects data source id or collection:// URL.")
    p_nsrc.add_argument("--tasks", default="", help="Tasks data source id or collection:// URL.")
    p_nsrc.add_argument("--owner-user", action="append", default=[], help="Owner Notion user id (repeatable).")
    p_nsrc.add_argument("--project-property", default="Project")
    p_nsrc.add_argument("--depends-on-property", default="")
    p_nb = p_notion_sub.add_parser("bind", help="Owner-signed binding: project <-> Notion data source + Notion project page.")
    p_nb.add_argument("--project-id", required=True)
    p_nb.add_argument("--actor", required=True)
    p_nb.add_argument("--state-root", default=_default_sroot)
    p_nb.add_argument("--data-source", required=True, help="Notion data source id (collection://...), or a database id/URL.")
    p_nb.add_argument("--project-page", required=True, help="Notion project page id or URL the tasks must relate to.")
    p_nb.add_argument("--owner-user", action="append", required=True, help="Owner Notion user id (repeatable).")
    p_nb.add_argument("--approval-property", default="Deciplain")
    p_nb.add_argument("--project-property", default="Project")
    p_nb.add_argument("--depends-on-property", default="")
    p_nb.add_argument("--status-property", default="Deciplain Status")
    p_nb.add_argument("--evidence-property", default="Deciplain Evidence")
    p_nb.add_argument("--native-status-property", default="Status")
    p_nb.add_argument("--native-in-progress", default="In progress")
    p_nb.add_argument("--native-done", default="Done")
    p_nb.add_argument("--no-native-status", action="store_true", help="Never write the native Status property.")
    p_nb.add_argument("--no-comments", action="store_true")
    p_nb.add_argument("--poll-seconds", type=float, default=120.0)
    p_nb.add_argument("--skip-schema-check", action="store_true", help="Bind without contacting Notion (schema checked at first sync).")
    p_nunb = p_notion_sub.add_parser("unbind", help="Revoke the project's Notion binding (owner proof required).")
    p_nunb.add_argument("--project-id", required=True)
    p_nunb.add_argument("--actor", required=True)
    p_nsync = p_notion_sub.add_parser("sync", help="Run one intake pass now (reads Notion, queues work; never executes it).")
    p_nsync.add_argument("--project-id", required=True)
    p_nsync.add_argument("--state-root", default=_default_sroot)
    p_nsync.add_argument("--mode", choices=("offline-demo", "live"), default="offline-demo")
    p_nsync.add_argument("--no-writeback", action="store_true")
    p_nbl = p_notion_sub.add_parser("backlog", help="Show the project's durable work backlog and Notion receipts summary.")
    p_nbl.add_argument("--project-id", required=True)

    p_svc = sub.add_parser("service", help="Run, inspect, pause, resume, stop, wake, or render systemd unit for the local execution service.")
    p_svc_sub = p_svc.add_subparsers(dest="action", required=True)

    p_svc_run = p_svc_sub.add_parser("run", help="Run the persistent single-instance event-driven local execution service.")
    p_svc_run.add_argument("--project-id", required=True)
    p_svc_run.add_argument("--mode", choices=("offline-demo", "live"), default="offline-demo")
    p_svc_run.add_argument("--external-agent", choices=("none", "codex", "claude_code", "antigravity"), default="none")
    p_svc_run.add_argument(
        "--external-agent-fallback",
        default="",
        help="Comma-separated ordered external agent fallback chain (e.g. codex,claude_code).",
    )
    p_svc_run.add_argument("--auto-handoff", action="store_true")
    p_svc_run.add_argument("--contract", default="")
    p_svc_run.add_argument("--max-cycles", type=int, default=None)
    p_svc_run.add_argument("--once", action="store_true", help="Execute a single governed service cycle and shut down cleanly.")
    p_svc_run.add_argument("--stop-when-idle", action="store_true", help="Exit cleanly once the service reaches an idle/waiting state.")
    p_svc_run.add_argument("--max-wait-seconds", type=float, default=5.0)
    p_svc_run.add_argument(
        "--allow-unauthenticated-offline-demo",
        action="store_true",
        help="Allow offline-demo mode without external agents to run without an active grant (NEVER applies to live or external-agent runs).",
    )

    p_svc_status = p_svc_sub.add_parser("status", help="Inspect local service lock, worker state, project progress, and authorization validity.")
    p_svc_status.add_argument("--project-id", required=True)

    p_svc_logs = p_svc_sub.add_parser("logs", help="Inspect redacted local service logs and persistent service events.")
    p_svc_logs.add_argument("--project-id", required=True)
    p_svc_logs.add_argument("--limit", type=int, default=50)

    for act in ("pause", "resume", "stop"):
        p_sa = p_svc_sub.add_parser(act, help=f"Explicitly {act} the local execution service (trusted operator auth required).")
        p_sa.add_argument("--project-id", required=True)
        p_sa.add_argument("--actor", required=True)

    p_svc_wake = p_svc_sub.add_parser("wakeup", help="Send a non-blocking local AF_UNIX wakeup event to a running service instance.")
    p_svc_wake.add_argument("--project-id", required=True)
    p_svc_wake.add_argument("--reason", default="manual_wakeup")

    p_svc_unit = p_svc_sub.add_parser("render-systemd", help="Render a hardened user-level systemd service unit and installation instructions.")
    p_svc_unit.add_argument("--project-id", required=True)
    p_svc_unit.add_argument("--mode", choices=("offline-demo", "live"), default="offline-demo")
    p_svc_unit.add_argument("--external-agent", choices=("none", "codex", "claude_code", "antigravity"), default="codex")
    p_svc_unit.add_argument("--external-agent-fallback", default="codex,claude_code")
    p_svc_unit.add_argument("--max-wait-seconds", type=float, default=5.0)

    # 15. device (Phase 4B Trusted Device V2 — public-key-only registry + KDE Wallet Ed25519)
    p_dev = sub.add_parser("device", help="Pair, list, revoke, or reconcile local Trusted Device V2 identities.")
    p_dev_sub = p_dev.add_subparsers(dest="action", required=True)

    p_dpair = p_dev_sub.add_parser(
        "pair",
        help="Start recoverable one-time Trusted Device enrollment (Ed25519 key in KDE Wallet + browser P-256 bind).",
    )
    p_dpair.add_argument(
        "--state-root",
        default=str(DEFAULT_ORCHESTRATOR_STATE_ROOT),
        help="Isolated Orchestrator state root.",
    )
    p_dpair.add_argument("--host", default="127.0.0.1")
    p_dpair.add_argument("--port", type=int, default=8000)
    p_dpair.add_argument("--label", default="Debian KDE Workstation")
    p_dpair.add_argument("--ttl-days", type=int, default=90)
    p_dpair.add_argument("--actor", default="local_owner")
    p_dpair.add_argument("--wait-seconds", type=float, default=120.0)
    p_dpair.add_argument(
        "--no-wait",
        action="store_true",
        help="Print the one-time enrollment code and exit immediately without waiting for browser completion.",
    )

    p_dlist = p_dev_sub.add_parser("list", help="List enrolled, pending, expired, and revoked trusted devices.")
    p_dlist.add_argument("--state-root", default=str(DEFAULT_ORCHESTRATOR_STATE_ROOT))
    p_dlist.add_argument("--active-only", action="store_true")

    p_drev = p_dev_sub.add_parser(
        "revoke",
        help="Authoritatively revoke a trusted device in SQLite, invalidate active REST/SSE sessions, and clean keyring.",
    )
    p_drev.add_argument("--state-root", default=str(DEFAULT_ORCHESTRATOR_STATE_ROOT))
    p_drev.add_argument("--device-id", required=True)
    p_drev.add_argument("--reason", default="owner_revoked")
    p_drev.add_argument("--actor", default="local_owner")

    p_drev_all = p_dev_sub.add_parser(
        "revoke-all",
        help="Authoritatively revoke all trusted devices and invalidate all trusted-device sessions.",
    )
    p_drev_all.add_argument("--state-root", default=str(DEFAULT_ORCHESTRATOR_STATE_ROOT))
    p_drev_all.add_argument("--reason", default="owner_revoked_all")
    p_drev_all.add_argument("--actor", default="local_owner")

    p_drec = p_dev_sub.add_parser(
        "reconcile",
        help="Idempotently reconcile expired pending enrollments and orphan keyring keys without deleting active pairings.",
    )
    p_drec.add_argument("--state-root", default=str(DEFAULT_ORCHESTRATOR_STATE_ROOT))

    # 16. session (Manual single-use unlock recovery for daemon-mode server)
    p_sess = sub.add_parser("session", help="Manual session unlock recovery utilities.")
    p_sess_sub = p_sess.add_subparsers(dest="action", required=True)
    p_sunlock = p_sess_sub.add_parser(
        "issue-unlock",
        help="Mint a fresh single-use 180s manual unlock token over verified local launcher.sock.",
    )
    p_sunlock.add_argument("--state-root", default=str(DEFAULT_ORCHESTRATOR_STATE_ROOT))
    p_sunlock.add_argument("--host", default="127.0.0.1")
    p_sunlock.add_argument("--port", type=int, default=8000)
    p_sunlock.add_argument("--actor", default="local_owner")

    # 17. desktop (Explicit owner opt-in KDE Applications menu entry installation/removal)
    p_desk = sub.add_parser("desktop", help="Install or remove the explicit Debian KDE Applications menu entry.")
    p_desk_sub = p_desk.add_subparsers(dest="action", required=True)
    p_dinst = p_desk_sub.add_parser("install-entry", help="Install ~/.local/share/applications/luna-sol-orchestrator.desktop.")
    p_dinst.add_argument("--state-root", default=str(DEFAULT_ORCHESTRATOR_STATE_ROOT))
    p_dinst.add_argument("--host", default="127.0.0.1")
    p_dinst.add_argument("--port", type=int, default=8000)
    p_dinst.add_argument("--applications-dir", default="")

    p_drm = p_desk_sub.add_parser("remove-entry", help="Remove luna-sol-orchestrator.desktop.")
    p_drm.add_argument("--applications-dir", default="")

    return ap


def _notion_keyring():
    from backend.kde_keyring import FreedesktopSecretServiceKeyring

    return default_keyring()


def _notion_client_from_state_root(
    state_root: Path,
    store: Optional[ProjectStateStore] = None,
    project_id: str = "",
    *,
    read_only: bool = False,
    receipts: Optional[List[Any]] = None,
):
    from integration.notion_integration import NotionApiClient, NotionCredentialMissing, NotionStateStore, resolve_notion_token

    token, src = resolve_notion_token(state_root=state_root, keyring=_notion_keyring())
    if not token:
        raise NotionCredentialMissing(
            f"Notion token not configured ({src}). Run: operator_cli notion connect  (token from notion.so/profile/integrations)."
        )
    sink = None
    if store is not None and project_id:
        nstate = NotionStateStore(store)
        sink = lambda r: nstate.record_receipt(project_id, r)  # noqa: E731
    if receipts is not None:
        sink = receipts.append
    return NotionApiClient(token, receipt_sink=sink, read_only=read_only), src


def _notion_token_command(args: argparse.Namespace) -> Dict[str, Any]:
    from integration.notion_integration import NOTION_CREDENTIAL_PROVIDER, resolve_notion_token

    sroot = Path(args.state_root).expanduser().resolve()
    kr = _notion_keyring()
    if args.action == "connect":
        tf = str(getattr(args, "token_file", "") or "").strip()
        if tf:
            p = Path(tf).expanduser().resolve()
            if not p.is_file():
                raise FileNotFoundError(f"Token file not found: {p}")
            token = p.read_text(encoding="utf-8").strip()
        elif sys.stdin.isatty():
            token = getpass.getpass("Notion internal integration token (stored in KDE Wallet only): ").strip()
        else:
            token = sys.stdin.read().strip()
        if not token:
            raise ValueError("Notion token cannot be empty.")
        kr.store_provider_credential(state_root=sroot, provider=NOTION_CREDENTIAL_PROVIDER, secret_value=token)
        return {"state_root": str(sroot), "provider": NOTION_CREDENTIAL_PROVIDER, "stored": True, "storage": "kde_wallet"}
    if args.action == "disconnect":
        deleted = kr.delete_provider_credential(state_root=sroot, provider=NOTION_CREDENTIAL_PROVIDER)
        return {"state_root": str(sroot), "provider": NOTION_CREDENTIAL_PROVIDER, "deleted": deleted}
    if args.action == "status":
        token, src = resolve_notion_token(state_root=sroot, keyring=kr)
        out: Dict[str, Any] = {"state_root": str(sroot), "notion_token_configured": bool(token), "source": src}
        if token and not getattr(args, "offline", False):
            client, _src = _notion_client_from_state_root(sroot)
            try:
                me = client.get_self()
                out["connectivity"] = "OK"
                out["integration_bot_user_id"] = me.get("id")
                out["integration_name"] = me.get("name")
                out["workspace_name"] = ((me.get("bot") or {}).get("workspace_name"))
            except Exception as exc:
                out["connectivity"] = f"FAILED: {type(exc).__name__}: {str(exc)[:200]}"
            finally:
                client.close()
        return out
    if args.action == "probe":
        from integration.notion_integration import probe_notion_data_source

        reads: List[Dict[str, Any]] = []
        client, src = _notion_client_from_state_root(sroot, read_only=True, receipts=reads)
        try:
            report = probe_notion_data_source(
                client, data_source_id=args.data_source, project_page_id=args.project_page,
                owner_user_ids=list(args.owner_user), max_pages=int(args.max_pages),
            )
        finally:
            client.close()
        report["token_source"] = src
        report["notion_requests"] = [
            {"op": r.operation, "method": r.method, "path": r.path, "http": r.http_status, "outcome": r.outcome} for r in reads
        ]
        report["notion_writes"] = sum(1 for r in reads if r.operation == "NOTION_WRITE")
        report["local_state_written"] = False
        return report
    if args.action == "writeback-test":
        from integration.notion_integration import (
            LostResponseTransport,
            NotionApiClient,
            resolve_notion_token,
            run_writeback_test,
        )

        token, src = resolve_notion_token(state_root=sroot, keyring=_notion_keyring())
        if not token:
            raise RuntimeError(f"Notion token not configured ({src}).")
        receipts: List[Any] = []
        lost = None
        transport = None
        if args.simulate_lost_response != "none":
            lost = LostResponseTransport(
                httpx.HTTPTransport(),
                method="PATCH" if args.simulate_lost_response == "properties" else "POST",
                path_contains="/pages/" if args.simulate_lost_response == "properties" else "/comments",
            )
            transport = lost
        # max_retries=0: an ambiguous write is reconciled by reading back, never by blind re-sending.
        client = NotionApiClient(token, transport=transport, receipt_sink=receipts.append, max_retries=0)
        del token
        from integration.notion_integration import NotionApiError as _NotionApiError

        try:
            report = run_writeback_test(
                client, data_source_id=args.data_source, project_page_id=args.project_page, page_id=args.page,
                effect_key=args.effect_key, include_comment=bool(args.include_comment),
            )
        except _NotionApiError as exc:
            report = {
                "target_page_id": args.page, "effect_key": args.effect_key, "passed": False,
                "status": "BLOCKED — OWNER UI STEP" if exc.status == 403 else "FAILED",
                "error": str(exc)[:300], "http_status": exc.status, "write_outcome": exc.outcome,
                "hint": ("Enable 'Update content' for the integration (Notion > Settings > Connections > Develop "
                         "or manage integrations) and keep it shared only with the test databases.")
                if exc.status == 403 else "",
            }
        finally:
            client.close()
        rows = [
            {"receipt_id": r.receipt_id, "op": r.operation, "method": r.method, "path": r.path, "http": r.http_status,
             "outcome": r.outcome, "notion_request_id": r.notion_request_id, "effect_key": r.effect_key,
             "duration_ms": r.duration_ms, "at": r.created_at_utc, "error": r.error}
            for r in receipts
        ]
        rdir = Path(args.receipts_dir).expanduser().resolve() if args.receipts_dir else sroot / "notion_writeback_test"
        rdir.mkdir(mode=0o700, parents=True, exist_ok=True)
        os.chmod(rdir, 0o700)
        rlog = rdir / "receipts.jsonl"
        os.close(os.open(rlog, os.O_CREAT | os.O_APPEND | os.O_WRONLY, 0o600))
        os.chmod(rlog, 0o600)
        with open(rlog, "a", encoding="utf-8") as fh:
            for row in rows:
                fh.write(json.dumps({**row, "target_page_id": report["target_page_id"]}, sort_keys=True) + "\n")
        report["token_source"] = src
        report["receipts"] = rows
        report["notion_writes_sent"] = sum(1 for r in rows if r["op"] == "NOTION_WRITE")
        report["simulated_lost_response"] = lost.dropped if lost is not None else []
        report["receipts_log"] = str(rdir / "receipts.jsonl")
        report["models_agents_workers_started"] = 0
        return report
    if args.action == "users":
        client, _src = _notion_client_from_state_root(sroot)
        try:
            users = client.list_users()
        finally:
            client.close()
        return {"users": [{"id": u.get("id"), "type": u.get("type"), "name": u.get("name")} for u in users]}
    raise ValueError(f"Unhandled notion action: {args.action}")


def _notion_sources_command(args: argparse.Namespace) -> Dict[str, Any]:
    """Registers the permanent shared sources under the app's own state root and owner key."""
    from dataclasses import asdict

    from integration.notion_sources import (
        SOURCES_PROOF_ACTION,
        NotionSources,
        load_notion_sources,
        save_notion_sources,
        verify_sources_with_notion,
    )

    sroot = Path(args.state_root).expanduser().resolve()
    # The app verifies this record with the key in its own state root, so that key must sign it.
    boundary = TrustedLocalOperatorBoundary(key_path=sroot / "operator.key")
    if args.sources_action == "show":
        current = load_notion_sources(sroot, boundary=boundary)
        return {"state_root": str(sroot), "registered": current is not None, "sources": asdict(current) if current else None}
    if not (args.actor and args.projects and args.tasks and args.owner_user):
        raise ValueError("notion sources set needs --actor, --projects, --tasks and --owner-user.")
    proof = _issue_cli_proof(boundary, args, action=SOURCES_PROOF_ACTION, target_id="notion_sources")
    sources = NotionSources(
        projects_data_source_id=args.projects, tasks_data_source_id=args.tasks, owner_user_ids=list(args.owner_user),
        project_relation_property=args.project_property, depends_on_property=args.depends_on_property,
    )
    client, _src = _notion_client_from_state_root(sroot, read_only=True)
    try:
        titles = verify_sources_with_notion(client, sources)
    finally:
        client.close()
    save_notion_sources(sroot, sources, proof=proof, boundary=boundary)
    return {"status": "REGISTERED", **titles, "sources": asdict(sources),
            "note": "Registration approves no project and grants no execution. New rows in these sources need no further Notion connection."}


def _notion_project_command(args: argparse.Namespace, *, store: ProjectStateStore, boundary: TrustedLocalOperatorBoundary) -> Dict[str, Any]:
    from integration.notion_integration import (
        BINDING_PROOF_ACTION,
        NotionBinding,
        NotionProjectSync,
        NotionStateStore,
        normalize_notion_id,
    )
    from integration.work_backlog import WorkBacklog

    pid = args.project_id
    if store.get_project(pid) is None:
        raise KeyError(f"Project {pid!r} not found.")
    nstate = NotionStateStore(store)

    if args.action in ("status", "connect", "disconnect", "users"):
        return _notion_token_command(args)

    if args.action == "bind":
        proof = _issue_cli_proof(boundary, args, action=BINDING_PROOF_ACTION, target_id=pid)
        boundary.verify_proof(proof, expected_action=BINDING_PROOF_ACTION, expected_target_id=pid)
        sroot = Path(args.state_root).expanduser().resolve()
        binding = NotionBinding(
            project_id=pid,
            data_source_id=args.data_source,
            notion_project_page_id=args.project_page,
            owner_user_ids=list(args.owner_user),
            approval_property=args.approval_property,
            project_relation_property=args.project_property,
            depends_on_property=args.depends_on_property,
            status_property=args.status_property,
            evidence_property=args.evidence_property,
            native_status_property=args.native_status_property,
            native_in_progress_value=args.native_in_progress,
            native_done_value=args.native_done,
            sync_native_status=not bool(args.no_native_status),
            post_comments=not bool(args.no_comments),
            poll_interval_seconds=float(args.poll_seconds),
            created_by=proof.actor_id,
        )
        binding.validate()
        schema_report: Dict[str, Any] = {"checked": False}
        if not args.skip_schema_check:
            client, _src = _notion_client_from_state_root(sroot, store, pid)
            try:
                try:
                    ds = client.retrieve_data_source(binding.data_source_id)
                except Exception:
                    db = client.retrieve_database(binding.data_source_id)
                    sources = db.get("data_sources") or []
                    if len(sources) != 1:
                        raise ValueError("Database has several data sources; pass the data source id explicitly.")
                    binding.data_source_id = normalize_notion_id(sources[0]["id"])
                    ds = client.retrieve_data_source(binding.data_source_id)
                props = {k: (v or {}).get("type") for k, v in (ds.get("properties") or {}).items()}
                problems = []
                expect = {
                    binding.approval_property: ("select",),
                    binding.project_relation_property: ("relation",),
                    binding.status_property: ("select",),
                    binding.evidence_property: ("rich_text",),
                }
                if binding.depends_on_property:
                    expect[binding.depends_on_property] = ("relation",)
                if binding.sync_native_status:
                    expect[binding.native_status_property] = ("status", "select")
                for name, types in expect.items():
                    if props.get(name) not in types:
                        problems.append(f"property '{name}' must be {'/'.join(types)} (found {props.get(name) or 'missing'})")
                if problems:
                    raise ValueError("NOTION_SCHEMA_MISMATCH: " + "; ".join(problems))
                if binding.sync_native_status:
                    binding.native_status_type = props[binding.native_status_property]
                schema_report = {"checked": True, "data_source_id": binding.data_source_id, "properties_ok": sorted(expect)}
            finally:
                client.close()
        saved = nstate.save_binding(binding, boundary=boundary)
        store.record_orchestrator_event(
            project_id=pid, event_type="NOTION_BINDING_CONFIGURED", severity="INFO",
            payload={"binding_id": saved["binding_id"], "actor": proof.actor_id, "data_source_id": binding.data_source_id,
                     "notion_project_page_id": binding.notion_project_page_id},
        )
        return {"status": "BOUND", "binding": saved, "schema": schema_report,
                "note": "Binding grants no execution authority; the project's standing execution policy still governs."}

    if args.action == "unbind":
        proof = _issue_cli_proof(boundary, args, action=BINDING_PROOF_ACTION, target_id=pid)
        boundary.verify_proof(proof, expected_action=BINDING_PROOF_ACTION, expected_target_id=pid)
        n = nstate.revoke_binding(pid)
        store.record_orchestrator_event(project_id=pid, event_type="NOTION_BINDING_REVOKED", severity="INFO",
                                        payload={"actor": proof.actor_id, "revoked": n})
        return {"status": "UNBOUND", "revoked_bindings": n}

    if args.action == "sync":
        binding = nstate.load_active_binding(pid, boundary=boundary)
        if binding is None:
            raise ValueError("NO_NOTION_BINDING: run `operator_cli notion bind` first.")
        if args.no_writeback:
            binding.writeback_enabled = False
        client, _src = _notion_client_from_state_root(Path(args.state_root).expanduser().resolve(), store, pid)
        try:
            sync = NotionProjectSync(store=store, project_id=pid, binding=binding, client=client, execution_mode=args.mode, boundary=boundary)
            res = sync.run_cycle(force_intake=True)
        finally:
            client.close()
        return {"status": "SYNCED" if not res.get("error") else "SYNC_FAILED", **res,
                "note": "Intake only queues owner-approved work; execution happens in the project worker under its policy."}

    if args.action == "backlog":
        items = WorkBacklog(store).list(pid)
        receipts = nstate.list_receipts(pid)
        return {
            "project_id": pid,
            "work_items": [
                {k: i[k] for k in ("work_item_id", "seq", "source", "source_ref", "revision_no", "title", "status",
                                   "status_reason", "task_ids", "execution_origin", "state_version", "writeback_version")}
                for i in items
            ],
            "notion_receipts": {
                "reads": sum(1 for r in receipts if r["operation"] == "NOTION_READ"),
                "writes": sum(1 for r in receipts if r["operation"] == "NOTION_WRITE"),
                "failed_or_unknown": sum(1 for r in receipts if r["outcome"] != "OK"),
            },
        }
    raise ValueError(f"Unhandled notion action: {args.action}")


def dispatch_cli_command(argv: Optional[Sequence[str]] = None) -> Dict[str, Any]:
    ap = build_parser()
    args = ap.parse_args(argv)
    boundary = TrustedLocalOperatorBoundary(args.operator_key_path or None)

    if args.group == "init-operator-key":
        kpath = boundary.ensure_key_initialized()
        return {
            "status": "ok",
            "operator_key_path": str(kpath),
            "key_fingerprint": boundary.key_fingerprint(),
            "permissions": "0600",
        }

    if args.group == "auth" and args.action == "proof":
        proof = boundary.issue_proof(
            actor_id=args.actor,
            action=args.proof_action,
            target_id=args.target_id,
        )
        return {
            "actor_id": proof.actor_id,
            "action": proof.action,
            "target_id": proof.target_id,
            "nonce": proof.nonce,
            "issued_at_epoch": proof.issued_at_epoch,
            "hmac_sha256": proof.hmac_sha256,
        }

    # ---------------- Trusted Device V2, Manual Recovery & KDE Desktop Entry ----------------

    if args.group == "desktop":
        from backend.orchestrator_launcher import install_kde_desktop_entry, remove_kde_desktop_entry

        app_dir = Path(args.applications_dir).expanduser().resolve() if getattr(args, "applications_dir", "") else None
        if args.action == "install-entry":
            return install_kde_desktop_entry(
                state_root=Path(args.state_root).expanduser().resolve(),
                host=args.host,
                port=int(args.port),
                applications_dir=app_dir,
            )
        if args.action == "remove-entry":
            return remove_kde_desktop_entry(applications_dir=app_dir)

    if args.group == "session" and args.action == "issue-unlock":
        from backend.orchestrator_launcher import verify_running_server_identity
        from backend.orchestrator_server import launcher_socket_path, send_launcher_ipc_request

        sroot = Path(args.state_root).expanduser().resolve()
        ident = verify_running_server_identity(sroot, args.host, int(args.port))
        if ident is None:
            raise RuntimeError(
                f"SERVER_NOT_RUNNING: no verified Deciplain server found for state_root={sroot} at {args.host}:{args.port}."
            )
        resp = send_launcher_ipc_request(
            launcher_socket_path(sroot),
            {"op": "issue_unlock_token", "owner_actor": args.actor},
        )
        if not resp.get("ok"):
            raise RuntimeError(str(resp.get("error") or "UNLOCK_ISSUE_FAILED"))
        return {
            "status": "ok",
            "unlock_token": resp["unlock_token"],
            "expires_at_utc": resp["expires_at_utc"],
            "single_use": True,
            "note": "Paste once into UnlockScreen. Note: local terminal access alone does not cryptographically establish physical human presence.",
        }

    if args.group == "notion" and args.action == "sources":
        return _notion_sources_command(args)

    if args.group == "notion" and args.action in ("connect", "disconnect", "status", "users", "probe", "writeback-test") and not getattr(args, "project_id", ""):
        return _notion_token_command(args)

    if args.group == "credentials":
        from backend.kde_keyring import FreedesktopSecretServiceKeyring, resolve_floodgate_api_key

        sroot = Path(args.state_root).expanduser().resolve()
        kr = default_keyring()
        if args.action == "status":
            val, src = resolve_floodgate_api_key(state_root=sroot, keyring=kr, allow_env_fallback=True)
            return {
                "state_root": str(sroot),
                "floodgate_configured": bool(val),
                "source": src,
            }
        if args.action == "delete-floodgate":
            deleted = kr.delete_provider_credential(state_root=sroot, provider="floodgate")
            return {"state_root": str(sroot), "provider": "floodgate", "deleted": deleted}
        if args.action == "set-floodgate":
            key_file = str(getattr(args, "key_file", "") or "").strip()
            if key_file:
                p = Path(key_file).expanduser().resolve()
                if not p.is_file():
                    raise FileNotFoundError(f"Key file not found: {p}")
                secret_val = p.read_text(encoding="utf-8").strip()
            elif sys.stdin.isatty():
                secret_val = getpass.getpass("FloodGate API key (stored in KDE Wallet only): ").strip()
            else:
                secret_val = sys.stdin.read().strip()
            if not secret_val:
                raise ValueError("FloodGate API key cannot be empty.")
            kr.store_provider_credential(state_root=sroot, provider="floodgate", secret_value=secret_val)
            return {
                "state_root": str(sroot),
                "provider": "floodgate",
                "stored": True,
                "storage": "kde_wallet",
            }

    if args.group == "device":
        import hashlib
        import secrets as _secrets
        import time as _time
        from backend.kde_keyring import (
            FreedesktopSecretServiceKeyring,
            KeyringUnavailableError,
            reconcile_store_and_keyring,
        )
        from backend.orchestrator_launcher import verify_running_server_identity
        from backend.orchestrator_security import (
            build_device_enroll_transcript,
            generate_ed25519_keypair,
            sign_ed25519,
        )
        from backend.orchestrator_server import launcher_socket_path, send_launcher_ipc_request
        from backend.trusted_device_store import (
            DEVICE_STATUS_ACTIVE,
            TrustedDeviceStore,
            state_root_sha256,
        )

        sroot = Path(args.state_root).expanduser().resolve()
        dev_store = TrustedDeviceStore(sroot)
        keyring = default_keyring()

        if args.action == "list":
            now = _time.time()
            recs = dev_store.list_devices(include_inactive=not bool(args.active_only))
            return {
                "state_root": str(sroot),
                "devices": [r.to_public_summary(now=now) for r in recs],
            }

        if args.action == "reconcile":
            return reconcile_store_and_keyring(dev_store, keyring)

        if args.action == "revoke":
            updated, rev_epoch = dev_store.revoke_device(
                args.device_id,
                reason=args.reason,
                actor_id=args.actor,
            )
            if updated is None:
                raise KeyError(f"DEVICE_NOT_FOUND: trusted device {args.device_id!r} not found.")
            ipc_notified = False
            revoked_sessions = 0
            sock_p = launcher_socket_path(sroot)
            if sock_p.exists():
                try:
                    ires = send_launcher_ipc_request(
                        sock_p,
                        {"op": "notify_device_revoked", "device_id": args.device_id},
                    )
                    ipc_notified = bool(ires.get("ok"))
                    revoked_sessions = int(ires.get("revoked_sessions_count") or 0)
                except Exception:
                    ipc_notified = False
            keyring_deleted = False
            keyring_note = "deleted"
            try:
                keyring_deleted = keyring.delete_device_private_key(state_root=sroot, device_id=args.device_id)
                if not keyring_deleted:
                    keyring_note = "not_present"
            except KeyringUnavailableError as exc:
                keyring_note = f"keyring_unavailable_db_revocation_authoritative: {exc}"
            return {
                "revoked": True,
                "device": updated.to_public_summary(),
                "revocation_epoch": rev_epoch,
                "ipc_notified": ipc_notified,
                "revoked_in_memory_sessions": revoked_sessions,
                "keyring_deleted": keyring_deleted,
                "keyring_note": keyring_note,
            }

        if args.action == "revoke-all":
            revoked_ids, rev_epoch = dev_store.revoke_all_devices(
                reason=args.reason,
                actor_id=args.actor,
            )
            ipc_notified = False
            revoked_sessions = 0
            sock_p = launcher_socket_path(sroot)
            if sock_p.exists():
                try:
                    ires = send_launcher_ipc_request(
                        sock_p,
                        {"op": "notify_device_revoked", "revoke_all": True},
                    )
                    ipc_notified = bool(ires.get("ok"))
                    revoked_sessions = int(ires.get("revoked_sessions_count") or 0)
                except Exception:
                    ipc_notified = False
            deleted_keys: List[str] = []
            keyring_error: Optional[str] = None
            try:
                for did in revoked_ids:
                    if keyring.delete_device_private_key(state_root=sroot, device_id=did):
                        deleted_keys.append(did)
            except KeyringUnavailableError as exc:
                keyring_error = str(exc)
            return {
                "revoked_all": True,
                "revoked_device_ids": revoked_ids,
                "revocation_epoch": rev_epoch,
                "ipc_notified": ipc_notified,
                "revoked_in_memory_sessions": revoked_sessions,
                "keyring_deleted_ids": deleted_keys,
                "keyring_error": keyring_error,
            }

        if args.action == "pair":
            ident = verify_running_server_identity(sroot, args.host, int(args.port))
            if ident is None:
                raise RuntimeError(
                    f"SERVER_NOT_RUNNING: start Deciplain first (e.g. python3 -m backend.orchestrator_launcher "
                    f"--enroll --state-root {sroot} --host {args.host} --port {args.port}) before pairing."
                )
            # Idempotently clean expired prior pending rows before creating a new pairing
            dev_store.reconcile_expired_enrollments()

            device_id = f"dev_{_secrets.token_hex(12)}"
            enrollment_code = f"pair_{_secrets.token_urlsafe(18)}"
            enrollment_code_sha = hashlib.sha256(enrollment_code.encode("utf-8")).hexdigest()
            raw_priv, pub_b64 = generate_ed25519_keypair()
            priv_buf = bytearray(raw_priv)
            sock_p = launcher_socket_path(sroot)
            stored_in_keyring = False
            try:
                keyring.store_device_private_key(
                    state_root=sroot,
                    device_id=device_id,
                    device_label=args.label,
                    private_key_bytes=bytes(priv_buf),
                    created_at_epoch=_time.time(),
                )
                stored_in_keyring = True
                # Verify KDE Wallet durable read-back before registering with server
                readback = keyring.load_device_private_key(state_root=sroot, device_id=device_id)
                if readback != bytes(priv_buf):
                    raise KeyringUnavailableError("KEYRING_READBACK_MISMATCH: KDE Wallet failed durability verification.")

                b_resp = send_launcher_ipc_request(sock_p, {"op": "enroll_begin", "device_id": device_id})
                if not b_resp.get("ok"):
                    raise RuntimeError(str(b_resp.get("error") or "ENROLL_BEGIN_FAILED"))
                nonce_b64 = str(b_resp["nonce_b64"])
                root_hash = str(b_resp["state_root_sha256"])
                if root_hash != state_root_sha256(sroot):
                    raise RuntimeError("ENROLL_STATE_ROOT_MISMATCH")
                sig_b64 = sign_ed25519(
                    bytes(priv_buf),
                    build_device_enroll_transcript(device_id, root_hash, nonce_b64),
                )
                c_resp = send_launcher_ipc_request(
                    sock_p,
                    {
                        "op": "enroll_complete",
                        "device_id": device_id,
                        "device_label": args.label,
                        "owner_actor": args.actor,
                        "device_public_key_ed25519_b64": pub_b64,
                        "nonce_b64": nonce_b64,
                        "signature_b64": sig_b64,
                        "enrollment_code_sha256": enrollment_code_sha,
                        "ttl_days": int(args.ttl_days),
                    },
                )
                if not c_resp.get("ok"):
                    raise RuntimeError(str(c_resp.get("error") or "ENROLL_COMPLETE_FAILED"))
            except Exception:
                # Roll back ONLY if this specific device_id is NOT committed ACTIVE in SQLite
                cur_rec = dev_store.get_device(device_id)
                if stored_in_keyring and (cur_rec is None or cur_rec.status != DEVICE_STATUS_ACTIVE):
                    try:
                        keyring.delete_device_private_key(state_root=sroot, device_id=device_id)
                    except Exception:
                        pass
                raise
            finally:
                for i in range(len(priv_buf)):
                    priv_buf[i] = 0

            sys.stderr.write(
                "\n====================================================================\n"
                "Trusted Device V2 One-Time Pairing Started\n"
                f"  Device ID      : {device_id}\n"
                f"  Label          : {args.label}\n"
                f"  Enrollment code: {enrollment_code}\n"
                "  Expires in     : 120 seconds (SINGLE-USE — never persisted raw)\n"
                "  Next step      : In the unlocked Deciplain app window, open\n"
                "                   Controls & Safety -> Trust This Browser Profile\n"
                "                   and paste the enrollment code above.\n"
                "====================================================================\n\n"
            )
            sys.stderr.flush()

            if args.no_wait or float(args.wait_seconds) <= 0.0:
                return {
                    "status": "PENDING_BROWSER_BIND",
                    "device_id": device_id,
                    "device_label": args.label,
                    "enrollment_code": enrollment_code,
                    "enrollment_ttl_seconds": 120,
                }

            deadline = _time.monotonic() + float(args.wait_seconds)
            try:
                while _time.monotonic() < deadline:
                    # Check SQLite directly (authoritative even if IPC ack was lost!)
                    cur = dev_store.get_device(device_id)
                    if cur is not None and cur.status == DEVICE_STATUS_ACTIVE:
                        return {
                            "enrolled": True,
                            "status": DEVICE_STATUS_ACTIVE,
                            "device": cur.to_public_summary(),
                            "note": "Enrolled and bound to browser-profile WebCrypto key. Never deleted from KDE Wallet.",
                        }
                    if cur is not None and cur.status in ("CANCELLED", "EXPIRED", "REVOKED"):
                        try:
                            keyring.delete_device_private_key(state_root=sroot, device_id=device_id)
                        except Exception:
                            pass
                        raise RuntimeError(f"ENROLLMENT_ENDED: status={cur.status}")
                    _time.sleep(0.5)
            except KeyboardInterrupt:
                cancelled, final_rec = dev_store.cancel_pending_enrollment(device_id, reason="cli_interrupted")
                if final_rec is not None and final_rec.status == DEVICE_STATUS_ACTIVE:
                    return {
                        "enrolled": True,
                        "status": DEVICE_STATUS_ACTIVE,
                        "device": final_rec.to_public_summary(),
                        "note": "Enrollment committed ACTIVE before interrupt; KDE Wallet credential preserved.",
                    }
                if cancelled:
                    try:
                        keyring.delete_device_private_key(state_root=sroot, device_id=device_id)
                    except Exception:
                        pass
                raise RuntimeError("ENROLLMENT_CANCELLED_BY_USER: pending enrollment rolled back cleanly.")

            # Timeout elapsed — reconcile safely: NEVER delete if committed ACTIVE right at deadline!
            cancelled, final_rec = dev_store.cancel_pending_enrollment(device_id, reason="cli_wait_timeout")
            if final_rec is not None and final_rec.status == DEVICE_STATUS_ACTIVE:
                return {
                    "enrolled": True,
                    "status": DEVICE_STATUS_ACTIVE,
                    "device": final_rec.to_public_summary(),
                    "note": "Enrollment committed ACTIVE at timeout boundary; KDE Wallet credential preserved.",
                }
            if cancelled:
                try:
                    keyring.delete_device_private_key(state_root=sroot, device_id=device_id)
                except Exception:
                    pass
            raise RuntimeError("ENROLLMENT_TIMEOUT: browser did not complete pairing within 120s; cleaned up safely.")

    cfg = _operational_system_config(getattr(args, "credential_state_root", None), getattr(args, "state_root", None),
                                     getattr(args, "state_dir", None))

    if args.group == "project" and args.action == "register":
        from backend.orchestrator_security import (
            ExplicitProjectRegistry,
            _assert_not_protected_state_location,
        )

        ws_raw = Path(args.workspace).expanduser()
        if ".." in ws_raw.parts:
            raise PermissionError("PATH_TRAVERSAL_FORBIDDEN: '..' segment forbidden in --workspace.")
        ws_res = ws_raw.resolve(strict=True)
        if not ws_res.is_dir():
            raise ValueError(f"Workspace path must be an existing directory: {ws_res}")
        _assert_not_protected_state_location(ws_res)

        reg = ExplicitProjectRegistry(args.state_root)
        p_state_dir = reg.state_root / "projects" / args.project_id
        p_db_path = p_state_dir / "orchestrator.db"
        p_state_dir.mkdir(parents=True, exist_ok=True)
        try:
            os.chmod(str(reg.state_root / "projects"), 0o700)
            os.chmod(str(p_state_dir), 0o700)
        except OSError:
            pass
        entry = reg.register_project(
            project_id=args.project_id,
            db_path=p_db_path,
            workspace_path=ws_res,
            state_dir=p_state_dir,
            label=(args.label or "").strip() or args.project_id,
            read_only_workspace=True,
            persist=True,
        )
        p_store = ProjectStateStore(
            entry.db_path,
            enable_orchestrator_v2_schema=True,
            enforce_private_mode=True,
        )
        proj = p_store.create_or_load_project(
            project_id=entry.project_id,
            objective=args.objective.strip(),
            constraints=list(args.constraint),
            workspace_path=str(entry.workspace_path),
            active_luna_model=cfg.luna.primary.model_id,
            active_sol_model=cfg.sol.primary.model_id,
        )
        return {
            "status": "registered",
            "read_only_workspace": entry.read_only_workspace,
            "registry_entry": entry.to_public_dict(),
            "project": proj,
        }

    if not str(args.state_dir or "").strip():
        raise ValueError("--state-dir is required for this command.")
    state_dir = Path(args.state_dir).expanduser().resolve()
    state_dir.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(str(state_dir), 0o700)
    except OSError:
        pass

    if args.group == "preflight":
        pre_path = _resolve_preflight_evidence_path(state_dir)
        if args.action == "run":
            from backend.kde_keyring import resolve_floodgate_api_key

            cred_root = Path(args.credential_state_root).expanduser().resolve() if str(getattr(args, "credential_state_root", "") or "").strip() else state_dir
            api_key, _src = resolve_floodgate_api_key(state_root=cred_root, allow_env_fallback=True)
            if not api_key:
                raise LiveAuthorizationError("FLOODGATE_API_KEY is required in KDE Wallet or environment for `preflight run`.")
            ev = fetch_and_verify_live_floodgate_preflight(
                api_key=api_key,
                frozen_config=cfg,
                operator_boundary=boundary,
                output_path=pre_path,
                base_url=args.base_url,
                catalog_url=args.catalog_url,
                usage_url=args.usage_url,
            )
            return {
                "status": "VERIFIED_READ_ONLY_PREFLIGHT",
                "preflight_evidence_path": str(pre_path),
                "catalog_version": ev["catalog_version"],
                "exact_standard_set_match": ev["exact_standard_set_match"],
                "key_models_count": ev["key_models_count"],
                "standard_offerings_count": ev["standard_offerings_count"],
                "quota_snapshot": ev["quota_snapshot"],
                "verified_models": ev["verified_models"],
            }
        if args.action == "inspect":
            ev = load_and_verify_preflight_evidence(pre_path, operator_boundary=boundary)
            return {"status": "VALID", "preflight_evidence_path": str(pre_path), "evidence": ev}

    store = ProjectStateStore(_resolve_db_path(state_dir, getattr(args, "db_path", "")))

    if args.group == "notion":
        return _notion_project_command(args, store=store, boundary=boundary)

    if args.group == "project":
        if args.action == "create":
            ws = Path(args.workspace).expanduser().resolve()
            if args.seed_quotaguard_pilot:
                contract = seed_quotaguard_pilot_project(ws, overwrite=True)
                try:
                    os.chmod(str(ws), 0o700)
                except OSError:
                    pass
                obj = args.objective or PILOT_OBJECTIVE
                cons = list(args.constraint) if args.constraint else list(PILOT_CONSTRAINTS)
            else:
                if not args.objective:
                    raise ValueError("--objective is required unless --seed-quotaguard-pilot is set.")
                cpath = ws / "verification_contract.json"
                if not cpath.exists():
                    raise FileNotFoundError(f"Expected verification_contract.json at {cpath}")
                contract = ProjectVerificationContract.from_json_file(cpath)
                obj = args.objective
                cons = list(args.constraint)
            proj = store.create_or_load_project(
                project_id=args.project_id,
                objective=obj,
                constraints=cons,
                workspace_path=str(ws),
                active_luna_model=cfg.luna.primary.model_id,
                active_sol_model=cfg.sol.primary.model_id,
            )
            store.record_checkpoint(
                project_id=args.project_id,
                phase="PROJECT_CREATED_BY_CLI",
                active_task_id=None,
                state_snapshot={"workspace": str(ws), "project_name": contract.project_name},
            )
            return {"status": "created", "project": proj}
        if args.action == "inspect":
            snap = store.export_project_snapshot(args.project_id)
            return {
                "project": snap["project"],
                "task_count": len(snap["tasks"]),
                "active_global_hold": store.get_active_global_rejection_hold(args.project_id),
                "active_live_grant": store.get_active_live_project_authorization(args.project_id),
                "open_incidents": [i for i in snap["model_incidents"] if i["status"] != "RESOLVED"],
                "effective_liability_micro_usd": snap["effective_liability_micro_usd"],
                "unresolved_liability_count": len(
                    [o for o in snap["external_outcomes"] if o["outcome_status"] == "UNRESOLVED_LIABILITY"]
                ),
            }

    if args.group == "plan":
        if args.action == "generate":
            contract = _load_contract_for_project(store, args.project_id, args.contract)
            engine = _build_engine(
                state_dir=state_dir,
                store=store,
                boundary=boundary,
                project_id=args.project_id,
                mode=args.mode,
                base_url=args.base_url,
            )
            ok_plan, tasks, alert_id = engine.ensure_validated_plan(project_id=args.project_id, contract=contract)
            proj = store.get_project(args.project_id)
            return {
                "ok": ok_plan,
                "project_id": args.project_id,
                "plan_revision": proj["plan_revision"] if proj else 0,
                "plan_hash": proj["plan_hash"] if proj else "",
                "alert_id": alert_id,
                "tasks": tasks,
            }
        if args.action == "inspect":
            proj = store.get_project(args.project_id)
            tasks = store.list_tasks(args.project_id)
            return {
                "project_id": args.project_id,
                "plan_revision": proj["plan_revision"] if proj else 0,
                "plan_hash": proj["plan_hash"] if proj else "",
                "tasks": tasks,
            }

    if args.group == "run":
        if args.action in ("pause", "stop"):
            target_state = "PAUSED" if args.action == "pause" else "STOPPED"
            proof = _issue_cli_proof(boundary, args, action=f"operator_{args.action}", target_id=args.project_id)
            boundary.verify_proof(proof, expected_action=f"operator_{args.action}", expected_target_id=args.project_id)
            proj = store.set_operator_run_state(args.project_id, target_state)
            store.record_checkpoint(
                project_id=args.project_id,
                phase=f"OPERATOR_{target_state}",
                active_task_id=None,
                state_snapshot={"actor": proof.actor_id, "run_state": target_state},
            )
            notify_local_service_wakeup(state_dir, reason=f"operator_{args.action}")
            return {"status": target_state, "project": proj}

        contract = _load_contract_for_project(store, args.project_id, args.contract)
        proj = store.get_project(args.project_id)
        ws = Path(proj["workspace_path"])
        if args.action == "resume":
            store.set_operator_run_state(args.project_id, "RUNNING")
            rec = store.recover_on_restart(args.project_id, workspace_dir=ws)
        else:
            rec = None
            if args.action == "start":
                store.set_operator_run_state(args.project_id, "RUNNING")
        fb_list = [k.strip().lower() for k in (getattr(args, "external_agent_fallback", "") or "").split(",") if k.strip()]
        engine = _build_engine(
            state_dir=state_dir,
            store=store,
            boundary=boundary,
            project_id=args.project_id,
            mode=args.mode,
            base_url=args.base_url,
            external_agent=getattr(args, "external_agent", "none"),
            external_agent_fallback=fb_list,
            enable_automatic_agent_handoff=bool(getattr(args, "auto_handoff", False)),
        )
        if args.action == "step":
            res = engine.execute_single_step(
                project_id=args.project_id,
                workspace_dir=ws,
                contract=contract,
                target_task_id=(getattr(args, "task_id", "") or None),
                max_correction_turns_override=getattr(args, "max_correction_turns", None),
            )
            return {"action": "step", "recovery": rec, "result": res}
        res = engine.run_until_blocked_or_done(project_id=args.project_id, workspace_dir=ws, contract=contract)
        return {"action": args.action, "recovery": rec, "result": res}

    if args.group == "tasks" and args.action == "inspect":
        snap = store.export_project_snapshot(args.project_id)
        return {
            "project_id": args.project_id,
            "tasks": snap["tasks"],
            "human_decisions": snap["human_decisions"],
            "promotion_journals": snap["promotion_journals"],
            "recovery_checkpoints": snap["recovery_checkpoints"],
        }

    if args.group == "artifacts" and args.action == "inspect":
        snap = store.export_project_snapshot(args.project_id)
        arts = snap["model_artifacts"]
        vers = snap["verification_results"]
        if args.task_id:
            arts = [a for a in arts if a["task_id"] == args.task_id]
            vers = [v for v in vers if v["task_id"] == args.task_id]
        if args.include_payload:
            enriched = []
            for a in arts:
                full = store.get_artifact_with_hash_check(a["artifact_id"])
                enriched.append(full)
            arts = enriched
        return {"project_id": args.project_id, "artifacts": arts, "verifications": vers}

    if args.group == "decision":
        act_name = f"decision_{args.action}"
        proof = _issue_cli_proof(boundary, args, action=act_name, target_id=args.decision_id)
        actor = boundary.verify_proof(proof, expected_action=act_name, expected_target_id=args.decision_id)
        resolved = store.resolve_human_decision(
            decision_id=args.decision_id,
            decision="APPROVED" if args.action == "approve" else "REJECTED",
            resolved_by=actor,
            decision_note=args.note,
            expected_task_revision=args.expected_task_revision,
            expected_artifact_sha256=args.expected_artifact_sha256,
        )
        notify_local_service_wakeup(state_dir, reason=f"human_decision_{args.action}")
        return {"status": resolved["status"], "decision": resolved, "proof_actor": actor}

    if args.group == "hold":
        if args.action == "inspect":
            snap = store.export_project_snapshot(args.project_id)
            return {
                "project_id": args.project_id,
                "active_hold": store.settle_requested_hold(args.project_id),
                "all_holds": snap["global_rejection_holds"],
            }
        if args.action == "trigger":
            proof = _issue_cli_proof(boundary, args, action="trigger_global_human_rejection", target_id=args.project_id)
            engine = _build_engine(
                state_dir=state_dir, store=store, boundary=boundary, project_id=args.project_id, mode="offline-demo"
            )
            hold = engine.trigger_global_human_rejection(
                project_id=args.project_id,
                owner_statement=args.statement,
                triggered_by=proof.actor_id,
                operator_proof=proof,
            )
            notify_local_service_wakeup(state_dir, reason="global_hold_triggered")
            return {"status": "STOPPING" if hold["status"] == HOLD_REQUESTED else "GLOBAL_HUMAN_REJECTION_HOLD", "hold": hold}
        if args.action == "clarify":
            contract = _load_contract_for_project(store, args.project_id)
            engine = _build_engine(
                state_dir=state_dir,
                store=store,
                boundary=boundary,
                project_id=args.project_id,
                mode=args.mode,
                base_url=args.base_url,
            )
            hold = engine.record_global_rejection_clarification(
                project_id=args.project_id,
                hold_id=args.hold_id,
                owner_clarification=args.clarification,
                changed_requirements=args.changed_req or [args.clarification],
                contract=contract,
                affected_task_ids=args.affected_task or None,
            )
            notify_local_service_wakeup(state_dir, reason="global_hold_clarified")
            return {"status": hold["status"], "hold": hold}
        if args.action == "release":
            proof = _issue_cli_proof(boundary, args, action="authorize_global_rejection_resume", target_id=args.hold_id)
            engine = _build_engine(
                state_dir=state_dir, store=store, boundary=boundary, project_id=args.project_id, mode="offline-demo"
            )
            res = engine.authorize_global_rejection_resume(
                project_id=args.project_id,
                hold_id=args.hold_id,
                authorized_by=proof.actor_id,
                resume_note=args.note,
                operator_proof=proof,
            )
            notify_local_service_wakeup(state_dir, reason="global_hold_released")
            return {"status": "AUTHORIZED_TO_RESUME", "result": res}

    if args.group == "incidents" and args.action == "inspect":
        snap = store.export_project_snapshot(args.project_id)
        return {
            "project_id": args.project_id,
            "model_route_states": snap["model_route_states"],
            "model_incidents": snap["model_incidents"],
        }

    if args.group == "recovery":
        if args.action == "report":
            target = f"{args.project_id}:{args.role}:{args.model_id}"
            proof = _issue_cli_proof(boundary, args, action="report_provider_repair", target_id=target)
            engine = _build_engine(
                state_dir=state_dir, store=store, boundary=boundary, project_id=args.project_id, mode="offline-demo"
            )
            inc = engine.report_provider_repair(
                project_id=args.project_id,
                role=args.role,
                model_id=args.model_id,
                reported_by=proof.actor_id,
                repair_note=args.note,
                operator_proof=proof,
            )
            return {"status": inc["status"], "incident": inc}
        if args.action == "verify":
            target = f"{args.project_id}:{args.role}:{args.model_id}"
            proof = _issue_cli_proof(boundary, args, action="verify_primary_recovery", target_id=target)
            engine = _build_engine(
                state_dir=state_dir,
                store=store,
                boundary=boundary,
                project_id=args.project_id,
                mode=args.mode,
                base_url=args.base_url,
            )
            res = engine.verify_primary_recovery(
                project_id=args.project_id,
                role=args.role,
                model_id=args.model_id,
                authorized_by=proof.actor_id,
                authorization_reference=args.auth_ref,
                operator_proof=proof,
            )
            return res
        if args.action == "restore":
            engine = _build_engine(
                state_dir=state_dir, store=store, boundary=boundary, project_id=args.project_id, mode="offline-demo"
            )
            return engine.apply_safe_boundary_primary_restore(project_id=args.project_id, role=args.role)

    if args.group == "spending":
        if args.action == "inspect":
            snap = store.export_project_snapshot(args.project_id)
            return {
                "project_id": args.project_id,
                "effective_liability_micro_usd": snap["effective_liability_micro_usd"],
                "project_cumulative_dispatches": snap["project_cumulative_dispatches"],
                "external_outcomes": snap["external_outcomes"],
                "unresolved_liabilities": [
                    o for o in snap["external_outcomes"] if o["outcome_status"] == "UNRESOLVED_LIABILITY"
                ],
                "dispatch_telemetry": snap["dispatch_telemetry"],
                "live_project_authorizations": snap["live_project_authorizations"],
            }
        if args.action == "reconcile":
            proof = _issue_cli_proof(boundary, args, action="reconcile_external_outcome", target_id=args.outcome_id)
            actor = boundary.verify_proof(
                proof, expected_action="reconcile_external_outcome", expected_target_id=args.outcome_id
            )
            rec = store.reconcile_external_outcome(
                outcome_id=args.outcome_id,
                reconciled_status=args.status,
                reconciled_by=actor,
                actual_billed_micro_usd=args.actual_micro_usd,
                reconciliation_note=args.note,
            )
            return {"status": rec["outcome_status"], "outcome": rec}

    if args.group == "auth":
        if args.action == "inspect":
            return {
                "project_id": args.project_id,
                "paid_benchmark_dispatch_allowed": cfg.paid_benchmark_dispatch_allowed,
                "active_grant": store.get_active_live_project_authorization(args.project_id),
                "all_grants": store.list_live_project_authorizations(args.project_id),
            }
        if args.action == "grant":
            proj = store.get_project(args.project_id)
            if proj is None:
                raise KeyError(f"Project {args.project_id!r} not found.")
            proof = _issue_cli_proof(
                boundary, args, action="grant_live_project_authorization", target_id=args.project_id
            )
            actions_list = [a.strip() for a in args.actions.split(",") if a.strip()]
            grant = create_signed_live_project_grant(
                boundary=boundary,
                frozen_config=cfg,
                project_id=args.project_id,
                workspace_dir=proj["workspace_path"],
                approved_actions=actions_list,
                approved_model_routes=None,
                plan_revision=int(proj["plan_revision"]),
                plan_hash=str(proj["plan_hash"]),
                max_spend_micro_usd=int(args.max_spend_micro_usd),
                max_request_micro_usd=int(args.max_request_micro_usd),
                max_dispatch_count=int(args.max_dispatches),
                cumulative_max_dispatches=args.cumulative_max_dispatches,
                prior_cumulative_dispatches=store.get_project_cumulative_dispatches(args.project_id),
                prior_effective_liability_micro_usd=store.get_effective_liability_micro_usd(args.project_id),
                ttl_seconds=float(args.ttl_seconds),
                owner_proof=proof,
                approval_note=args.note,
            )
            saved = store.save_live_project_authorization(grant)
            store.record_checkpoint(
                project_id=args.project_id,
                phase="LIVE_PROJECT_AUTHORIZATION_GRANTED",
                active_task_id=None,
                state_snapshot={
                    "grant_id": saved["grant_id"],
                    "plan_revision": saved["plan_revision"],
                    "max_spend_micro_usd": saved["max_spend_micro_usd"],
                    "max_dispatch_count": saved["max_dispatch_count"],
                },
            )
            notify_local_service_wakeup(state_dir, reason="live_grant_issued")
            return {"status": "ACTIVE", "grant": saved}
        if args.action == "revoke":
            proof = _issue_cli_proof(boundary, args, action="revoke_live_project_authorization", target_id=args.grant_id)
            boundary.verify_proof(
                proof, expected_action="revoke_live_project_authorization", expected_target_id=args.grant_id
            )
            revoked = store.update_live_project_authorization_status(args.grant_id, "REVOKED")
            notify_local_service_wakeup(state_dir, reason="live_grant_revoked")
            return {"status": "REVOKED", "grant": revoked}

    if args.group == "agents":
        if args.action == "probe":
            ctl = _build_external_agent_controller(store=store, boundary=boundary)
            return {"status": "ok", "adapters": ctl.probe_all_adapters()}
        if args.action == "grants":
            return {
                "project_id": args.project_id,
                "project_cumulative_external_runs": store.get_project_cumulative_external_runs(args.project_id),
                "active_external_grant": store.get_active_external_agent_authorization(args.project_id),
                "all_external_grants": store.list_external_agent_authorizations(args.project_id),
            }
        if args.action == "grant":
            proj = store.get_project(args.project_id)
            if proj is None:
                raise KeyError(f"Project {args.project_id!r} not found.")
            proof = _issue_cli_proof(
                boundary, args, action="grant_external_agent_authorization", target_id=args.project_id
            )
            kinds = [k.strip().lower() for k in args.agents.split(",") if k.strip()]
            grant = create_signed_external_agent_grant(
                boundary=boundary,
                project_id=args.project_id,
                workspace_dir=proj["workspace_path"],
                approved_agent_kinds=kinds,
                plan_revision=int(proj["plan_revision"]),
                plan_hash=str(proj["plan_hash"]),
                max_runs=int(args.max_runs),
                cumulative_max_runs=args.cumulative_max_runs,
                prior_cumulative_runs=store.get_project_cumulative_external_runs(args.project_id),
                allow_dirty_git=bool(args.allow_dirty_git),
                ttl_seconds=float(args.ttl_seconds),
                owner_proof=proof,
                approval_note=args.note,
            )
            saved = store.save_external_agent_authorization(grant)
            store.record_checkpoint(
                project_id=args.project_id,
                phase="EXTERNAL_AGENT_AUTHORIZATION_GRANTED",
                active_task_id=None,
                state_snapshot={
                    "grant_id": saved["grant_id"],
                    "approved_agent_kinds": saved["approved_agent_kinds"],
                    "max_runs": saved["max_runs"],
                    "cumulative_max_runs": saved["cumulative_max_runs"],
                },
            )
            notify_local_service_wakeup(state_dir, reason="external_grant_issued")
            explicit = (
                int(saved["max_runs"]) > 0
                or int(saved["cumulative_max_runs"]) > 0
                or float(saved["expires_at_epoch"]) > 0.0
            )
            return {
                "status": "ACTIVE",
                "grant": saved,
                "limits": {
                    "mode": "EXPLICIT_OWNER_LIMITS_ENFORCED_FOR_ALL_RUNS" if explicit else "STANDING_NO_LOCAL_LIMITS",
                    "max_runs": int(saved["max_runs"]),
                    "cumulative_max_runs": int(saved["cumulative_max_runs"]),
                    "expires_at_epoch": float(saved["expires_at_epoch"]),
                },
            }
        if args.action == "revoke":
            proof = _issue_cli_proof(
                boundary, args, action="revoke_external_agent_authorization", target_id=args.grant_id
            )
            boundary.verify_proof(
                proof, expected_action="revoke_external_agent_authorization", expected_target_id=args.grant_id
            )
            revoked = store.update_external_agent_authorization_status(args.grant_id, "REVOKED")
            notify_local_service_wakeup(state_dir, reason="external_grant_revoked")
            return {"status": "REVOKED", "grant": revoked}
        if args.action == "runs":
            return {
                "project_id": args.project_id,
                "runs": store.list_external_agent_runs(args.project_id, task_id=args.task_id or None),
                "sessions": store.list_external_agent_sessions(args.project_id),
            }
        if args.action == "events":
            return {"run_id": args.run_id, "events": store.list_external_agent_events(args.run_id)}
        if args.action == "check-isolation":
            ctl = _build_external_agent_controller(store=store, boundary=boundary)
            default_targets = [
                boundary.key_path,
                Path.home() / ".config" / "ai_model_benchmark" / "secrets" / "floodgate.key",
                Path.home() / ".codex" / "config.toml",
                Path.home() / ".claude",
                Path.cwd() / "README.md",
            ] + [Path(c) for c in (args.canary or [])]
            iso_res = ctl.verify_isolation_boundaries_with_canaries(
                agent_kind=args.agent, canary_paths=default_targets
            )
            auth_res = ctl.verify_subscription_auth_in_sandbox(args.agent)
            return {
                "status": "ISOLATION_AND_AUTH_VERIFIED" if (iso_res["isolated_ok"] and auth_res["ok"]) else "FAILED",
                "agent_kind": args.agent,
                "isolation": iso_res,
                "subscription_auth": auth_res,
            }
        if args.action == "availability":
            return {
                "project_id": args.project_id,
                "availability": store.list_external_agent_availability(args.project_id),
            }
        if args.action == "handoffs":
            return {
                "project_id": args.project_id,
                "handoffs": store.list_external_agent_handoffs(
                    args.project_id,
                    task_id=args.task_id or None,
                    status=args.status or None,
                ),
            }
        if args.action == "restore-verify":
            target = f"{args.project_id}:{args.agent}"
            proof = _issue_cli_proof(boundary, args, action="verify_external_agent_recovery", target_id=target)
            engine = _build_engine(
                state_dir=state_dir,
                store=store,
                boundary=boundary,
                project_id=args.project_id,
                mode="offline-demo",
                external_agent=args.agent,
                enable_automatic_agent_handoff=True,
            )
            res = engine.verify_external_agent_recovery(
                project_id=args.project_id,
                agent_kind=args.agent,
                verified_by=proof.actor_id,
                operator_proof=proof,
                note=args.note,
            )
            notify_local_service_wakeup(state_dir, reason="external_agent_restore_verified")
            return res
        if args.action == "restore-apply":
            engine = _build_engine(
                state_dir=state_dir,
                store=store,
                boundary=boundary,
                project_id=args.project_id,
                mode="offline-demo",
                external_agent=args.agent,
                enable_automatic_agent_handoff=True,
            )
            res = engine.apply_safe_boundary_external_agent_restore(
                project_id=args.project_id,
                agent_kind=args.agent,
            )
            notify_local_service_wakeup(state_dir, reason="external_agent_restore_applied")
            return res

    if args.group == "service":
        if args.action == "status":
            return inspect_local_service_status(
                state_dir=state_dir,
                project_id=args.project_id,
                store=store,
                boundary=boundary,
            )
        if args.action == "logs":
            return {
                "project_id": args.project_id,
                "log_file": str(state_dir / "service.log"),
                "log_entries": read_redacted_service_log_tail(state_dir, limit=int(args.limit)),
                "service_events": store.list_service_events(args.project_id, limit=int(args.limit)),
            }
        if args.action in ("pause", "resume", "stop"):
            state_map = {"pause": "PAUSED", "resume": "RUNNING", "stop": "STOPPED"}
            target_state = state_map[args.action]
            proof = _issue_cli_proof(boundary, args, action=f"operator_{args.action}", target_id=args.project_id)
            boundary.verify_proof(proof, expected_action=f"operator_{args.action}", expected_target_id=args.project_id)
            proj = store.set_operator_run_state(args.project_id, target_state)
            store.record_checkpoint(
                project_id=args.project_id,
                phase=f"SERVICE_OPERATOR_{target_state}",
                active_task_id=None,
                state_snapshot={"actor": proof.actor_id, "run_state": target_state},
            )
            woken = notify_local_service_wakeup(state_dir, reason=f"service_{args.action}")
            return {"status": target_state, "woken": woken, "project": proj}
        if args.action == "wakeup":
            woken = notify_local_service_wakeup(state_dir, reason=args.reason)
            return {"project_id": args.project_id, "woken": woken, "reason": args.reason}
        if args.action == "render-systemd":
            repo_root = Path(__file__).resolve().parent.parent
            return render_systemd_user_unit(
                project_id=args.project_id,
                state_dir=state_dir,
                repo_root=repo_root,
                operator_key_path=boundary.key_path,
                mode=args.mode,
                external_agent=args.external_agent,
                external_agent_fallback=args.external_agent_fallback,
                max_idle_wait_seconds=float(args.max_wait_seconds),
            )
        if args.action == "run":
            contract = _load_contract_for_project(
                store, args.project_id, args.contract, allow_read_only_default=True
            )
            proj = store.get_project(args.project_id)
            if proj is None:
                raise KeyError(f"Project {args.project_id!r} not found.")
            ws = Path(proj["workspace_path"])
            fb_list = [
                k.strip().lower()
                for k in (getattr(args, "external_agent_fallback", "") or "").split(",")
                if k.strip()
            ]
            ext_enabled = (args.external_agent in ("codex", "claude_code", "antigravity")) or bool(fb_list)
            if ext_enabled and (contract.is_read_only_default or not contract.allowed_write_paths):
                raise PermissionError(
                    "VERIFICATION_CONTRACT_REQUIRED_FOR_EXTERNAL_AGENTS: external coding agents cannot run "
                    "without an explicit valid scoped verification_contract.json in the workspace."
                )
            cred_root = (
                Path(args.credential_state_root).expanduser().resolve()
                if str(getattr(args, "credential_state_root", "") or "").strip()
                else state_dir
            )
            engine = _build_engine(
                state_dir=state_dir,
                store=store,
                boundary=boundary,
                project_id=args.project_id,
                mode=args.mode,
                base_url=args.base_url,
                external_agent=args.external_agent,
                external_agent_fallback=fb_list,
                enable_automatic_agent_handoff=bool(args.auto_handoff or len(fb_list) >= 2),
                credential_state_root=cred_root,
            )
            req_auth = True if (args.mode == "live" or ext_enabled) else (not bool(args.allow_unauthenticated_offline_demo))
            svc_cfg = ServiceConfig(
                project_id=args.project_id,
                state_dir=state_dir,
                workspace_dir=ws,
                mode=args.mode,
                external_agent=args.external_agent if args.external_agent != "none" else None,
                external_agent_fallback=tuple(fb_list),
                enable_automatic_agent_handoff=bool(args.auto_handoff or len(fb_list) >= 2),
                require_valid_authorization=req_auth,
                max_idle_wait_seconds=float(args.max_wait_seconds),
            )
            notion_sync = None

            def _connect_notion():
                from integration.notion_integration import build_project_notion_sync

                return build_project_notion_sync(
                    store=store,
                    project_id=args.project_id,
                    boundary=boundary,
                    execution_mode=args.mode,
                    credential_state_root=cred_root,
                )

            try:
                notion_sync, notion_reason = _connect_notion()
            except Exception as exc:  # a broken binding must never stop the worker's existing work
                notion_reason = f"NOTION_SYNC_UNAVAILABLE: {type(exc).__name__}: {str(exc)[:200]}"
            if notion_reason != "NO_NOTION_BINDING":
                store.record_orchestrator_event(
                    project_id=args.project_id,
                    event_type="NOTION_SYNC_READY" if notion_sync is not None else "NOTION_SYNC_DISABLED",
                    severity="INFO" if notion_sync is not None else "WARNING",
                    payload={"reason": notion_reason},
                )
            service = LocalExecutionService(
                config=svc_cfg,
                store=store,
                engine=engine,
                contract=contract,
                boundary=boundary,
                notion_sync=notion_sync,
                notion_sync_factory=lambda: _connect_notion()[0],
            )
            max_cycles = 1 if args.once else args.max_cycles
            return service.run_forever(
                max_cycles=max_cycles,
                stop_when_idle=bool(args.stop_when_idle or args.once),
            )

    raise ValueError(f"Unhandled command: {args.group} {getattr(args, 'action', '')}")


def main(argv: Optional[Sequence[str]] = None) -> None:
    try:
        out = dispatch_cli_command(argv)
        print(json.dumps(out, indent=2))
    except Exception as exc:
        print(json.dumps({"error": type(exc).__name__, "message": str(exc)}, indent=2), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()

