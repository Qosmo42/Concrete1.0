/**
 * Secure Local Orchestrator REST & SSE client.
 *
 * Security invariants:
 *   - Credentials use HttpOnly SameSite=Strict cookies via `credentials: 'same-origin'`.
 *   - CSRF token is held STRICTLY in module/React memory — NEVER persisted to localStorage/sessionStorage.
 *   - SSE client supports monotonic Last-Event-ID cursor, deduplication, snapshot reconciliation,
 *     strict project/conversation switch abort/isolation, and honest disconnect/reconnect states.
 */

import {
  ExecutionReadiness,
  IntelligenceSettings,
  ModelDiscoveryResponse,
  ProviderSavePayload,
  RoleModelPayload,
  NotionApprovalReview,
  NotionApprovalStatus,
  SharedNotionProjects,
  ArtifactDiffResponse,
  ArtifactsResponse,
  AuthSessionState,
  CancelGenerationResponse,
  ConversationMessagesResponse,
  ConversationsListResponse,
  CreateIsolatedWorkspacePayload,
  CreateIsolatedWorkspaceResponse,
  CreateProjectPolicyPayload,
  CredentialsStatusResponse,
  CrossProjectPendingDecisionsResponse,
  DecisionsResponse,
  DeviceEnrollChallengeResponse,
  DeviceEnrollCompleteResponse,
  DeviceEnrollStatusResponse,
  DeviceHandoffChallengeResponse,
  FreezeResponse,
  GlobalHoldRecord,
  GrantsResponse,
  HoldsResponse,
  IncidentsResponse,
  LiabilitiesResponse,
  NativeFolderPickResponse,
  OperatorProofPayload,
  OrchestratorEventData,
  PostMessageResponse,
  ProjectExecutionPolicyRecord,
  ProjectOverviewResponse,
  ProjectPolicyResponse,
  ProjectsListResponse,
  PromotionsResponse,
  ReconcileSnapshotData,
  RegisterPickedFolderPayload,
  ReviewsResponse,
  RoutingResponse,
  SseConnectionState,
  StepUpAssertionPayload,
  AccountKind,
  AccountProfile,
  AccountsOverview,
  AccountSignInLaunch,
  AccountSignInMethod,
  StepUpChallengeResponse,
  TasksResponse,
  TransportDiagnostics,
  TrustedDevicesListResponse,
  VerificationsResponse,
  WorkerStatusResponse,
  WorkspaceAccessPayload,
  WorkspaceAccessResponse,
} from './orchestratorTypes';
import {
  buildStepUpTranscript,
  loadBrowserKeyRecord,
  signBrowserTranscript,
} from './deviceCrypto';

const BASE = '/api/orchestrator';

export class OrchestratorApiError extends Error {
  status: number;
  detail: string;
  transportDiagnostics?: TransportDiagnostics | null;

  constructor(status: number, detail: string, transportDiagnostics?: TransportDiagnostics | null) {
    super(detail);
    this.name = 'OrchestratorApiError';
    this.status = status;
    this.detail = detail;
    this.transportDiagnostics = transportDiagnostics ?? null;
  }
}

// Strictly in-memory CSRF token (NEVER written to browser storage)
let inMemoryCsrfToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setInMemoryCsrfToken(token: string | null): void {
  inMemoryCsrfToken = token;
}

export function getInMemoryCsrfToken(): string | null {
  return inMemoryCsrfToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedHandler = handler;
}

async function requestJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'DELETE';
    body?: unknown;
    requireCsrf?: boolean;
    suppressUnauthorizedHook?: boolean;
  } = {}
): Promise<T> {
  const method = options.method || 'GET';
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.requireCsrf && inMemoryCsrfToken) {
    headers['X-Orchestrator-CSRF'] = inMemoryCsrfToken;
  }

  const res = await fetch(`${BASE}${path}`, {
    method,
    credentials: 'same-origin',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  let parsed: any = null;
  try {
    parsed = await res.json();
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    const detail =
      (parsed && typeof parsed.detail === 'string' && parsed.detail) ||
      `HTTP ${res.status} ${res.statusText}`;
    if (res.status === 401 && !options.suppressUnauthorizedHook && onUnauthorizedHandler) {
      inMemoryCsrfToken = null;
      onUnauthorizedHandler();
    }
    const transportDiagnostics =
      parsed && typeof parsed.transport_diagnostics === 'object' && parsed.transport_diagnostics !== null
        ? (parsed.transport_diagnostics as TransportDiagnostics)
        : null;
    throw new OrchestratorApiError(res.status, detail, transportDiagnostics);
  }

  return parsed as T;
}

export const orchestratorApi = {
  // ---------------- Auth & Session ----------------
  async getSession(): Promise<AuthSessionState> {
    const data = await requestJson<AuthSessionState>('/auth/session', {
      suppressUnauthorizedHook: true,
    });
    setInMemoryCsrfToken(data.authenticated && data.csrf_token ? data.csrf_token : null);
    return data;
  },

  async getServerIdentity(): Promise<{ service: string; benchmark_archive_available?: boolean }> {
    return requestJson<{ service: string; benchmark_archive_available?: boolean }>('/server-identity', {
      suppressUnauthorizedHook: true,
    });
  },

  async unlock(unlockToken: string): Promise<AuthSessionState> {
    const data = await requestJson<AuthSessionState>('/auth/unlock', {
      method: 'POST',
      body: { unlock_token: unlockToken },
      requireCsrf: false,
      suppressUnauthorizedHook: true,
    });
    setInMemoryCsrfToken(data.authenticated && data.csrf_token ? data.csrf_token : null);
    return data;
  },

  async logout(): Promise<{ authenticated: boolean; logged_out: boolean }> {
    try {
      return await requestJson<{ authenticated: boolean; logged_out: boolean }>('/auth/logout', {
        method: 'POST',
        requireCsrf: true,
        suppressUnauthorizedHook: true,
      });
    } finally {
      setInMemoryCsrfToken(null);
    }
  },

  listTrustedDevices(): Promise<TrustedDevicesListResponse> {
    return requestJson<TrustedDevicesListResponse>('/auth/devices');
  },

  beginDeviceEnroll(enrollmentCode: string): Promise<DeviceEnrollChallengeResponse> {
    return requestJson<DeviceEnrollChallengeResponse>('/auth/device-enroll/challenge', {
      method: 'POST',
      requireCsrf: true,
      body: { enrollment_code: enrollmentCode },
    });
  },

  completeDeviceEnroll(payload: {
    challenge_id: string;
    device_id: string;
    browser_key_id: string;
    browser_public_key_spki_b64: string;
    pop_signature_b64: string;
  }): Promise<DeviceEnrollCompleteResponse> {
    return requestJson<DeviceEnrollCompleteResponse>('/auth/device-enroll/complete', {
      method: 'POST',
      requireCsrf: true,
      body: payload,
    });
  },

  getDeviceEnrollStatus(deviceId: string, browserKeyId: string): Promise<DeviceEnrollStatusResponse> {
    const qs = new URLSearchParams({ device_id: deviceId, browser_key_id: browserKeyId });
    return requestJson<DeviceEnrollStatusResponse>(`/auth/device-enroll/status?${qs.toString()}`);
  },

  requestDeviceHandoffChallenge(browserKeyId: string): Promise<DeviceHandoffChallengeResponse> {
    return requestJson<DeviceHandoffChallengeResponse>('/auth/device-handoff/challenge', {
      method: 'POST',
      requireCsrf: false,
      suppressUnauthorizedHook: true,
      body: { browser_key_id: browserKeyId },
    });
  },

  async completeDeviceHandoff(payload: {
    handoff_id: string;
    browser_key_id: string;
    signature_b64: string;
  }): Promise<AuthSessionState> {
    const data = await requestJson<AuthSessionState>('/auth/device-handoff/complete', {
      method: 'POST',
      requireCsrf: false,
      suppressUnauthorizedHook: true,
      body: payload,
    });
    setInMemoryCsrfToken(data.authenticated && data.csrf_token ? data.csrf_token : null);
    return data;
  },

  beginAutoEnroll(): Promise<DeviceEnrollChallengeResponse> {
    return requestJson<DeviceEnrollChallengeResponse>('/auth/auto-enroll/challenge', {
      method: 'POST',
      requireCsrf: false,
      suppressUnauthorizedHook: true,
    });
  },

  async completeAutoEnroll(payload: {
    challenge_id: string;
    device_id: string;
    browser_key_id: string;
    browser_public_key_spki_b64: string;
    pop_signature_b64: string;
  }): Promise<AuthSessionState> {
    const data = await requestJson<AuthSessionState>('/auth/auto-enroll/complete', {
      method: 'POST',
      requireCsrf: false,
      suppressUnauthorizedHook: true,
      body: payload,
    });
    setInMemoryCsrfToken(data.authenticated && data.csrf_token ? data.csrf_token : null);
    return data;
  },

  requestStepUpChallenge(action: string, targetId: string): Promise<StepUpChallengeResponse> {
    return requestJson<StepUpChallengeResponse>('/auth/step-up/challenge', {
      method: 'POST',
      requireCsrf: true,
      body: { action, target_id: targetId },
    });
  },

  async createSignedStepUpAssertion(action: string, targetId: string): Promise<StepUpAssertionPayload> {
    const ch = await this.requestStepUpChallenge(action, targetId);
    if (ch.requires_webcrypto_signature) {
      const keyRec = await loadBrowserKeyRecord();
      if (!keyRec) {
        throw new Error(
          'Trusted device key is missing in this browser profile. Use the Advanced terminal proof section or re-open from the launcher.'
        );
      }
      // Sign what this screen asked for, never the server's echo of it.
      const transcript = buildStepUpTranscript(
        ch.challenge_id,
        action,
        targetId,
        window.location.origin,
        ch.nonce_b64
      );
      const signatureB64 = await signBrowserTranscript(keyRec.privateKey, transcript);
      return {
        challenge_id: ch.challenge_id,
        browser_key_id: keyRec.browser_key_id,
        signature_b64: signatureB64,
      };
    }
    return {
      challenge_id: ch.challenge_id,
      confirmation_token: ch.confirmation_token,
    };
  },

  // ---------------- Connected Accounts (owner-level; never returns tokens) ----------------

  getAccounts(): Promise<AccountsOverview> {
    return requestJson<AccountsOverview>('/accounts');
  },

  async connectAccount(kind: AccountKind, label: string): Promise<{ profile: AccountProfile; sign_in: AccountSignInLaunch }> {
    const stepUp = await this.createSignedStepUpAssertion('account_connect', kind);
    return requestJson(`/accounts/${encodeURIComponent(kind)}/connect`, {
      method: 'POST',
      requireCsrf: true,
      body: { label, step_up: stepUp },
    });
  },

  async signInAccount(profileId: string, signInMethod?: AccountSignInMethod): Promise<{ profile: AccountProfile; sign_in: AccountSignInLaunch }> {
    const stepUp = await this.createSignedStepUpAssertion('account_sign_in', profileId);
    return requestJson(`/accounts/profiles/${encodeURIComponent(profileId)}/sign-in`, {
      method: 'POST',
      requireCsrf: true,
      body: signInMethod ? { step_up: stepUp, method: signInMethod } : { step_up: stepUp },
    });
  },

  reopenAccountSignInPage(profileId: string): Promise<{ reopening: boolean }> {
    return requestJson(`/accounts/profiles/${encodeURIComponent(profileId)}/sign-in/reopen`, {
      method: 'POST',
      requireCsrf: true,
      body: {},
    });
  },

  cancelAccountSignIn(profileId: string): Promise<{ cancelling: boolean }> {
    return requestJson(`/accounts/profiles/${encodeURIComponent(profileId)}/sign-in/cancel`, {
      method: 'POST',
      requireCsrf: true,
      body: {},
    });
  },

  checkAccount(profileId: string): Promise<AccountProfile> {
    return requestJson<AccountProfile>(`/accounts/profiles/${encodeURIComponent(profileId)}/check`, {
      method: 'POST',
      requireCsrf: true,
      body: {},
    });
  },

  async activateAccount(profileId: string): Promise<{ active: { kind: AccountKind; profile_id: string; label: string; generation: number } }> {
    const stepUp = await this.createSignedStepUpAssertion('account_switch', profileId);
    return requestJson(`/accounts/profiles/${encodeURIComponent(profileId)}/activate`, {
      method: 'POST',
      requireCsrf: true,
      body: { step_up: stepUp },
    });
  },

  async disconnectAccount(profileId: string): Promise<{ removed: { was_active: boolean }; sign_out: { ran: boolean; ok?: boolean; detail?: string } }> {
    const stepUp = await this.createSignedStepUpAssertion('account_disconnect', profileId);
    return requestJson(`/accounts/profiles/${encodeURIComponent(profileId)}/disconnect`, {
      method: 'POST',
      requireCsrf: true,
      body: { step_up: stepUp },
    });
  },

  // ---------------- AI providers and role assignment (keys go to the system keyring, never come back) ----------------

  getIntelligenceSettings(): Promise<IntelligenceSettings> {
    return requestJson<IntelligenceSettings>('/intelligence/settings');
  },

  async saveProvider(payload: ProviderSavePayload): Promise<{ saved: boolean; provider_id: string; settings: IntelligenceSettings }> {
    const stepUp = await this.createSignedStepUpAssertion('provider_configure', payload.provider_id || 'new');
    return requestJson('/intelligence/providers', { method: 'POST', requireCsrf: true, body: { ...payload, step_up: stepUp } });
  },

  async removeProvider(providerId: string): Promise<{ removed: boolean; key_removed: boolean; settings: IntelligenceSettings }> {
    const stepUp = await this.createSignedStepUpAssertion('provider_disconnect', providerId);
    return requestJson(`/intelligence/providers/${encodeURIComponent(providerId)}/remove`, {
      method: 'POST',
      requireCsrf: true,
      body: { step_up: stepUp },
    });
  },

  discoverModels(providerId: string): Promise<ModelDiscoveryResponse> {
    return requestJson<ModelDiscoveryResponse>(`/intelligence/providers/${encodeURIComponent(providerId)}/models`, {
      method: 'POST',
      requireCsrf: true,
      body: {},
    });
  },

  async assignRole(
    role: 'luna' | 'sol',
    providerId: string,
    model: RoleModelPayload,
    fallback?: RoleModelPayload | null
  ): Promise<{ saved: boolean; settings: IntelligenceSettings }> {
    const stepUp = await this.createSignedStepUpAssertion('role_assign', role);
    return requestJson(`/intelligence/roles/${role}`, {
      method: 'POST',
      requireCsrf: true,
      body: { provider_id: providerId, model, fallback: fallback ?? null, step_up: stepUp },
    });
  },

  async clearRole(role: 'luna' | 'sol'): Promise<{ saved: boolean; settings: IntelligenceSettings }> {
    const stepUp = await this.createSignedStepUpAssertion('role_assign', role);
    return requestJson(`/intelligence/roles/${role}/clear`, { method: 'POST', requireCsrf: true, body: { step_up: stepUp } });
  },

  // ---------------- Provider Credentials Vault (system keyring, Zero Secret Readback) ----------------
  getCredentialsStatus(): Promise<CredentialsStatusResponse> {
    return requestJson<CredentialsStatusResponse>('/credentials/status');
  },

  saveFloodgateCredential(payload: {
    api_key: string;
    step_up?: StepUpAssertionPayload | null;
    operator_proof?: OperatorProofPayload | null;
  }): Promise<{ stored: boolean; provider: string; source: string }> {
    return requestJson<{ stored: boolean; provider: string; source: string }>('/credentials/floodgate', {
      method: 'POST',
      requireCsrf: true,
      body: payload,
    });
  },

  deleteFloodgateCredential(): Promise<{ deleted: boolean; provider: string }> {
    return requestJson<{ deleted: boolean; provider: string }>('/credentials/floodgate', {
      method: 'DELETE',
      requireCsrf: true,
    });
  },

  // ---------------- Freeze & Projects ----------------
  getFreeze(): Promise<FreezeResponse> {
    return requestJson<FreezeResponse>('/freeze');
  },

  listProjects(): Promise<ProjectsListResponse> {
    return requestJson<ProjectsListResponse>('/projects');
  },

  listCrossProjectPendingDecisions(): Promise<CrossProjectPendingDecisionsResponse> {
    return requestJson<CrossProjectPendingDecisionsResponse>('/pending-decisions');
  },

  createIsolatedWorkspace(payload: CreateIsolatedWorkspacePayload): Promise<CreateIsolatedWorkspaceResponse> {
    return requestJson<CreateIsolatedWorkspaceResponse>('/projects/isolated', {
      method: 'POST',
      requireCsrf: true,
      body: {
        label: payload.label,
        project_id: payload.project_id || null,
        objective: payload.objective ?? '',
        constraints: payload.constraints ?? [],
      },
    });
  },

  pickLocalFolder(): Promise<NativeFolderPickResponse> {
    return requestJson<NativeFolderPickResponse>('/projects/pick-folder', {
      method: 'POST',
      requireCsrf: true,
    });
  },

  registerPickedFolder(payload: RegisterPickedFolderPayload): Promise<CreateIsolatedWorkspaceResponse> {
    return requestJson<CreateIsolatedWorkspaceResponse>('/projects/register-picked', {
      method: 'POST',
      requireCsrf: true,
      body: {
        folder_pick_id: payload.folder_pick_id,
        label: payload.label ?? null,
        project_id: payload.project_id || null,
        objective: payload.objective ?? '',
        constraints: payload.constraints ?? [],
      },
    });
  },

  getProjectOverview(projectId: string): Promise<ProjectOverviewResponse> {
    return requestJson<ProjectOverviewResponse>(`/projects/${encodeURIComponent(projectId)}/overview`);
  },

  // ---------------- Conversations & Streams ----------------
  listConversations(projectId: string): Promise<ConversationsListResponse> {
    return requestJson<ConversationsListResponse>(`/projects/${encodeURIComponent(projectId)}/conversations`);
  },

  createConversation(
    projectId: string,
    title: string,
    activeHoldId?: string | null
  ): Promise<{ conversation: ConversationsListResponse['conversations'][number]; event: OrchestratorEventData }> {
    return requestJson(`/projects/${encodeURIComponent(projectId)}/conversations`, {
      method: 'POST',
      requireCsrf: true,
      body: { title, active_hold_id: activeHoldId ?? null },
    });
  },

  renameConversation(
    projectId: string,
    conversationId: string,
    title: string
  ): Promise<{ conversation: ConversationsListResponse['conversations'][number]; event: OrchestratorEventData }> {
    return requestJson(
      `/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}/rename`,
      { method: 'POST', requireCsrf: true, body: { title } }
    );
  },

  listMessages(projectId: string, conversationId: string, limit = 200): Promise<ConversationMessagesResponse> {
    return requestJson<ConversationMessagesResponse>(
      `/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}/messages?limit=${limit}`
    );
  },

  postMessage(
    projectId: string,
    conversationId: string,
    content: string,
    opts?: { linkedTaskId?: string | null; linkedHoldId?: string | null; asyncStream?: boolean }
  ): Promise<PostMessageResponse> {
    return requestJson<PostMessageResponse>(
      `/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: 'POST',
        requireCsrf: true,
        body: {
          content,
          linked_task_id: opts?.linkedTaskId ?? null,
          linked_hold_id: opts?.linkedHoldId ?? null,
          async_stream: opts?.asyncStream ?? false,
        },
      }
    );
  },

  cancelGeneration(
    projectId: string,
    conversationId: string,
    payload: { stream_id?: string | null; generation_id?: string | null; reason?: string } = {}
  ): Promise<CancelGenerationResponse> {
    return requestJson<CancelGenerationResponse>(
      `/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}/cancel`,
      {
        method: 'POST',
        requireCsrf: true,
        body: {
          stream_id: payload.stream_id ?? null,
          generation_id: payload.generation_id ?? null,
          reason: payload.reason ?? 'owner_stopped_generation',
        },
      }
    );
  },

  editResubmitMessage(
    projectId: string,
    conversationId: string,
    messageId: string,
    content: string,
    asyncStream = true
  ): Promise<PostMessageResponse> {
    return requestJson<PostMessageResponse>(
      `/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/edit-resubmit`,
      {
        method: 'POST',
        requireCsrf: true,
        body: { content, async_stream: asyncStream },
      }
    );
  },

  regenerateMessage(
    projectId: string,
    conversationId: string,
    messageId: string,
    asyncStream = true
  ): Promise<PostMessageResponse> {
    return requestJson<PostMessageResponse>(
      `/projects/${encodeURIComponent(projectId)}/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/regenerate`,
      {
        method: 'POST',
        requireCsrf: true,
        body: { async_stream: asyncStream },
      }
    );
  },

  detachStream(
    projectId: string,
    streamId: string,
    reason = 'owner_stopped_ui_stream'
  ): Promise<{
    stream_checkpoint: Record<string, unknown>;
    ui_stop_requested: boolean;
    upstream_confirmed_terminated: boolean;
  }> {
    return requestJson(`/projects/${encodeURIComponent(projectId)}/streams/${encodeURIComponent(streamId)}/detach`, {
      method: 'POST',
      requireCsrf: true,
      body: { reason },
    });
  },

  // ---------------- Tasks, Artifacts, Diffs, Verifications, Reviews, Promotions ----------------
  getTasks(projectId: string): Promise<TasksResponse> {
    return requestJson<TasksResponse>(`/projects/${encodeURIComponent(projectId)}/tasks`);
  },

  getArtifacts(projectId: string): Promise<ArtifactsResponse> {
    return requestJson<ArtifactsResponse>(`/projects/${encodeURIComponent(projectId)}/artifacts`);
  },

  getArtifactDiff(projectId: string, artifactId: string): Promise<ArtifactDiffResponse> {
    return requestJson<ArtifactDiffResponse>(
      `/projects/${encodeURIComponent(projectId)}/artifacts/${encodeURIComponent(artifactId)}/diff`
    );
  },

  getVerifications(projectId: string): Promise<VerificationsResponse> {
    return requestJson<VerificationsResponse>(`/projects/${encodeURIComponent(projectId)}/verifications`);
  },

  getReviews(projectId: string): Promise<ReviewsResponse> {
    return requestJson<ReviewsResponse>(`/projects/${encodeURIComponent(projectId)}/reviews`);
  },

  getPromotions(projectId: string): Promise<PromotionsResponse> {
    return requestJson<PromotionsResponse>(`/projects/${encodeURIComponent(projectId)}/promotions`);
  },

  // ---------------- Human Decisions (Requires Explicit OperatorAuthProof + Exact Binding) ----------------
  getDecisions(projectId: string): Promise<DecisionsResponse> {
    return requestJson<DecisionsResponse>(`/projects/${encodeURIComponent(projectId)}/decisions`);
  },

  resolveDecision(
    projectId: string,
    decisionId: string,
    outcome: 'approve' | 'reject',
    payload: {
      expected_task_revision: number;
      expected_scope_hash: string;
      expected_artifact_sha256?: string | null;
      decision_note?: string;
      operator_proof?: OperatorProofPayload | null;
      step_up?: StepUpAssertionPayload | null;
    }
  ): Promise<{ decision: DecisionsResponse['decisions'][number]; event: OrchestratorEventData }> {
    return requestJson(
      `/projects/${encodeURIComponent(projectId)}/decisions/${encodeURIComponent(decisionId)}/${outcome}`,
      {
        method: 'POST',
        requireCsrf: true,
        body: payload,
      }
    );
  },

  answerClarification(
    projectId: string,
    decisionId: string,
    payload: {
      answer: string;
      expected_task_revision?: number | null;
      expected_scope_hash?: string | null;
      conversation_id?: string | null;
    }
  ): Promise<{
    decision: DecisionsResponse['decisions'][number];
    task?: Record<string, unknown> | null;
    event: OrchestratorEventData;
  }> {
    return requestJson(
      `/projects/${encodeURIComponent(projectId)}/decisions/${encodeURIComponent(decisionId)}/answer-clarification`,
      {
        method: 'POST',
        requireCsrf: true,
        body: payload,
      }
    );
  },

  // ---------------- Global Human Rejection Holds ----------------
  getHolds(projectId: string): Promise<HoldsResponse> {
    return requestJson<HoldsResponse>(`/projects/${encodeURIComponent(projectId)}/holds`);
  },

  triggerGlobalHold(
    projectId: string,
    ownerStatement: string,
    operatorProof: OperatorProofPayload | null,
    stepUp?: StepUpAssertionPayload | null
  ): Promise<{ hold: GlobalHoldRecord }> {
    return requestJson(`/projects/${encodeURIComponent(projectId)}/holds/trigger`, {
      method: 'POST',
      requireCsrf: true,
      body: {
        owner_statement: ownerStatement,
        operator_proof: operatorProof,
        step_up: stepUp ?? null,
      },
    });
  },

  clarifyGlobalHold(
    projectId: string,
    holdId: string,
    payload: {
      text: string;
      conversation_id?: string | null;
      new_constraints?: string[];
      owner_preferences?: string[];
      verified_observations?: string[];
      unresolved_assumptions?: string[];
    }
  ): Promise<{ hold: GlobalHoldRecord; hold_remains_active: boolean }> {
    return requestJson(`/projects/${encodeURIComponent(projectId)}/holds/${encodeURIComponent(holdId)}/clarify`, {
      method: 'POST',
      requireCsrf: true,
      body: payload,
    });
  },

  replanGlobalHold(
    projectId: string,
    holdId: string,
    payload: {
      owner_clarification?: string;
      changed_requirements?: string[];
      affected_task_ids?: string[] | null;
    } = {}
  ): Promise<{ hold: GlobalHoldRecord; hold_remains_active: boolean; replan_role: string }> {
    return requestJson(`/projects/${encodeURIComponent(projectId)}/holds/${encodeURIComponent(holdId)}/replan`, {
      method: 'POST',
      requireCsrf: true,
      body: payload,
    });
  },

  releaseGlobalHold(
    projectId: string,
    holdId: string,
    payload: {
      expected_plan_revision: number;
      expected_proposed_plan_hash: string;
      resume_note?: string;
      operator_proof?: OperatorProofPayload | null;
      step_up?: StepUpAssertionPayload | null;
    }
  ): Promise<Record<string, unknown>> {
    return requestJson(`/projects/${encodeURIComponent(projectId)}/holds/${encodeURIComponent(holdId)}/release`, {
      method: 'POST',
      requireCsrf: true,
      body: payload,
    });
  },

  // ---------------- Read-Only Governance ----------------
  getRouting(projectId: string): Promise<RoutingResponse> {
    return requestJson<RoutingResponse>(`/projects/${encodeURIComponent(projectId)}/routing`);
  },

  getIncidents(projectId: string): Promise<IncidentsResponse> {
    return requestJson<IncidentsResponse>(`/projects/${encodeURIComponent(projectId)}/incidents`);
  },

  getWorker(projectId: string): Promise<WorkerStatusResponse> {
    return requestJson<WorkerStatusResponse>(`/projects/${encodeURIComponent(projectId)}/worker`);
  },

  getLiabilities(projectId: string): Promise<LiabilitiesResponse> {
    return requestJson<LiabilitiesResponse>(`/projects/${encodeURIComponent(projectId)}/liabilities`);
  },

  getGrants(projectId: string): Promise<GrantsResponse> {
    return requestJson<GrantsResponse>(`/projects/${encodeURIComponent(projectId)}/grants`);
  },

  // ---------------- Unified Owner-Controlled Project Policy & Background Worker ----------------
  listSharedNotionProjects(): Promise<SharedNotionProjects> {
    return requestJson<SharedNotionProjects>('/notion/projects');
  },

  getNotionApproval(projectId: string): Promise<NotionApprovalStatus> {
    return requestJson<NotionApprovalStatus>(`/projects/${encodeURIComponent(projectId)}/notion-approval`);
  },

  reviewNotionProject(projectId: string, notionProject: string, conversationId: string | null): Promise<NotionApprovalReview> {
    return requestJson<NotionApprovalReview>(`/projects/${encodeURIComponent(projectId)}/notion-approval/review`, {
      method: 'POST',
      requireCsrf: true,
      body: { notion_project: notionProject, conversation_id: conversationId },
    });
  },

  /** The owner's click: signs a single-use confirmation for exactly the reviewed version, then submits it. */
  async approveNotionProject(
    projectId: string,
    review: NotionApprovalReview,
    conversationId: string | null
  ): Promise<{ execution: ExecutionReadiness }> {
    const stepUp = await this.createSignedStepUpAssertion(review.step_up_action, review.step_up_target_id);
    return requestJson(`/projects/${encodeURIComponent(projectId)}/notion-approval/approve`, {
      method: 'POST',
      requireCsrf: true,
      body: { proposal_id: review.proposal_id, digest: review.digest, conversation_id: conversationId, step_up: stepUp },
    });
  },

  revokeNotionApproval(projectId: string, decisionId: string): Promise<{ withdrawn_work_items: string[]; policy_revoked: boolean; separate_policy_active: boolean }> {
    return requestJson(`/projects/${encodeURIComponent(projectId)}/notion-approval/revoke`, {
      method: 'POST',
      requireCsrf: true,
      body: { decision_id: decisionId },
    });
  },

  getProjectPolicy(projectId: string): Promise<ProjectPolicyResponse> {
    return requestJson<ProjectPolicyResponse>(`/projects/${encodeURIComponent(projectId)}/policy`);
  },

  createProjectPolicy(
    projectId: string,
    payload: CreateProjectPolicyPayload
  ): Promise<{ policy: ProjectExecutionPolicyRecord; grant_sync: Record<string, unknown> }> {
    return requestJson(`/projects/${encodeURIComponent(projectId)}/policy`, {
      method: 'POST',
      requireCsrf: true,
      body: payload,
    });
  },

  updateProjectPolicyStatus(
    projectId: string,
    policyId: string,
    action: 'pause' | 'resume' | 'revoke',
    payload: { step_up?: StepUpAssertionPayload | null; operator_proof?: OperatorProofPayload | null } = {}
  ): Promise<{
    policy: ProjectExecutionPolicyRecord;
    grant_sync: Record<string, unknown> | null;
    worker_stopped_on_revoke?: boolean;
  }> {
    return requestJson(
      `/projects/${encodeURIComponent(projectId)}/policy/${encodeURIComponent(policyId)}/${action}`,
      {
        method: 'POST',
        requireCsrf: true,
        body: payload,
      }
    );
  },

  updateWorkspaceAccess(
    projectId: string,
    payload: WorkspaceAccessPayload
  ): Promise<WorkspaceAccessResponse> {
    return requestJson<WorkspaceAccessResponse>(
      `/projects/${encodeURIComponent(projectId)}/workspace-access`,
      {
        method: 'POST',
        requireCsrf: true,
        body: payload,
      }
    );
  },

  startProjectWorker(
    projectId: string,
    payload: {
      mode?: 'live' | 'offline-demo';
      external_agent?: string;
      external_agent_fallback?: string[];
      auto_handoff?: boolean;
      step_up?: StepUpAssertionPayload | null;
      operator_proof?: OperatorProofPayload | null;
    }
  ): Promise<Record<string, unknown>> {
    return requestJson(`/projects/${encodeURIComponent(projectId)}/worker/start`, {
      method: 'POST',
      requireCsrf: true,
      body: payload,
    });
  },

  controlProjectWorker(
    projectId: string,
    action: 'pause' | 'resume' | 'stop',
    payload: { step_up?: StepUpAssertionPayload | null; operator_proof?: OperatorProofPayload | null } = {}
  ): Promise<Record<string, unknown>> {
    return requestJson(`/projects/${encodeURIComponent(projectId)}/worker/${action}`, {
      method: 'POST',
      requireCsrf: true,
      body: payload,
    });
  },
};

// ---------------------------------------------------------------------------
// Real SSE Stream Client with Last-Event-ID, Deduplication & Reconcile Snapshot
// ---------------------------------------------------------------------------

export interface SseSubscriptionOptions {
  projectId: string;
  conversationId?: string | null;
  onEvent: (ev: OrchestratorEventData) => void;
  onSnapshot: (snap: ReconcileSnapshotData) => void;
  onStatusChange: (state: SseConnectionState, detail?: string) => void;
  onUnauthorized?: () => void;
}

export class OrchestratorEventStreamClient {
  private readonly opts: SseSubscriptionOptions;
  private abortController: AbortController | null = null;
  private reconnectTimer: number | null = null;
  private closed = false;
  private lastEventSeq = 0;
  private seenSeqs = new Set<number>();
  private retryAttempt = 0;

  constructor(opts: SseSubscriptionOptions) {
    this.opts = opts;
  }

  public getCursor(): number {
    return this.lastEventSeq;
  }

  public start(): void {
    this.closed = false;
    this.connect(false);
  }

  public reconnectNow(): void {
    if (this.closed) return;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.retryAttempt = 0;
    this.connect(true);
  }

  public close(): void {
    this.closed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }

  private scheduleReconnect(reason: string, immediate = false): void {
    if (this.closed) return;
    const delayMs = immediate ? 25 : Math.min(10000, 1000 * Math.pow(2, this.retryAttempt));
    if (!immediate) {
      this.retryAttempt = Math.min(this.retryAttempt + 1, 5);
      this.opts.onStatusChange(this.retryAttempt >= 3 ? 'OFFLINE' : 'RECONNECTING', reason);
    }
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.closed) {
        this.connect(!immediate);
      }
    }, delayMs);
  }

  private async connect(isReconnect: boolean): Promise<void> {
    if (this.closed) return;
    const controller = new AbortController();
    this.abortController = controller;
    if (isReconnect) {
      this.opts.onStatusChange('RECONNECTING');
    } else if (this.lastEventSeq === 0) {
      this.opts.onStatusChange('CONNECTING');
    }

    const qs = new URLSearchParams();
    qs.set('once', 'false');
    qs.set('max_wait_seconds', '25');
    qs.set('poll_interval_ms', '150');
    qs.set('include_snapshot', 'true');
    if (this.opts.conversationId) {
      qs.set('conversation_id', this.opts.conversationId);
    }

    const headers: Record<string, string> = { Accept: 'text/event-stream' };
    if (this.lastEventSeq > 0) {
      headers['Last-Event-ID'] = String(this.lastEventSeq);
    }

    const url = `${BASE}/projects/${encodeURIComponent(this.opts.projectId)}/events?${qs.toString()}`;

    try {
      const res = await fetch(url, {
        method: 'GET',
        credentials: 'same-origin',
        headers,
        signal: controller.signal,
      });

      if (res.status === 401) {
        this.opts.onStatusChange('OFFLINE', 'Session expired or unauthorized');
        if (this.opts.onUnauthorized) this.opts.onUnauthorized();
        this.close();
        return;
      }

      if (!res.ok || !res.body) {
        this.scheduleReconnect(`SSE HTTP ${res.status}`);
        return;
      }

      this.retryAttempt = 0;
      this.opts.onStatusChange('CONNECTED');

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let frameId: string | null = null;
      let frameEvent = 'message';
      let frameDataLines: string[] = [];

      const dispatchFrame = () => {
        if (frameDataLines.length === 0) {
          frameId = null;
          frameEvent = 'message';
          return;
        }
        const rawData = frameDataLines.join('\n');
        frameDataLines = [];
        try {
          const parsed = JSON.parse(rawData);
          if (frameEvent === 'SESSION_REVOKED') {
            this.opts.onStatusChange('OFFLINE', 'Session ended or revoked');
            this.close();
            if (this.opts.onUnauthorized) this.opts.onUnauthorized();
            return;
          }
          if (frameEvent === 'RECONCILE_SNAPSHOT') {
            if (parsed.project_id === this.opts.projectId) {
              if (
                typeof parsed.last_replayed_event_seq === 'number' &&
                parsed.last_replayed_event_seq > this.lastEventSeq
              ) {
                this.lastEventSeq = parsed.last_replayed_event_seq;
              }
              this.opts.onSnapshot(parsed as ReconcileSnapshotData);
            }
          } else {
            const ev = parsed as OrchestratorEventData;
            if (ev.project_id !== this.opts.projectId) {
              return;
            }
            if (
              this.opts.conversationId &&
              ev.conversation_id !== null &&
              ev.conversation_id !== this.opts.conversationId
            ) {
              return;
            }
            const seq = Number(frameId ?? ev.event_seq);
            if (!Number.isNaN(seq) && seq > 0) {
              if (this.seenSeqs.has(seq)) {
                return;
              }
              this.seenSeqs.add(seq);
              if (seq > this.lastEventSeq) {
                this.lastEventSeq = seq;
              }
            }
            this.opts.onEvent(ev);
          }
        } catch {
          // Ignore malformed JSON frames safely without crashing UI
        } finally {
          frameId = null;
          frameEvent = 'message';
        }
      };

      while (!this.closed) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nlIdx = buffer.indexOf('\n');
        while (nlIdx >= 0) {
          const rawLine = buffer.slice(0, nlIdx).replace(/\r$/, '');
          buffer = buffer.slice(nlIdx + 1);
          if (rawLine === '') {
            dispatchFrame();
          } else if (rawLine.startsWith(':')) {
            // heartbeat comment — keep alive
          } else if (rawLine.startsWith('id:')) {
            frameId = rawLine.slice(3).trim();
          } else if (rawLine.startsWith('event:')) {
            frameEvent = rawLine.slice(6).trim();
          } else if (rawLine.startsWith('data:')) {
            frameDataLines.push(rawLine.slice(5).replace(/^ /, ''));
          }
          nlIdx = buffer.indexOf('\n');
        }
      }

      if (!this.closed) {
        // Normal server bounded-poll window completion — seamlessly reconnect immediately with Last-Event-ID
        this.scheduleReconnect('Renewing bounded SSE stream', true);
      }
    } catch (err: any) {
      if (this.closed || err?.name === 'AbortError') {
        return;
      }
      this.scheduleReconnect(err?.message || 'Network interrupted');
    }
  }
}

