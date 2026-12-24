"""The live transport for providers the user configures (OpenAI-compatible, Anthropic Messages), and the role router.

`ProviderWorkflowTransport` runs the same safety sequence as the FloodGate transport, step for step, without the parts
that only exist for FloodGate (its catalog, tariff preflight and reservation database):

  1. stop if the owner cancelled;
  2. refuse while an earlier request's charge is unknown (automatic work: any in the project; a chat message: only one
     for that same message), during a rejection hold, or while the project is paused/stopped (chat excepted);
  3. verify the owner-signed grant for this action, role, model, endpoint and provider binding;
  4. resolve the key for this provider's own address (none if the provider needs none);
  5. record the request as pending, refusing it if the same request was already sent (no double charge);
  6. right before sending: the owner's approval callback, the run state, the grant again, one dispatch slot, and one
     transaction that rechecks grant status and unsettled charges;
  7. send once (no retries, no redirects), streaming text to the conversation as it arrives;
  8. settle the outcome honestly, validate the output, store redacted telemetry.

Cost honesty. Deciplain never invents a price or a charge. Each request records one of:
  reported      the provider reported the cost in the reply (copied exactly);
  estimated     tokens the provider reported × prices the user entered or the provider's own list states;
  unknown       neither is available;
  none_declared the user declared that this provider never charges (for example a model on this computer).
Only a reported cost in a currency the user's preset names is stored as a billed amount.

Settlement follows the FloodGate client's rules: a request that certainly never reached the provider, was refused with
400/401/403/404, or answered with a redirect cost nothing; a reply that completed is committed; anything else whose charge
cannot be known (stopped mid-reply, time-out, 429/5xx without usage) stays an unresolved liability until the owner settles
it, unless the user declared that the provider never charges.

`RoleRoutedTransport` sends each request to the transport of the provider its route is bound to. A configuration that
uses only the original FloodGate route never reaches this module: it keeps exactly the earlier code path.
"""

from __future__ import annotations

from decimal import Decimal
import json
import os
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, List, Mapping, Optional

from integration.frozen_config import FrozenSystemConfig, RoleModelConfig
from integration.live_floodgate_transport import (
    ERROR_CATEGORY_CREDENTIALS,
    ERROR_CATEGORY_DNS_NETWORK,
    ERROR_CATEGORY_LOCAL_APP,
    ERROR_CATEGORY_LOCAL_AUTH,
    ERROR_CATEGORY_PROVIDER_HTTP,
    ERROR_CATEGORY_TIMEOUT,
    FloodgateTransportError,
    LiabilityBlockedTransportError,
    build_transport_diagnostics,
    build_workflow_prompts,
    classify_http_status_failure,
    validate_live_model_output,
)
from integration.live_project_auth import (
    LiveAuthorizationError,
    TrustedLocalOperatorBoundary,
    verify_live_authorization_for_dispatch,
)
from integration.project_store import DuplicateProviderDispatch, ProjectStateStore
from integration.provider_adapters import AdapterRefused, ProviderCallResult, adapter_for, redact
from integration.runtime_config import OperationalConfig, resolve_profile_credential
from integration.workflow_engine import WorkflowTransportResponse, redact_incident_text

JSON_TURN_TYPES = ("plan", "plan_correction", "sol_review", "post_execution_eval", "replan_after_global_rejection",
                   "state_update", "luna_relay", "recovery_probe")
ZERO_COST_HTTP_STATUSES = (400, 401, 403, 404)


class ProviderTransportError(FloodgateTransportError):
    """A request was refused or failed before a provider answered. `transport_diagnostics` says which, without secrets."""


def max_tokens_for_turn(model: RoleModelConfig, turn_type: str) -> int:
    """Same limits per kind of turn as the FloodGate transport."""
    if turn_type in ("correction", "plan_correction", "replan_after_global_rejection"):
        return int(model.max_output_tokens_correction)
    if turn_type == "recovery_probe":
        return 256
    if turn_type == "conversation":
        return min(int(model.max_output_tokens_oneshot), 4096)
    if turn_type in ("sol_review", "post_execution_eval", "state_update", "luna_relay"):
        return min(int(model.max_output_tokens_oneshot), 16384)
    return int(model.max_output_tokens_oneshot)


def scenario_key(*, project_id: str, task_id: Optional[str], task_revision: int, turn_type: str, role: str,
                 conversation_key: Optional[str], prompt_payload: Mapping[str, Any]) -> str:
    """What makes two requests "the same request". Identical to the FloodGate transport's reservation scenario."""
    if conversation_key is not None:
        return f"{project_id}:conv:{conversation_key}:{role}:conversation"
    if turn_type == "sol_review" and prompt_payload.get("reviewed_artifact_id"):
        return f"{project_id}:{task_id or 'project'}:rev{task_revision}:sol_review:{prompt_payload['reviewed_artifact_id']}"
    if turn_type == "replan_after_global_rejection" and prompt_payload.get("hold_id"):
        clar_cnt = len(prompt_payload.get("clarification_turns") or ())
        inp_sig = str(prompt_payload.get("replan_input_sha256") or "")[:12]
        suffix = f":h{inp_sig}" if inp_sig else ""
        return (f"{project_id}:hold:{prompt_payload['hold_id']}:rev{task_revision}:"
                f"t{clar_cnt}{suffix}:replan_after_global_rejection")
    return f"{project_id}:{task_id or 'project'}:rev{task_revision}:{turn_type}"


def cost_record(*, profile: Mapping[str, Any], extras: Mapping[str, Any], result: ProviderCallResult) -> Dict[str, Any]:
    """The cost of one request as far as it is known, labelled by where the number comes from. Never invented."""
    usage = dict(result.usage or {})
    out: Dict[str, Any] = {"usage_reported": bool(usage), "usage": usage or None}
    if profile.get("billing") == "none":
        out.update(status="none_declared", amount=None, currency=None,
                   basis="You declared that this provider never charges.")
        return out
    if result.reported_cost is not None:
        out.update(status="reported", amount=result.reported_cost, currency=profile.get("reported_cost_currency"),
                   basis="Reported by the provider in its reply.")
        return out
    pricing = extras.get("pricing")
    if pricing and "input_tokens" in usage and "output_tokens" in usage:
        est = (Decimal(usage["input_tokens"]) * Decimal(pricing["input_per_mtok"])
               + Decimal(usage["output_tokens"]) * Decimal(pricing["output_per_mtok"])) / Decimal(1_000_000)
        src = "the provider's own price list" if pricing.get("source") == "provider_listed" else "the prices you entered"
        out.update(status="estimated", amount=format(est.normalize(), "f"), currency="USD",
                   basis=f"Estimated from the token counts the provider reported and {src}; not a bill.")
        return out
    out.update(status="unknown", amount=None, currency=None,
               basis=("The provider reported no cost" + ("" if usage else " and no token counts")
                      + (", and no prices are known for this model." if not pricing else ".")))
    return out


def _usd_to_micro(amount: str) -> int:
    d = Decimal(amount) * Decimal(1_000_000)
    i = int(d)
    return i + (1 if d > i else 0)


class ProviderWorkflowTransport:
    """Live transport for one configured provider profile (adapter openai_chat or anthropic_messages)."""

    def __init__(
        self,
        *,
        project_id: str,
        workspace_dir: str | Path,
        frozen_config: FrozenSystemConfig,
        operational: OperationalConfig,
        project_store: ProjectStateStore,
        operator_boundary: TrustedLocalOperatorBoundary,
        credential_state_root: str | Path,
        keyring: Any = None,
        environ: Mapping[str, str] = os.environ,
        clock_fn: Callable[[], float] = time.time,
        pre_post_hook: Optional[Callable[[Dict[str, Any]], None]] = None,
        credential_resolver: Optional[Callable[[Mapping[str, Any]], tuple]] = None,
    ) -> None:
        self.project_id = str(project_id)
        self.workspace_dir = Path(workspace_dir).resolve()
        self.frozen_config = frozen_config
        self.operational = operational
        self.project_store = project_store
        self.operator_boundary = operator_boundary
        self.credential_state_root = Path(credential_state_root).expanduser().resolve()
        self.keyring = keyring
        self.environ = environ
        self.clock_fn = clock_fn
        self.pre_post_hook = pre_post_hook
        self._credential_resolver = credential_resolver
        self.dispatched_http_calls = 0
        self.last_transport_diagnostics: Optional[Dict[str, Any]] = None

    def _resolve_credential(self, profile: Mapping[str, Any]) -> tuple:
        if self._credential_resolver is not None:
            return self._credential_resolver(profile)
        return resolve_profile_credential(profile, state_root=self.credential_state_root, keyring=self.keyring,
                                          environ=self.environ)

    def invoke(
        self,
        *,
        role: str,
        model: RoleModelConfig,
        turn_type: str,
        task_id: Optional[str],
        attempt_index: int,
        prompt_payload: Dict[str, Any],
        on_text_delta: Optional[Callable[[str], None]] = None,
        cancel_event: Optional[threading.Event] = None,
        register_cancel_hook: Optional[Callable[[Callable[[], None]], None]] = None,
        authorize_dispatch: Optional[Callable[[], None]] = None,
    ) -> WorkflowTransportResponse:
        self.last_transport_diagnostics = None
        profile = self.operational.profile_for_binding(model.provider_binding)
        label = str((profile or {}).get("label") or "the provider")
        secret: Dict[str, Optional[str]] = {"key": None}

        def diag(**kw: Any) -> Dict[str, Any]:
            kw.setdefault("model_id", model.model_id)
            kw.setdefault("endpoint", model.endpoint)
            kw.setdefault("validation_request_attempted", False)
            return build_transport_diagnostics(api_key=secret["key"], **kw)

        def cancelled_before(reason_msg: str) -> WorkflowTransportResponse:
            d = diag(error_category="CANCELLED_BY_OWNER", failure_origin="owner_cancelled", summary=reason_msg)
            d.update(cancelled_by_owner=True, cancelled_before_dispatch=True, upstream_close_attempted=False,
                     upstream_confirmed_terminated=False)
            self.last_transport_diagnostics = d
            return WorkflowTransportResponse(
                model_id=model.model_id, attempt_id=f"cancelled_pre_{uuid.uuid4().hex[:8]}", http_status=None,
                completed=False, response_text="", response_origin="LIVE_MODEL_GENERATED",
                source_reference=f"provider_cancelled_before_dispatch:{model.model_id}", error_message=reason_msg,
                provider_request_id=None, is_live_paid_call=False, catalog_available=True, endpoint_supported=True,
                standard_tariff_verified=True, reserved_micro_usd=0, actual_billed_micro_usd=0,
                external_outcome_already_recorded=True, transport_diagnostics=d)

        def refuse(msg: str, *, category: str = ERROR_CATEGORY_LOCAL_AUTH, origin: str = "local_authorization",
                   unsettled: Optional[List[str]] = None) -> None:
            d = diag(error_category=category, failure_origin=origin, summary=msg)
            self.last_transport_diagnostics = d
            if unsettled:
                raise LiabilityBlockedTransportError(unsettled, task_id=task_id or "", transport_diagnostics=d)
            raise ProviderTransportError(msg, transport_diagnostics=d)

        if cancel_event is not None and cancel_event.is_set():
            return cancelled_before("Generation stopped by owner before the request was sent (nothing was sent).")
        if profile is None or profile["adapter"] == "floodgate":
            refuse(f"PROVIDER_BINDING_UNKNOWN: no configured provider matches the route of {model.model_id!r} "
                   f"({model.provider_binding or 'original FloodGate route'}). Nothing was sent.", origin="local_application",
                   category=ERROR_CATEGORY_LOCAL_APP)
        assert profile is not None
        try:
            adapter = adapter_for(profile["adapter"])
        except AdapterRefused as exc:
            refuse(str(exc), category=ERROR_CATEGORY_LOCAL_APP, origin="local_application")

        own_mid = str(prompt_payload.get("owner_message_id") or "").strip() if turn_type == "conversation" else ""
        asst_mid = str(prompt_payload.get("assistant_message_id") or "").strip() if turn_type == "conversation" else ""
        conversation_key = ":".join(m for m in (own_mid, asst_mid) if m) or None

        def require_settled(blocking: List[str]) -> None:
            if blocking:
                refuse("No request was sent: the cost of an earlier request is not known yet "
                       f"({', '.join(blocking)}). Check it and settle it first.", origin="unresolved_paid_liability",
                       unsettled=blocking)

        require_settled(self.project_store.list_blocking_liabilities(self.project_id, conversation_key=conversation_key))

        active_hold = self.project_store.get_active_global_rejection_hold(self.project_id)
        allow_hold_clarif = (turn_type == "conversation" and role in ("luna", "sol")
                             and bool(prompt_payload.get("hold_clarification_mode")) and active_hold is not None
                             and str(prompt_payload.get("hold_id") or "") == str(active_hold.get("hold_id") or ""))
        allow_hold_replan = (turn_type == "replan_after_global_rejection" and role == "sol" and active_hold is not None
                             and str(prompt_payload.get("hold_id") or "") == str(active_hold.get("hold_id") or ""))
        allow_during_hold = allow_hold_clarif or allow_hold_replan
        if active_hold is not None and not allow_during_hold:
            refuse(f"GLOBAL_HUMAN_REJECTION_HOLD_ACTIVE: nothing sent (hold={active_hold['hold_id']}).")
        proj = self.project_store.get_project(self.project_id)
        if proj is None:
            refuse(f"Project {self.project_id!r} not initialized.", origin="local_application")
        assert proj is not None
        if proj.get("operator_run_state") in ("PAUSED", "STOPPED") and not (turn_type == "conversation" or allow_hold_replan):
            refuse(f"OPERATOR_RUN_STATE_{proj['operator_run_state']}: nothing sent.")

        grant_cat = "conversation" if turn_type == "conversation" else "workflow"

        def verified_grant() -> Dict[str, Any]:
            cur_proj = self.project_store.get_project(self.project_id) or {}
            cur_grant = self.project_store.get_active_live_project_authorization(self.project_id, grant_category=grant_cat)
            try:
                verify_live_authorization_for_dispatch(
                    grant=cur_grant, boundary=self.operator_boundary, frozen_config=self.frozen_config,
                    project_id=self.project_id, workspace_dir=self.workspace_dir, action=turn_type, role=role,
                    model_id=model.model_id, endpoint=model.endpoint,
                    current_plan_revision=int(cur_proj.get("plan_revision") or 0),
                    current_plan_hash=str(cur_proj.get("plan_hash") or ""), worst_case_micro_usd=0,
                    current_effective_liability_micro_usd=self.project_store.get_effective_liability_micro_usd(self.project_id),
                    project_cumulative_dispatches=self.project_store.get_project_cumulative_dispatches(self.project_id),
                    now_epoch=float(self.clock_fn()),
                )
            except LiveAuthorizationError as exc:
                refuse(str(exc))
            assert cur_grant is not None
            return cur_grant

        grant = verified_grant()

        key, cred_status = self._resolve_credential(profile)
        if key:
            secret["key"] = key
        elif cred_status == "endpoint_changed":
            refuse(f"KEY_NOT_CONFIRMED_FOR_ADDRESS: the address of {label} changed after its key was saved. Save the key "
                   "again for the new address. Nothing was sent.", category=ERROR_CATEGORY_CREDENTIALS,
                   origin="credential_endpoint_changed")
        elif cred_status == "keyring_unavailable":
            refuse(f"KEYRING_UNAVAILABLE: the system keyring is locked or unavailable, so the key for {label} could not "
                   "be read. Unlock it and try again. Nothing was sent.", category=ERROR_CATEGORY_CREDENTIALS,
                   origin="keyring_unavailable")
        elif cred_status != "not_required" and profile["credential"]["required"]:
            refuse(f"PROVIDER_KEY_NOT_CONFIGURED: {label} needs a key and none is saved. Add it in Settings → Providers. "
                   "Nothing was sent.", category=ERROR_CATEGORY_CREDENTIALS, origin="missing_credentials")

        task_row = self.project_store.get_task(self.project_id, task_id) if task_id else None
        task_revision = int(task_row["task_revision"]) if task_row else 0
        sys_prompt, user_prompt = build_workflow_prompts(role=role, turn_type=turn_type, task_id=task_id,
                                                         prompt_payload=prompt_payload)
        max_tokens = max_tokens_for_turn(model, turn_type)
        extras = self.operational.model_extras(role, model.model_id)
        scen = scenario_key(project_id=self.project_id, task_id=task_id, task_revision=task_revision,
                            turn_type=turn_type, role=role, conversation_key=conversation_key,
                            prompt_payload=prompt_payload)
        dispatch_key = f"{model.provider_binding}|{model.model_id}|{scen}|a{int(attempt_index)}"
        attempt_id = (f"live_{role}_{model.model_id}_{task_id or 'proj'}_r{task_revision}_{turn_type}_a{attempt_index}_"
                      f"{uuid.uuid4().hex[:6]}")
        try:
            outcome_id = self.project_store.record_provider_dispatch_pending(
                project_id=self.project_id, dispatch_key=dispatch_key, task_id=task_id, role=role,
                model_id=model.model_id, attempt_id=attempt_id,
                details={"grant_id": grant["grant_id"], "task_revision": task_revision, "turn_type": turn_type,
                         "attempt_index": attempt_index, "provider": profile["id"], "provider_binding": model.provider_binding,
                         "adapter": profile["adapter"],
                         **({"conversation_key": conversation_key} if conversation_key else {})},
            )
        except DuplicateProviderDispatch as exc:
            refuse(f"DUPLICATE_PAID_DISPATCH_BLOCKED: {exc}", category=ERROR_CATEGORY_LOCAL_APP,
                   origin="local_duplicate_guard")

        def abort_before_post(reason: str) -> None:
            self.project_store.update_external_outcome(outcome_id=outcome_id, outcome_status="RECONCILED_ZERO_COST",
                                                       actual_billed_micro_usd=0,
                                                       details_update={"aborted_before_post_reason": reason})

        if self.pre_post_hook is not None:
            self.pre_post_hook({"stage": "PRE_POST", "project_id": self.project_id, "task_id": task_id,
                                "external_outcome_id": outcome_id, "attempt_id": attempt_id})
        if cancel_event is not None and cancel_event.is_set():
            abort_before_post("OWNER_CANCELLED_BEFORE_POST")
            return cancelled_before("Generation stopped by owner immediately before the request was sent.")
        if self.project_store.get_active_global_rejection_hold(self.project_id) is not None and not allow_during_hold:
            abort_before_post("GLOBAL_HUMAN_REJECTION_HOLD")
            refuse("GLOBAL_HUMAN_REJECTION_HOLD_ACTIVE: stopped immediately before sending.")

        try:
            if authorize_dispatch is not None:
                authorize_dispatch()
            run_state = (self.project_store.get_project(self.project_id) or {}).get("operator_run_state")
            if run_state in ("PAUSED", "STOPPED") and not (turn_type == "conversation" or allow_hold_replan):
                refuse(f"OPERATOR_RUN_STATE_{run_state}: stopped immediately before sending.")
            if verified_grant()["grant_id"] != grant["grant_id"]:
                refuse("LIVE_GRANT_CHANGED: stopped immediately before sending.")
            try:
                self.project_store.consume_live_grant_dispatch_slot(grant["grant_id"])
                blocking = self.project_store.claim_network_dispatch(project_id=self.project_id, outcome_id=outcome_id,
                                                                     grant_id=grant["grant_id"],
                                                                     conversation_key=conversation_key)
            except (KeyError, PermissionError) as exc:
                refuse(f"LIVE_GRANT_REVOKED: stopped immediately before sending ({exc}).")
            require_settled(blocking)
        except Exception as exc:
            abort_before_post(type(exc).__name__)
            raise

        self.dispatched_http_calls += 1
        try:
            result = adapter.call(
                base_url=profile["base_url"], api_key=secret["key"],
                bound_origin=profile["credential"].get("bound_origin") if secret["key"] else None,
                model_id=model.model_id, system_prompt=sys_prompt, user_prompt=user_prompt, max_tokens=max_tokens,
                temperature=extras.get("temperature"), streaming=bool(model.streaming),
                options=dict(profile.get("options") or {}), timeouts=dict(model.timeouts_seconds or {}),
                on_text_delta=on_text_delta, cancel_event=cancel_event, register_cancel_hook=register_cancel_hook,
            )
        except AdapterRefused as exc:
            abort_before_post("ADAPTER_REFUSED")
            refuse(str(exc), category=ERROR_CATEGORY_LOCAL_APP, origin="local_application")
        except Exception as exc:
            self.project_store.update_external_outcome(outcome_id=outcome_id, outcome_status="UNRESOLVED_LIABILITY",
                                                       details_update={"dispatch_exception": type(exc).__name__})
            raise

        cost = cost_record(profile=profile, extras=extras, result=result)
        status, billed, basis = self._settle(profile, result, cost)
        provider_req_id = redact(result.request_id, secret["key"]) if result.request_id else None
        err_msg = redact_incident_text(redact(result.error, secret["key"])) if result.error else None
        completed_ok = result.outcome == "completed" and bool((result.text or "").strip())
        if result.outcome == "completed" and not completed_ok:
            err_msg = "EMPTY_MODEL_OUTPUT: the provider finished without any text."
        if completed_ok:
            ok, why = validate_live_model_output(role=role, turn_type=turn_type, response_text=result.text,
                                                 review_mode=bool(prompt_payload.get("review_mode")))
            if not ok:
                completed_ok, err_msg = False, f"LIVE_OUTPUT_VALIDATION_REJECTED:{why}"
        result_info = result.to_dict()
        result_info["error"] = err_msg
        result_info["request_id"] = provider_req_id
        self.project_store.update_external_outcome(
            outcome_id=outcome_id, outcome_status=status, provider_request_id=provider_req_id,
            actual_billed_micro_usd=billed,
            details_update={"settlement_basis": basis, "provider_result": result_info, "cost": cost},
        )
        tdiag = self._classify(result, completed_ok, err_msg, label, model, secret["key"])
        tdiag["cost"] = cost
        self.last_transport_diagnostics = tdiag
        self.project_store.record_dispatch_telemetry(
            project_id=self.project_id, task_id=task_id, task_revision=task_revision, role=role, model_id=model.model_id,
            endpoint=model.endpoint, turn_type=turn_type, attempt_index=attempt_index, grant_id=grant["grant_id"],
            reservation_id=None, external_outcome_id=outcome_id, http_status=result.http_status, completed=completed_ok,
            provider_request_id=provider_req_id, settlement_status=status, reserved_micro_usd=0,
            actual_billed_micro_usd=billed,
            redacted_diagnostics={"provider": profile["id"], "adapter": profile["adapter"], "origin": profile["origin"],
                                  "provider_result": result_info, "transport_diagnostics": tdiag, "cost": cost,
                                  "error_message": err_msg},
        )
        return WorkflowTransportResponse(
            model_id=model.model_id, attempt_id=attempt_id, http_status=result.http_status, completed=completed_ok,
            response_text=result.text if completed_ok else "", response_origin="LIVE_MODEL_GENERATED",
            source_reference=f"provider_live:{profile['id']}:{profile['origin']}{model.endpoint}:out={outcome_id}",
            error_message=err_msg, provider_request_id=provider_req_id,
            # "live call that needed the owner's authorization": the engine requires a grant id for it. It says
            # nothing about price; the cost record above does.
            is_live_paid_call=True, catalog_available=True, endpoint_supported=True,
            standard_tariff_verified=True,  # no tariff check exists for these providers; see transport diagnostics
            reserved_micro_usd=0, actual_billed_micro_usd=billed, live_grant_id=grant["grant_id"],
            external_outcome_already_recorded=True, external_outcome_id=outcome_id, transport_diagnostics=tdiag,
        )

    @staticmethod
    def _settle(profile: Mapping[str, Any], result: ProviderCallResult, cost: Mapping[str, Any]) -> tuple:
        """(outcome status, billed micro-USD or None, basis). Mirrors the FloodGate client's billing classification."""
        declared_free = profile.get("billing") == "none"
        usage = result.usage or {}
        zero_usage = bool(usage) and usage.get("input_tokens", 0) == 0 and usage.get("output_tokens", 0) == 0
        reported_micro = None
        if cost.get("status") == "reported" and cost.get("currency") == "USD" and cost.get("amount") is not None:
            reported_micro = _usd_to_micro(str(cost["amount"]))
        if result.outcome == "completed":
            if declared_free:
                return "COMMITTED", 0, "completed; provider declared free by the user"
            return "COMMITTED", reported_micro, ("completed; cost reported by the provider" if reported_micro is not None
                                                 else f"completed; cost {cost.get('status')}")
        if not result.connection_established:
            return "RECONCILED_ZERO_COST", 0, "the connection was never opened, so nothing reached the provider"
        if result.outcome == "redirect_refused":
            return "RECONCILED_ZERO_COST", 0, "the provider answered with a redirect, which was not followed"
        if result.outcome == "http_error" and result.http_status in ZERO_COST_HTTP_STATUSES and not (
                usage.get("output_tokens") or 0):
            return "RECONCILED_ZERO_COST", 0, f"the provider refused the request (HTTP {result.http_status})"
        if reported_micro is not None:
            return "COMMITTED", reported_micro, "interrupted; the provider reported the cost"
        if zero_usage:
            return "RECONCILED_ZERO_COST", 0, "the provider reported zero tokens"
        if declared_free:
            return "RECONCILED_ZERO_COST", 0, "interrupted; provider declared free by the user"
        return "UNRESOLVED_LIABILITY", None, f"{result.outcome}; whether the provider charged is not known"

    @staticmethod
    def _classify(result: ProviderCallResult, completed_ok: bool, err_msg: Optional[str], label: str,
                  model: RoleModelConfig, key: Optional[str]) -> Dict[str, Any]:
        common = dict(model_id=model.model_id, endpoint=model.endpoint, validation_request_attempted=False,
                      http_status=result.http_status, provider_request_id=result.request_id, api_key=key)
        sent = result.connection_established
        if completed_ok:
            return build_transport_diagnostics(error_category=None, failure_origin=None,
                                               summary=f"{label} reply received and checked.", http_request_attempted=True,
                                               inference_request_dispatched=True, provider_response_received=True, **common)
        if result.outcome == "cancelled":
            d = build_transport_diagnostics(
                error_category="CANCELLED_BY_OWNER", failure_origin="owner_cancelled",
                summary=("Generation stopped by owner. The connection was closed; whether the provider stopped "
                         "computing is not confirmed." if sent else "Generation stopped by owner before sending."),
                http_request_attempted=sent, inference_request_dispatched=sent,
                provider_response_received=result.http_status is not None, provider_reason=err_msg, **common)
            d.update(cancelled_by_owner=True, cancelled_before_dispatch=not sent,
                     upstream_close_attempted=result.upstream_close_attempted, upstream_confirmed_terminated=False)
            return d
        if result.outcome == "http_error" and result.http_status is not None:
            return classify_http_status_failure(int(result.http_status), result.error or "", stage="provider_inference",
                                                model_id=model.model_id, endpoint=model.endpoint,
                                                provider_request_id=result.request_id, validation_request_attempted=False,
                                                api_key=key, provider_label=label)
        if result.outcome == "timeout":
            return build_transport_diagnostics(error_category=ERROR_CATEGORY_TIMEOUT, failure_origin="connection_timeout",
                                               summary=f"Time-out while waiting for {label}: {err_msg}",
                                               http_request_attempted=True, inference_request_dispatched=sent,
                                               provider_response_received=result.http_status is not None,
                                               provider_reason=err_msg, **common)
        if result.outcome == "network_error":
            return build_transport_diagnostics(error_category=ERROR_CATEGORY_DNS_NETWORK, failure_origin="network_dns",
                                               summary=f"Could not reach {label} or the connection broke: {err_msg}",
                                               http_request_attempted=True, inference_request_dispatched=sent,
                                               provider_response_received=result.http_status is not None,
                                               provider_reason=err_msg, **common)
        if err_msg and err_msg.startswith("LIVE_OUTPUT_VALIDATION_REJECTED:"):
            return build_transport_diagnostics(error_category=ERROR_CATEGORY_LOCAL_APP,
                                               failure_origin="local_output_validation",
                                               summary=f"{label} replied, but the reply failed Deciplain's checks ({err_msg}).",
                                               http_request_attempted=True, inference_request_dispatched=True,
                                               provider_response_received=True, provider_reason=err_msg, **common)
        return build_transport_diagnostics(error_category=ERROR_CATEGORY_PROVIDER_HTTP, failure_origin="provider_inference",
                                           summary=f"{label}: {err_msg or result.outcome}", http_request_attempted=True,
                                           inference_request_dispatched=sent,
                                           provider_response_received=result.http_status is not None,
                                           provider_reason=err_msg, **common)


class RoleRoutedTransport:
    """Sends each request to the transport of the provider its route is bound to.

    Transports are created on first use, so a role whose provider is not reachable or has no key does not stop the
    other role. The original FloodGate route (binding None) uses `floodgate_factory`, which builds the unchanged
    FloodGate transport.
    """

    def __init__(self, *, operational: OperationalConfig, provider_factory: Callable[[Dict[str, Any]], Any],
                 floodgate_factory: Optional[Callable[[Dict[str, Any]], Any]] = None) -> None:
        self.operational = operational
        self._provider_factory = provider_factory
        self._floodgate_factory = floodgate_factory
        self._lock = threading.Lock()
        self._transports: Dict[str, Any] = {}
        self.last_transport_diagnostics: Optional[Dict[str, Any]] = None

    def transport_for(self, model: RoleModelConfig) -> Any:
        profile = self.operational.profile_for_binding(model.provider_binding)
        key = str(model.provider_binding)
        with self._lock:
            if key in self._transports:
                return self._transports[key]
            if profile is None:
                d = build_transport_diagnostics(
                    error_category=ERROR_CATEGORY_LOCAL_APP, failure_origin="local_application",
                    summary=f"No configured provider matches the route of {model.model_id!r}. Nothing was sent.",
                    model_id=model.model_id, endpoint=model.endpoint)
                raise ProviderTransportError(f"PROVIDER_BINDING_UNKNOWN: {model.provider_binding!r}",
                                             transport_diagnostics=d)
            if profile["adapter"] == "floodgate":
                if self._floodgate_factory is None:
                    d = build_transport_diagnostics(
                        error_category=ERROR_CATEGORY_LOCAL_APP, failure_origin="local_application",
                        summary="FloodGate routes are not available in this context.", model_id=model.model_id,
                        endpoint=model.endpoint)
                    raise ProviderTransportError("FLOODGATE_ROUTE_UNAVAILABLE", transport_diagnostics=d)
                t = self._floodgate_factory(profile)
            else:
                t = self._provider_factory(profile)
            self._transports[key] = t
            return t

    def invoke(
        self,
        *,
        role: str,
        model: RoleModelConfig,
        turn_type: str,
        task_id: Optional[str],
        attempt_index: int,
        prompt_payload: Dict[str, Any],
        on_text_delta: Optional[Callable[[str], None]] = None,
        cancel_event: Optional[threading.Event] = None,
        register_cancel_hook: Optional[Callable[[Callable[[], None]], None]] = None,
        authorize_dispatch: Optional[Callable[[], None]] = None,
    ) -> WorkflowTransportResponse:
        t = self.transport_for(model)
        try:
            return t.invoke(role=role, model=model, turn_type=turn_type, task_id=task_id, attempt_index=attempt_index,
                            prompt_payload=prompt_payload, on_text_delta=on_text_delta, cancel_event=cancel_event,
                            register_cancel_hook=register_cancel_hook, authorize_dispatch=authorize_dispatch)
        finally:
            self.last_transport_diagnostics = getattr(t, "last_transport_diagnostics", None)
