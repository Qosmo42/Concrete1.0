/**
 * TypeScript contract types derived strictly from implemented backend/orchestrator_api.py endpoints.
 * Do not add speculative fields or unsupported endpoints.
 */

export interface AuthSessionState {
  authenticated: boolean;
  session_id?: string;
  actor_id: string | null;
  csrf_token?: string;
  expires_at_epoch?: number;
  inactivity_expires_at_epoch?: number;
  absolute_expires_at_epoch?: number;
  auth_method?: 'manual_unlock' | 'trusted_device' | string;
  device_id?: string | null;
  device_label?: string | null;
  browser_key_id?: string | null;
  device_expires_at_epoch?: number | null;
  explicitly_locked?: boolean;
  can_auto_sign_operator_proof: boolean;
}

export interface TrustedDeviceSummary {
  device_id: string;
  device_label: string;
  owner_actor: string;
  linux_uid: number;
  browser_key_id: string | null;
  expected_origin: string | null;
  status: string;
  created_at_utc: string;
  activated_at_utc: string | null;
  last_used_at_utc: string | null;
  expires_at_utc: string;
  expires_at_epoch: number;
  revoked_at_utc: string | null;
  revoke_reason: string | null;
  key_material_stored: string;
}

export interface TrustedDevicesListResponse {
  state_root: string;
  devices: TrustedDeviceSummary[];
  revocation_cli_only: boolean;
  can_auto_sign_operator_proof: boolean;
}

export interface DeviceEnrollChallengeResponse {
  challenge_id: string;
  device_id: string;
  device_label: string;
  origin: string;
  enroll_nonce_b64: string;
  expires_at_epoch: number;
}

export interface DeviceEnrollCompleteResponse {
  enrolled: boolean;
  device: TrustedDeviceSummary;
  can_auto_sign_operator_proof: boolean;
}

export interface DeviceEnrollStatusResponse {
  found: boolean;
  device_id?: string;
  status: string;
  committed_for_browser_key: boolean;
  device?: TrustedDeviceSummary;
}

export interface DeviceHandoffChallengeResponse {
  handoff_id: string;
  device_id: string;
  browser_key_id: string;
  browser_nonce_b64: string;
  expires_in_seconds: number;
}

export interface OperatorProofPayload {
  actor_id: string;
  action: string;
  target_id: string;
  nonce: string;
  issued_at_epoch: number;
  hmac_sha256: string;
}

export interface StepUpChallengeResponse {
  challenge_id: string;
  action: string;
  target_id: string;
  origin: string;
  nonce_b64: string;
  requires_webcrypto_signature: boolean;
  confirmation_token: string | null;
  expires_at_epoch: number;
}

export interface StepUpAssertionPayload {
  challenge_id: string;
  browser_key_id?: string | null;
  signature_b64?: string | null;
  confirmation_token?: string | null;
}

export interface CredentialsStatusResponse {
  floodgate_configured: boolean;
  source: 'kde_wallet' | 'environment' | 'not_configured' | 'keyring_unavailable' | string;
  keyring_available: boolean;
  /** Name of the credential store in use: "KDE Wallet", "Windows Credential Manager", "macOS Keychain", … (older backends omit it). */
  keyring_name?: string;
  /** Whether every role's provider has the key it needs (older backends omit these three). */
  provider_ready?: boolean;
  /** 'ok', 'NO_MODEL_CONFIGURED', 'FLOODGATE_KEY_NOT_CONFIGURED', 'PROVIDER_KEY_NOT_CONFIGURED', 'KEYRING_UNAVAILABLE', … */
  provider_reason?: string;
  /** True when any role routes to FloodGate, so FloodGate's key dialog and wording apply. */
  uses_floodgate?: boolean;
  live_availability: LiveAvailabilityHonesty;
}

export interface ProjectExecutionPolicyRecord {
  policy_id: string;
  project_id: string;
  workspace_path: string;
  verification_contract_sha256: string;
  status: 'ACTIVE' | 'PAUSED' | 'REVOKED' | 'EXPIRED' | string;
  approved_actions: string[];
  approved_external_agents: string[];
  max_total_spend_micro_usd: number;
  max_request_micro_usd: number;
  max_total_dispatches: number;
  max_external_agent_runs: number;
  external_agent_wall_time_seconds: number;
  read_only_workspace: boolean;
  issued_at_epoch: number;
  expires_at_epoch: number;
  issued_by: string;
  approval_note: string;
  created_at_utc?: string;
  updated_at_utc?: string;
}

export interface TransportDiagnostics {
  timestamp_utc: string;
  model_id: string | null;
  endpoint: string | null;
  failure_origin: string | null;
  error_category: string | null;
  http_request_attempted: boolean;
  validation_request_attempted: boolean;
  inference_request_dispatched: boolean;
  provider_response_received: boolean;
  http_status: number | null;
  provider_request_id: string | null;
  validation_url: string | null;
  provider_reason: string | null;
  summary: string;
}

export interface ProjectPolicyResponse {
  project_id: string;
  read_only_workspace: boolean;
  is_canonical_system_repo?: boolean;
  has_verification_contract?: boolean;
  budget_enforcement_enabled?: boolean;
  standing_authorization_ready?: boolean;
  active_policy: ProjectExecutionPolicyRecord | null;
  latest_policy: ProjectExecutionPolicyRecord | null;
  role_action_scopes?: {
    sol: string[];
    luna: string[];
  };
  policies: ProjectExecutionPolicyRecord[];
  usage: {
    effective_liability_micro_usd: number;
    cumulative_dispatches: number;
    cumulative_external_runs: number;
    informational_only?: boolean;
    remaining_spend_micro_usd: number | null;
    remaining_dispatches: number | null;
    remaining_external_runs: number | null;
    expires_in_seconds: number | null;
  };
  contract_sha256: string;
  contract_drifted: boolean;
}

export interface CreateProjectPolicyPayload {
  approved_actions: string[];
  approved_external_agents: string[];
  max_total_spend_micro_usd?: number;
  max_request_micro_usd?: number;
  max_total_dispatches?: number;
  max_external_agent_runs?: number;
  external_agent_wall_time_seconds?: number;
  ttl_seconds?: number;
  approval_note?: string;
  step_up?: StepUpAssertionPayload | null;
  operator_proof?: OperatorProofPayload | null;
}

export interface WorkspaceAccessPayload {
  read_only_workspace: boolean;
  create_default_contract?: boolean;
  allowed_write_paths?: string[];
  test_command?: string[];
  step_up?: StepUpAssertionPayload | null;
  operator_proof?: OperatorProofPayload | null;
}

export interface WorkspaceAccessResponse {
  project_id: string;
  read_only_workspace: boolean;
  is_canonical_system_repo: boolean;
  has_verification_contract: boolean;
  contract_sha256: string;
  contract_created: boolean;
  contract_already_existed: boolean;
  revoked_policy_id: string | null;
  registry_entry: RegisteredProjectItem;
}

export interface ProjectSummaryState {
  status: string;
  plan_revision: number;
  plan_hash: string;
  active_luna_model: string;
  active_sol_model: string;
}

export interface RegisteredProjectItem {
  project_id: string;
  db_path: string;
  workspace_path: string;
  state_dir: string;
  label: string;
  read_only_workspace: boolean;
  registered_at_utc: string;
  project_state: ProjectSummaryState | null;
  live_conversation_enabled: boolean;
  standing_authorization_ready?: boolean;
  budget_enforcement_enabled?: boolean;
  has_verification_contract?: boolean;
  pending_decisions_count?: number;
  pending_clarifications_count?: number;
  pending_approvals_count?: number;
  active_hold_id?: string | null;
  worker_running?: boolean;
  worker_status?: string | null;
  tasks_total?: number;
  tasks_completed?: number;
}

export interface CrossProjectPendingDecisionItem {
  item_id: string;
  project_id: string;
  project_label: string;
  item_kind: 'CLARIFICATION' | 'PRIVILEGED_APPROVAL' | 'GLOBAL_HOLD' | string;
  hold_id: string | null;
  decision_id: string | null;
  task_id: string | null;
  task_title?: string | null;
  gate_type: string | null;
  status: string;
  title: string;
  summary: string;
  parked_over_5m: boolean;
  created_at_utc: string | null;
}

export interface CrossProjectPendingDecisionsResponse {
  total_attention_count: number;
  total_pending_clarifications: number;
  total_pending_approvals: number;
  total_active_holds: number;
  per_project_budgets_isolated: boolean;
  items: CrossProjectPendingDecisionItem[];
}

export interface ProjectsListResponse {
  state_root: string;
  operator_key_path?: string | null;
  owner_actor?: string | null;
  live_conversation_enabled?: boolean;
  canonical_system_repo_readonly?: boolean;
  projects: RegisteredProjectItem[];
}

export interface CreateIsolatedWorkspacePayload {
  label: string;
  project_id?: string | null;
  objective?: string;
  constraints?: string[];
}

export interface CreateIsolatedWorkspaceResponse {
  state_root: string;
  project: RegisteredProjectItem;
}

export interface NativeFolderPickResponse {
  cancelled: boolean;
  folder_pick_id?: string;
  display_name?: string;
  suggested_project_id?: string;
  path_preview?: string;
  read_only_enforced?: boolean;
  is_canonical_system_repo?: boolean;
  expires_in_seconds?: number;
}

export interface RegisterPickedFolderPayload {
  folder_pick_id: string;
  label?: string;
  project_id?: string | null;
  objective?: string;
  constraints?: string[];
}

export interface ProjectRecord {
  project_id: string;
  objective: string;
  constraints: string[];
  workspace_path: string;
  status: string;
  active_luna_model: string;
  active_sol_model: string;
  plan_revision: number;
  plan_hash: string;
  operator_run_state?: string;
  created_at_utc: string;
  updated_at_utc: string;
}

export interface RoleModelSlot {
  model_id: string;
  endpoint: string;
  role_slot: 'PRIMARY' | 'FALLBACK';
  provisional: boolean;
  provisional_status: string | null;
  enabled: boolean;
}

export interface ConditionalFallbackSlot {
  model_id: string;
  display_name: string;
  provider: string;
  enabled: boolean;
  status: string;
  enablement_prerequisites: string[];
}

export interface RoleRoutingEntry {
  role: string;
  primary: RoleModelSlot;
  fallback: RoleModelSlot | null;
  conditional_fallback: ConditionalFallbackSlot | null;
  enabled_route_chain: string[];
}

export interface LiveAvailabilityHonesty {
  live_availability_status:
    | 'UNKNOWN'
    | 'STALE'
    | 'CACHED_NEGATIVE_REQUIRES_REFRESH'
    | 'VERIFIED_LOCAL_PREFLIGHT_FRESH'
    | string;
  preflight_fresh: boolean;
  evidence_status: string;
  evidence_age_seconds: number | null;
  unavailable_models?: string[];
  note: string;
  /** Read-only FloodGate account balance snapshot from cached local preflight evidence (display only). */
  provider_balance?: ProviderBalanceSnapshot | null;
}

export interface ProviderBalanceSnapshot {
  status: 'AVAILABLE' | 'UNAVAILABLE' | string;
  available_micro_usd: number | null;
  observed_at_utc: string | null;
  age_seconds: number | null;
  source: string;
}

export interface ModelRouteStateRecord {
  project_id: string;
  role: string;
  model_id: string;
  availability_status: string;
  consecutive_recoverable_failures: number;
  active_incident_id: string | null;
  recovery_status: string;
  pending_primary_restore: boolean;
  attempt_history?: Array<Record<string, unknown>>;
  updated_at_utc?: string;
}

export interface RoutingResponse {
  project_id: string;
  frozen_routing: {
    luna: RoleRoutingEntry;
    sol: RoleRoutingEntry;
  };
  persisted_route_states: ModelRouteStateRecord[];
  live_availability: LiveAvailabilityHonesty;
  live_conversation_enabled: boolean;
  paid_benchmark_dispatch_allowed: boolean;
  paid_benchmark_dispatch_policy_note: string;
}

export interface StreamCheckpointRecord {
  stream_id: string;
  conversation_id: string;
  message_id: string;
  project_id: string;
  external_outcome_id: string | null;
  provider_request_id: string | null;
  model_id: string | null;
  status: 'ACTIVE' | 'COMPLETED' | 'INTERRUPTED' | 'ABORTED_UI_DETACHED' | 'FAILED' | string;
  last_event_seq: number;
  accumulated_text: string;
  accumulated_bytes: number;
  ui_stop_requested: boolean;
  upstream_confirmed_terminated: boolean;
  error_summary: string | null;
  created_at_utc: string;
  updated_at_utc: string;
}

export interface ClarificationTurnRecord {
  turn_index: number;
  role: 'owner' | 'luna' | 'system' | string;
  actor: string;
  text: string;
  verified_observations: string[];
  owner_preferences: string[];
  new_constraints: string[];
  unresolved_assumptions: string[];
  created_at_utc: string;
}

export interface GlobalHoldRecord {
  hold_id: string;
  project_id: string;
  status: 'HOLD_REQUESTED' | 'HOLD_ACTIVE' | 'CLARIFICATION_RECORDED' | 'UPDATED_PLAN_PROPOSED' | 'AUTHORIZED_TO_RESUME' | string;
  trigger_statement: string;
  triggered_by: string;
  triggered_at_epoch?: number;
  clarification_question: string;
  owner_clarification?: string | null;
  changed_requirements: string[];
  clarification_turns: ClarificationTurnRecord[];
  quiesced_in_flight_tasks: string[];
  preserved_external_outcomes: string[];
  affected_tasks: string[];
  affected_artifacts: string[];
  affected_approvals: string[];
  updated_understanding?: Record<string, unknown> | null;
  updated_plan?: Array<Record<string, unknown>> | null;
  base_plan_revision?: number | null;
  proposed_plan_hash?: string | null;
  five_minute_timeout_releases_hold?: boolean;
  resume_authorized_by?: string | null;
  resume_authorized_at_utc?: string | null;
  resume_note?: string | null;
  created_at_utc: string;
  updated_at_utc: string;
}

export interface RecentActivityItem {
  id: string;
  kind: 'plan' | 'external_agent' | 'verification' | 'correction' | 'task_state' | 'global_hold' | string;
  actor: string;
  task_id?: string | null;
  status: 'info' | 'active' | 'success' | 'warning' | 'danger' | string;
  title: string;
  detail: string;
  timestamp_utc: string | null;
}

export interface ProjectContinuityOverview {
  objective: string;
  constraints: string[];
  plan_revision: number;
  completed_tasks: Array<{
    task_id: string;
    title: string;
    assigned_role: string;
    updated_at_utc?: string | null;
  }>;
  approved_decisions: Array<{
    decision_id: string;
    task_id: string;
    decision_kind: string;
    summary: string;
    decision_note: string;
    resolved_at_utc?: string | null;
  }>;
  unresolved_questions: Array<{
    decision_id: string;
    task_id: string;
    decision_kind: string;
    summary: string;
    parked_over_5m: boolean;
  }>;
  conversations_count: number;
}

export interface ProjectOverviewResponse {
  registry_entry: RegisteredProjectItem;
  project: ProjectRecord;
  task_counts: {
    total: number;
    completed: number;
    pending: number;
    in_progress: number;
    blocked: number;
  };
  pending_human_decisions_count: number;
  active_global_hold: GlobalHoldRecord | null;
  active_policy?: ProjectExecutionPolicyRecord | null;
  latest_policy_status?: string | null;
  policy_allows_background_execution?: boolean;
  budget_enforcement_enabled?: boolean;
  standing_authorization_ready?: boolean;
  conversations_count: number;
  tracked_streams: StreamCheckpointRecord[];
  financial_summary: {
    effective_liability_micro_usd: number;
    unresolved_liability_count: number;
    project_cumulative_dispatches: number;
    project_cumulative_external_runs: number;
  };
  routing: RoutingResponse;
  worker: {
    service_running: boolean;
    latest_worker: Record<string, unknown> | null;
    operator_run_state: string | null;
  };
  live_conversation_enabled: boolean;
  is_canonical_system_repo?: boolean;
  has_verification_contract?: boolean;
  browser_grant_issuance_supported: boolean;
  continuity?: ProjectContinuityOverview;
  recent_activity?: RecentActivityItem[];
}

export interface ConversationRecord {
  conversation_id: string;
  project_id: string;
  title: string;
  /** Display-only title derived server-side (stored title is never rewritten). */
  display_title?: string;
  display_title_source?: 'explicit' | 'owner' | 'assistant' | 'fallback' | string;
  status: 'ACTIVE' | 'ARCHIVED' | 'HOLD_CLARIFICATION' | string;
  active_hold_id: string | null;
  created_at_utc: string;
  updated_at_utc: string;
}

export interface ConversationsListResponse {
  project_id: string;
  conversations: ConversationRecord[];
  live_conversation_enabled: boolean;
}

export interface ConversationMessageRecord {
  message_id: string;
  conversation_id: string;
  project_id: string;
  seq: number;
  sender_role: 'owner' | 'luna' | 'sol' | 'external_agent' | 'system' | string;
  sender_actor: string;
  model_id: string | null;
  turn_type: string | null;
  response_origin: string | null;
  status: 'STREAMING' | 'COMPLETED' | 'INTERRUPTED_PARTIAL' | 'FAILED' | 'CANCELLED_UI_ONLY' | string;
  content_text: string;
  metadata: Record<string, unknown>;
  linked_task_id: string | null;
  linked_decision_id: string | null;
  linked_hold_id: string | null;
  linked_artifact_id: string | null;
  external_outcome_id: string | null;
  created_at_utc: string;
  updated_at_utc: string;
}

export interface ConversationTaskLinkRecord {
  conversation_id: string;
  project_id: string;
  task_id: string;
  message_id: string | null;
  link_reason: string;
  created_at_utc: string;
}

export interface ConversationMessagesResponse {
  project_id: string;
  conversation: ConversationRecord;
  messages: ConversationMessageRecord[];
  stream_checkpoints: StreamCheckpointRecord[];
  task_links: ConversationTaskLinkRecord[];
}

export interface PostMessageResponse {
  streaming_started?: boolean;
  generation_id?: string | null;
  stream_id?: string | null;
  owner_message: ConversationMessageRecord;
  reply_message: ConversationMessageRecord;
  stream_checkpoint: StreamCheckpointRecord | null;
  dispatched_to_model: boolean;
  reason: string;
  cancelled_by_owner?: boolean;
  cancelled_before_dispatch?: boolean;
  error?: string;
  transport_diagnostics?: TransportDiagnostics | null;
  error_category?: string | null;
  failure_origin?: string | null;
  http_request_attempted?: boolean;
  validation_request_attempted?: boolean;
  inference_request_dispatched?: boolean;
  provider_response_received?: boolean;
  reasoning_role?: string;
  reasoning_model_id?: string;
  bridge_role?: string;
  luna_bridge_paid_calls?: number;
  luna_substituted?: boolean;
  global_hold_activated?: boolean;
  hold?: GlobalHoldRecord | null;
  objective_recorded?: boolean;
  local_timing_ms?: Record<string, number> | null;
  worker_wakeup?: {
    woken: boolean;
    started?: boolean;
    already_running?: boolean;
    pid?: number;
    reason?: string;
  } | null;
}

export interface CancelGenerationResponse {
  acknowledged: boolean;
  project_id: string;
  conversation_id: string;
  stream_id: string | null;
  generation_id: string | null;
  cancelled_in_flight: boolean;
  already_stopped: boolean;
  upstream_close_attempted: boolean;
  upstream_confirmed_terminated: boolean;
  stream_checkpoint: StreamCheckpointRecord | null;
  ack_latency_ms: number;
}

export interface TaskRecord {
  task_id: string;
  project_id: string;
  title: string;
  description: string;
  assigned_role: string;
  recommended_execution_agent?: string | null;
  dependencies: string[];
  scope_paths: string[];
  prerequisites: string[];
  requires_human_approval: boolean;
  approval_gate_type: string | null;
  status: string;
  task_revision: number;
  scope_hash: string;
  execution_count: number;
  correction_count: number;
  scheduled_correction_count?: number;
  conversation_links?: ConversationTaskLinkRecord[];
  created_at_utc?: string;
  updated_at_utc?: string;
}

export interface TasksResponse {
  project_id: string;
  tasks: TaskRecord[];
}

export interface ArtifactSummaryRecord {
  artifact_id: string;
  task_id: string | null;
  role: string;
  model_id: string;
  turn_type: string;
  response_origin: string;
  source_reference: string | null;
  decision_summary: string;
  content_sha256: string;
  created_at_utc: string;
}

export interface ArtifactsResponse {
  project_id: string;
  artifacts: ArtifactSummaryRecord[];
}

export interface ArtifactDiffFile {
  relative_path: string;
  status: string;
  reason?: string;
  unified_diff: string;
}

export interface ArtifactDiffResponse {
  artifact_id: string;
  project_id: string;
  task_id: string | null;
  role: string;
  model_id: string;
  turn_type: string;
  response_origin: string;
  content_sha256: string;
  sha256_verified: boolean;
  read_only: boolean;
  extracted_file_count: number;
  file_diffs: ArtifactDiffFile[];
  payload_preview: string;
}

export interface VerificationRecord {
  verification_id: string;
  project_id: string;
  task_id: string;
  artifact_id: string;
  turn_index: number;
  passed: boolean;
  security_checks_passed: boolean;
  blockers: string[];
  details: Record<string, unknown>;
  created_at_utc: string;
}

export interface VerificationsResponse {
  project_id: string;
  verifications: VerificationRecord[];
  corrections: Array<Record<string, unknown>>;
}

export interface ReviewsResponse {
  project_id: string;
  sol_reviews: ArtifactSummaryRecord[];
  external_agent_runs: Array<Record<string, unknown>>;
  external_agent_handoffs: Array<Record<string, unknown>>;
  executor_routing_decisions?: Array<Record<string, unknown>>;
  work_item_prerequisites?: Record<string, string[]>;
}

export interface PromotionsResponse {
  project_id: string;
  promotion_journals: Array<Record<string, unknown>>;
  recovery_checkpoints: Array<Record<string, unknown>>;
}

export interface HumanDecisionRecord {
  decision_id: string;
  project_id: string;
  task_id: string;
  gate_type: string;
  decision_kind?: 'CLARIFICATION' | 'PRIVILEGED_APPROVAL' | string;
  requires_operator_proof?: boolean;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'STALE_REJECTED' | string;
  prompt_summary: string;
  consequences_text?: string;
  bound_task_revision: number;
  bound_scope_hash: string;
  bound_artifact_id: string | null;
  bound_artifact_sha256: string;
  timeout_alert_emitted: boolean;
  resolved_by: string | null;
  resolved_at_utc: string | null;
  decision_note: string | null;
  current_task_revision: number | null;
  current_scope_hash: string | null;
  binding_currently_valid: boolean;
  binding_status_detail: string;
  created_at_utc: string;
}

export interface DecisionsResponse {
  project_id: string;
  decisions: HumanDecisionRecord[];
}

export interface HoldsResponse {
  project_id: string;
  holds: GlobalHoldRecord[];
}

export interface IncidentsResponse {
  project_id: string;
  model_incidents: Array<Record<string, unknown>>;
  operator_alerts: Array<Record<string, unknown>>;
}

export interface WorkerStatusResponse {
  project_id: string;
  state_dir: string;
  service_running: boolean;
  lock: Record<string, unknown>;
  latest_worker: Record<string, unknown> | null;
  project_status: string | null;
  operator_run_state: string | null;
  active_global_hold: GlobalHoldRecord | null;
  pending_human_decisions: Array<Record<string, unknown>>;
  tasks_summary: Array<Record<string, unknown>>;
  authorization_summary: Record<string, unknown>;
  external_agent_availability: Array<Record<string, unknown>>;
  pending_handoffs: Array<Record<string, unknown>>;
  recent_service_events: Array<Record<string, unknown>>;
  has_verification_contract?: boolean;
}

export interface ExternalOutcomeRecord {
  outcome_id: string;
  project_id: string;
  task_id: string | null;
  role: string;
  model_id: string;
  attempt_id: string;
  outcome_status: string;
  provider_request_id: string | null;
  reserved_micro_usd: number;
  actual_billed_micro_usd: number | null;
  details: Record<string, unknown>;
  created_at_utc: string;
  updated_at_utc: string;
}

export interface LiabilitiesResponse {
  project_id: string;
  effective_liability_micro_usd: number;
  project_cumulative_dispatches: number;
  project_cumulative_external_runs: number;
  unresolved_liability_count: number;
  unresolved_liabilities: ExternalOutcomeRecord[];
  external_outcomes: ExternalOutcomeRecord[];
  dispatch_telemetry: Array<Record<string, unknown>>;
}

export interface GrantsResponse {
  project_id: string;
  read_only: boolean;
  browser_grant_issuance_supported: boolean;
  live_conversation_enabled: boolean;
  live_project_authorizations: Array<Record<string, unknown>>;
  external_agent_authorizations: Array<Record<string, unknown>>;
  active_workflow_grant: Record<string, unknown> | null;
  active_conversation_grant: Record<string, unknown> | null;
}

export interface FreezeResponse {
  // null when this installation has no private benchmark archive (nothing to verify).
  ok: boolean | null;
  archive_present?: boolean;
  repo_artifacts_checked: number;
  repo_artifact_diffs: string[];
  historical_dbs_checked: number;
  historical_db_diffs: string[];
  challenge_files_checked: number;
  challenge_mismatches: string[];
}

export interface OrchestratorEventData {
  event_seq: number;
  event_id: string;
  project_id: string;
  conversation_id: string | null;
  message_id: string | null;
  task_id: string | null;
  event_type: string;
  severity: string;
  payload: Record<string, unknown>;
  created_at_utc: string;
}

export interface ReconcileSnapshotData {
  project_id: string;
  conversation_id: string | null;
  last_replayed_event_seq: number;
  stream_checkpoints: StreamCheckpointRecord[];
  timestamp_utc: string;
}

export type SseConnectionState = 'IDLE' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'OFFLINE' | 'STALE';


// ---------------- Owner approval of a whole Notion project, given in chat ----------------
export interface NotionApprovalTask {
  page_id: string;
  title: string;
  state: 'INCLUDED' | 'OWNER_HOLD' | 'ALREADY_DONE' | 'NO_INSTRUCTIONS' | 'NEEDS_SEPARATE_APPROVAL' | 'TEST_RECORD';
}

export interface NotionProjectSummary {
  title: string;
  url: string;
  brief_page_id: string;
  import_required: boolean;
}

export interface NotionApprovalEnvelope {
  allowed_write_paths: string[];
  forbidden_paths: string[];
  /** Permission to run work, confirmed as part of the same approval. */
  execution: {
    mode: 'GRANT' | 'EXISTING' | 'PAUSED' | 'READ_ONLY';
    actions: string[];
    external_agents: string[];
    enables_workspace_writes: boolean;
    replaces_revoked: boolean;
  };
}

export interface ExecutionReadiness {
  ready: boolean;
  blockers: string[];
}

export interface NotionApprovalReview {
  proposal_id: string;
  digest: string;
  step_up_action: string;
  step_up_target_id: string;
  workspace_path: string;
  notion: NotionProjectSummary;
  brief: { as_task: boolean; excerpt: string };
  tasks: NotionApprovalTask[];
  envelope: NotionApprovalEnvelope;
  warnings: string[];
  execution: ExecutionReadiness;
}

export interface NotionApprovalStatus {
  approval: {
    decision_id: string;
    approved_at_utc: string;
    notion: NotionProjectSummary;
    tasks: NotionApprovalTask[];
    envelope: NotionApprovalEnvelope;
  } | null;
  state: string;
  work_items: { work_item_id: string; title: string; status: string; provenance: string }[];
  waiting_for_owner: { title: string; reasons: string[]; status: string }[];
  new_or_changed_in_notion: number;
  execution: ExecutionReadiness;
}

export interface SharedNotionProjects {
  sources_registered: boolean;
  projects: { page_id: string; title: string }[];
}

// ---------------- Connected Accounts (owner-level; separate from project permissions) ----------------

export type AccountKind = 'codex' | 'claude_code' | 'antigravity';
export type AccountSignInState =
  | 'SIGNED_IN'
  | 'NOT_SIGNED_IN'
  | 'UNVERIFIABLE'
  | 'CHECK_FAILED'
  | 'CLI_MISSING'
  | 'NOT_CHECKED';

export interface AccountQuotaGroup {
  name: string | null;
  remaining_fraction: number | null;
  reset_time: string | null;
}

export interface AccountSignInAttempt {
  phase: 'SIGNING_IN' | 'VERIFYING' | 'RETRYING' | 'READING_DETAILS' | 'ENDED';
  outcome: string | null;
  started_at: string | null;
  ended_at: string | null;
  message: string | null;
  /** browser: Google's page in the owner's browser, no window. code: the link-and-code sign-in in a terminal window. */
  method?: AccountSignInMethod;
}

export type AccountSignInMethod = 'browser' | 'code';

export interface AccountProfile {
  profile_id: string;
  kind: AccountKind;
  label: string;
  builtin: boolean;
  active: boolean;
  created_at: string | null;
  status: {
    sign_in: AccountSignInState;
    identity_masked?: string | null;
    auth_method?: string | null;
    plan?: string | null;
    detail?: string | null;
    /** Something the tool did not return although the account is signed in. */
    note?: string | null;
    checked_at?: string | null;
  };
  /** The sign-in window's progress; absent when there is nothing to show. Never contains links or codes. */
  sign_in_attempt?: AccountSignInAttempt;
  uses_computer_sign_in: boolean;
  can_disconnect: boolean;
  can_sign_in: boolean;
  /** How this account can be signed in to from Deciplain, the usual way first. */
  sign_in_methods?: AccountSignInMethod[];
  models: string[] | null;
  models_checked_at: string | null;
  quota_groups: AccountQuotaGroup[] | null;
  sign_in_command?: string;
}

export interface AccountKindOverview {
  kind: AccountKind;
  display_name: string;
  cli_installed: boolean;
  cli_command: string;
  capabilities: { identity: boolean; models: boolean; quota: boolean; note: string };
  active_profile_id: string | null;
  profiles: AccountProfile[];
}

export interface AccountsOverview {
  actor_scoped: boolean;
  kinds: AccountKindOverview[];
  active_execution: { project_id: string; label: string; reasons: string[] }[];
  changes_allowed: boolean;
  recent_events: { at: string; action: string; kind: AccountKind; profile_id: string; outcome?: string }[];
}

export interface AccountSignInLaunch {
  launched: boolean;
  command: string;
  reason: string | null;
  method?: AccountSignInMethod;
}

// ---------------- Intelligence settings: providers and role assignment (never contains keys) ----------------

export type ProviderAdapterKind = 'openai_chat' | 'anthropic_messages' | 'floodgate';
export type CredentialSource = 'keyring' | 'environment' | 'none';
export type CostClass = 'free' | 'paid' | 'unknown';

export interface ModelPricing {
  input_per_mtok: string;
  output_per_mtok: string;
  source: 'user_entered' | 'provider_listed';
  currency?: string;
}

export interface IntelligenceProvider {
  id: string;
  label: string;
  adapter: ProviderAdapterKind;
  origin: string;
  base_url: string;
  credential_source: CredentialSource;
  credential_required: boolean;
  credential_env_var: string | null;
  credential_bound_to_address: boolean;
  billing: 'provider' | 'none';
  options: { max_tokens_field?: string; stream_usage?: boolean };
  preset: string | null;
  local: boolean;
  experimental: boolean;
}

export interface IntelligenceRole {
  configured: boolean;
  provider: string | null;
  provider_label: string | null;
  adapter: ProviderAdapterKind | null;
  live_transport_available: boolean;
  model_id: string | null;
  model_display_name: string | null;
  cost_class: CostClass | null;
  pricing: ModelPricing | null;
  fallback_model_id: string | null;
  fallback_provider: string | null;
  fallback_cost_class: CostClass | null;
  experimental: boolean;
}

export interface ProviderPreset {
  preset: string;
  label: string;
  adapter: 'openai_chat' | 'anthropic_messages';
  base_url: string;
  credential_required: boolean;
  billing: 'provider' | 'none';
  options: { max_tokens_field?: string; stream_usage?: boolean };
}

export interface IntelligenceSettings {
  origin: string;
  fingerprint: string | null;
  roles: Record<'luna' | 'sol', IntelligenceRole>;
  providers: IntelligenceProvider[];
  diagnostics: { code: string; message: string; fix: string }[];
  credentials: Record<string, { status: string; usable: boolean }>;
  presets: ProviderPreset[];
  adapters: Record<string, { label: string; endpoint: string }>;
  availability_note: string;
}

export interface ProviderSavePayload {
  provider_id?: string | null;
  label: string;
  adapter: 'openai_chat' | 'anthropic_messages';
  base_url: string;
  credential_source: CredentialSource;
  env_var?: string | null;
  api_key?: string | null;
  billing: 'provider' | 'none';
  options: { max_tokens_field?: string; stream_usage?: boolean };
  preset?: string | null;
  confirm_env_key_for_address?: boolean;
}

export interface DiscoveredModel {
  model_id: string;
  display_name: string;
  context_length: number | null;
  pricing: ModelPricing | null;
}

export interface ModelDiscoveryResponse {
  ok: boolean;
  supported?: boolean;
  http_status?: number | null;
  error?: string | null;
  credential_status?: string;
  models: DiscoveredModel[];
  note?: string;
}

export interface RoleModelPayload {
  model_id: string;
  display_name?: string | null;
  provider?: string | null;
  max_output_tokens_oneshot?: number | null;
  max_output_tokens_correction?: number | null;
  temperature?: number | null;
  streaming?: boolean;
  cost_class?: CostClass | null;
  pricing?: ModelPricing | null;
}
