import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  CheckCircle2,
  ChevronRight,
  Cpu,
  DollarSign,
  KeyRound,
  Laptop,
  Lock,
  Pause,
  Play,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import { OrchestratorApiError, orchestratorApi } from '../orchestratorApi';
import {
  buildBrowserEnrollTranscript,
  deleteBrowserKeyRecord,
  generateNonExtractableBrowserKey,
  isWebCryptoIdentityAvailable,
  loadBrowserKeyRecord,
  saveBrowserKeyRecord,
  signBrowserTranscript,
} from '../deviceCrypto';
import {
  AuthSessionState,
  CredentialsStatusResponse,
  FreezeResponse,
  GlobalHoldRecord,
  GrantsResponse,
  HumanDecisionRecord,
  IncidentsResponse,
  LiabilitiesResponse,
  OperatorProofPayload,
  ProjectPolicyResponse,
  RoutingResponse,
  StepUpAssertionPayload,
  TrustedDeviceSummary,
  WorkerStatusResponse,
} from '../orchestratorTypes';
import {
  describeAiAccess,
  describeBackgroundWork,
  formatSnapshotAge,
  formatUsd,
  SPENDING_POLICY_NOTE,
  type Tone,
} from '../projectState';
import { AccessibleModal } from './AccessibleModal';
import { CopyableCommandBlock } from './CopyableCommandBlock';
import './SystemControls.css';
import { ARCHITECT, GUIDE } from '../roleNames';
import { keyringName, keyringPhrase } from '../keyringWording';

type ControlSection = 'execution' | 'budget' | 'audit';

interface SystemGovernanceViewProps {
  projectId: string | null;
  projectLabel?: string | null;
  workspacePath?: string | null;
  readOnlyWorkspace?: boolean;
  stateRoot: string;
  operatorKeyPath: string | null;
  ownerActor: string;
  session: AuthSessionState | null;
  routing: RoutingResponse | null;
  worker: WorkerStatusResponse | null;
  holds: GlobalHoldRecord[];
  decisions: HumanDecisionRecord[];
  incidents: IncidentsResponse | null;
  grants: GrantsResponse | null;
  liabilities: LiabilitiesResponse | null;
  freeze: FreezeResponse | null;
  onRefreshAll: () => Promise<void>;
  onOpenChat?: () => void;
  onOpenGuide?: () => void;
  initialSection?: ControlSection;
}

function formatMicroUsd(micro: number | null | undefined): string {
  if (micro === null || micro === undefined) return '—';
  return `$${(micro / 1_000_000).toFixed(6)}`;
}

const TONE_BADGE: Record<Tone, string> = {
  active: 'badge-green',
  success: 'badge-green',
  waiting: 'badge-amber',
  paused: 'badge-amber',
  danger: 'badge-red',
  idle: 'badge-slate',
};

export const SystemGovernanceView: React.FC<SystemGovernanceViewProps> = ({
  projectId,
  projectLabel,
  workspacePath = null,
  readOnlyWorkspace = true,
  stateRoot,
  operatorKeyPath,
  ownerActor,
  session,
  routing,
  worker,
  holds,
  decisions,
  incidents,
  grants,
  liabilities,
  freeze,
  onRefreshAll,
  onOpenChat,
  onOpenGuide,
  initialSection = 'execution',
}) => {
  const [govSection, setGovSection] = useState<ControlSection>(initialSection);
  const budgetTabRef = useRef<HTMLButtonElement>(null);
  const [triggerModalOpen, setTriggerModalOpen] = useState(false);
  const [triggerStatement, setTriggerStatement] = useState('');
  const [proofJson, setProofJson] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [govError, setGovError] = useState<string | null>(null);
  const [govSuccess, setGovSuccess] = useState<string | null>(null);

  // Trusted Device V2 read-only list & one-time browser-profile enrollment state
  const [trustedDevices, setTrustedDevices] = useState<TrustedDeviceSummary[]>([]);
  const [localBrowserKeyId, setLocalBrowserKeyId] = useState<string | null>(null);
  const [enrollModalOpen, setEnrollModalOpen] = useState(false);
  const [enrollCode, setEnrollCode] = useState('');
  const [enrolling, setEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);

  // Provider Credential Vault (system keyring) state
  const [credStatus, setCredStatus] = useState<CredentialsStatusResponse | null>(null);
  const keyringTitle = keyringName(credStatus);
  const keyringInText = keyringPhrase(credStatus);
  const [floodgateKeyInput, setFloodgateKeyInput] = useState('');
  const [savingCred, setSavingCred] = useState(false);

  // Unified Nonfinancial Project Permissions & Background Worker controls
  const [policyData, setPolicyData] = useState<ProjectPolicyResponse | null>(null);
  const [policyBusy, setPolicyBusy] = useState(false);
  const [revokeConfirmPolicyId, setRevokeConfirmPolicyId] = useState<string | null>(null);
  const [workerBusyAction, setWorkerBusyAction] = useState<'start' | 'pause' | 'resume' | 'stop' | null>(null);
  const workerBusy = workerBusyAction !== null;
  const [actConversation, setActConversation] = useState(true);
  const [actPlan, setActPlan] = useState(true);
  const [actReview, setActReview] = useState(true);
  const [actExecute, setActExecute] = useState(false);
  const [agentCodex, setAgentCodex] = useState(false);
  const [agentClaude, setAgentClaude] = useState(false);
  const [agentAgy, setAgentAgy] = useState(false);

  // In-app owner-confirmed Scoped-Write & starter verification_contract.json opt-in
  const [wsAccessModalOpen, setWsAccessModalOpen] = useState(false);
  const [wsAllowedPathsInput, setWsAllowedPathsInput] = useState('src/');
  const [wsTestCommandInput, setWsTestCommandInput] = useState('python3 -m unittest discover -s tests -v');
  const [wsCreateContract, setWsCreateContract] = useState(true);
  const [wsAccessBusy, setWsAccessBusy] = useState(false);
  const [wsAccessError, setWsAccessError] = useState<string | null>(null);

  const isReadOnlyWs = policyData ? policyData.read_only_workspace : readOnlyWorkspace;
  const isCanonicalSystemRepo = Boolean(policyData?.is_canonical_system_repo);
  const hasScopedContract = policyData?.has_verification_contract ?? worker?.has_verification_contract ?? true;
  const writesDisallowed = isReadOnlyWs || !hasScopedContract;

  const loadTrustedDevicesAndCreds = useCallback(async () => {
    try {
      const [res, localRec, cStat] = await Promise.all([
        orchestratorApi.listTrustedDevices(),
        loadBrowserKeyRecord().catch(() => null),
        orchestratorApi.getCredentialsStatus().catch(() => null),
      ]);
      setTrustedDevices(res.devices);
      setLocalBrowserKeyId(localRec?.browser_key_id ?? null);
      if (cStat) setCredStatus(cStat);
    } catch {
      // Non-fatal in governance view
    }
  }, []);

  const loadProjectPolicy = useCallback(async (pid: string | null) => {
    if (!pid) {
      setPolicyData(null);
      return;
    }
    try {
      const pol = await orchestratorApi.getProjectPolicy(pid);
      setPolicyData(pol);
      const ref = pol.active_policy || pol.latest_policy;
      const canWrite = !pol.read_only_workspace && pol.has_verification_contract !== false;
      if (ref) {
        const acts = new Set((ref.approved_actions || []).map((a) => String(a).toLowerCase()));
        const agents = new Set((ref.approved_external_agents || []).map((a) => String(a).toLowerCase()));
        setActConversation(acts.has('conversation'));
        setActPlan(acts.has('plan') || acts.has('plan_correction'));
        setActReview(acts.has('sol_review') || acts.has('post_execution_eval'));
        setActExecute(canWrite && (acts.has('oneshot') || acts.has('correction')));
        setAgentCodex(canWrite && agents.has('codex'));
        setAgentClaude(canWrite && agents.has('claude_code'));
        setAgentAgy(canWrite && agents.has('antigravity'));
      } else {
        setActConversation(true);
        setActPlan(true);
        setActReview(true);
        setActExecute(false);
        setAgentCodex(false);
        setAgentClaude(false);
        setAgentAgy(false);
      }
      if (!canWrite) {
        setActExecute(false);
        setAgentCodex(false);
        setAgentClaude(false);
        setAgentAgy(false);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    loadTrustedDevicesAndCreds();
  }, [loadTrustedDevicesAndCreds]);

  // The FloodGate key card only matters when a FloodGate provider is configured; other providers keep their keys in
  // Settings > AI providers. null (unknown, e.g. a fixed configuration) keeps the card visible.
  const [usesFloodgate, setUsesFloodgate] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    orchestratorApi
      .getIntelligenceSettings()
      .then((s) => {
        if (!cancelled) setUsesFloodgate(s.providers.some((p) => p.adapter === 'floodgate'));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    loadProjectPolicy(projectId);
  }, [projectId, loadProjectPolicy]);

  const handleSaveFloodgateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = floodgateKeyInput.trim();
    if (!raw) return;
    setSavingCred(true);
    setGovError(null);
    setGovSuccess(null);
    try {
      const stepUp = await orchestratorApi.createSignedStepUpAssertion(
        'configure_provider_credential',
        'floodgate'
      );
      await orchestratorApi.saveFloodgateCredential({ api_key: raw, step_up: stepUp });
      setFloodgateKeyInput('');
      setGovSuccess(`FloodGate API key saved securely in ${keyringInText}. It is never logged or exposed back to the UI.`);
      await loadTrustedDevicesAndCreds();
    } catch (err: unknown) {
      setGovError(err instanceof Error ? err.message : 'Unable to save FloodGate API key.');
    } finally {
      setSavingCred(false);
    }
  };

  const handleDeleteFloodgateKey = async () => {
    setSavingCred(true);
    setGovError(null);
    setGovSuccess(null);
    try {
      await orchestratorApi.deleteFloodgateCredential();
      setGovSuccess(`Removed FloodGate API key from ${keyringInText}.`);
      await loadTrustedDevicesAndCreds();
    } catch (err: unknown) {
      setGovError(err instanceof Error ? err.message : 'Unable to remove FloodGate API key.');
    } finally {
      setSavingCred(false);
    }
  };

  const handleCreateProjectPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) return;
    setPolicyBusy(true);
    setGovError(null);
    setGovSuccess(null);
    try {
      const actions: string[] = [];
      if (actConversation) actions.push('conversation');
      if (actPlan) actions.push('plan', 'plan_correction', 'replan_after_global_rejection');
      if (actReview) actions.push('sol_review', 'post_execution_eval');
      if (!writesDisallowed && actExecute) actions.push('oneshot', 'correction');
      if (actions.length === 0) {
        setGovError('Select at least one permitted action (for example, Conversation, Plan, or Review).');
        setPolicyBusy(false);
        return;
      }
      const extAgents: string[] = [];
      if (!writesDisallowed && agentCodex) extAgents.push('codex');
      if (!writesDisallowed && agentClaude) extAgents.push('claude_code');
      if (!writesDisallowed && agentAgy) extAgents.push('antigravity');

      const stepUp = await orchestratorApi.createSignedStepUpAssertion(
        'create_project_execution_policy',
        projectId
      );
      const res = await orchestratorApi.createProjectPolicy(projectId, {
        approved_actions: actions,
        approved_external_agents: extAgents,
        approval_note: 'Standing nonfinancial permissions updated via Deciplain Desktop UI',
        step_up: stepUp,
      });
      setGovSuccess(
        'Project permissions saved. They do not expire, and every paid call is still recorded and reconciled.'
      );
      await Promise.all([loadProjectPolicy(projectId), onRefreshAll()]);
    } catch (err: unknown) {
      setGovError(err instanceof Error ? err.message : 'Unable to save project permissions.');
    } finally {
      setPolicyBusy(false);
    }
  };

  const handlePolicyStatusChange = async (policyId: string, action: 'pause' | 'resume' | 'revoke') => {
    if (!projectId) return;
    setPolicyBusy(true);
    setGovError(null);
    setGovSuccess(null);
    try {
      // Protective revoke executes immediately with session + CSRF; re-enabling spend (`resume`) uses in-app step-up.
      const stepUp =
        action === 'resume'
          ? await orchestratorApi.createSignedStepUpAssertion(`project_policy_${action}`, policyId)
          : null;
      const res = await orchestratorApi.updateProjectPolicyStatus(projectId, policyId, action, { step_up: stepUp });
      setRevokeConfirmPolicyId(null);
      setGovSuccess(
        action === 'revoke'
          ? `AI access revoked. All paid AI calls for this project, including chat, are stopped${
              res.worker_stopped_on_revoke ? ' and background work was stopped cleanly.' : '.'
            } Spending records are kept.`
          : action === 'pause'
          ? 'AI access suspended. Paid AI calls for this project, including chat, wait until you restore access.'
          : `AI access restored. ${GUIDE} and ${ARCHITECT} can answer again within this project’s permissions.`
      );
      await Promise.all([loadProjectPolicy(projectId), onRefreshAll()]);
    } catch (err: unknown) {
      setGovError(err instanceof Error ? err.message : `Unable to ${action} project policy.`);
    } finally {
      setPolicyBusy(false);
    }
  };

  const handleEnableScopedWrites = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) return;
    setWsAccessBusy(true);
    setWsAccessError(null);
    setGovError(null);
    setGovSuccess(null);
    try {
      const parsedPaths = wsAllowedPathsInput
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const parsedCmd = wsTestCommandInput
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      const stepUp = await orchestratorApi.createSignedStepUpAssertion(
        'configure_workspace_access',
        projectId
      );
      const res = await orchestratorApi.updateWorkspaceAccess(projectId, {
        read_only_workspace: false,
        create_default_contract: wsCreateContract,
        allowed_write_paths: parsedPaths.length > 0 ? parsedPaths : ['src/'],
        test_command: parsedCmd.length > 0 ? parsedCmd : undefined,
        step_up: stepUp,
      });
      setWsAccessModalOpen(false);
      setGovSuccess(
        res.contract_created
          ? 'Scoped writes enabled and starter verification_contract.json created. You can now enable Scoped Writes, Codex, Claude Code or Antigravity in your project policy.'
          : 'Scoped writes enabled for this workspace (existing verification_contract.json preserved unchanged).'
      );
      await Promise.all([loadProjectPolicy(projectId), onRefreshAll()]);
    } catch (err: unknown) {
      setWsAccessError(err instanceof Error ? err.message : 'Unable to enable scoped writes.');
    } finally {
      setWsAccessBusy(false);
    }
  };

  const handleReturnToReadOnly = async () => {
    if (!projectId) return;
    setWsAccessBusy(true);
    setGovError(null);
    setGovSuccess(null);
    try {
      const res = await orchestratorApi.updateWorkspaceAccess(projectId, {
        read_only_workspace: true,
        create_default_contract: false,
      });
      setActExecute(false);
      setAgentCodex(false);
      setAgentClaude(false);
      setAgentAgy(false);
      setGovSuccess(
        res.revoked_policy_id
          ? `Workspace returned to read-only mode. Active write policy (${res.revoked_policy_id}) and external-agent grants were revoked automatically.`
          : 'Workspace returned to read-only mode. File edits and external coding agents are now blocked.'
      );
      await Promise.all([loadProjectPolicy(projectId), onRefreshAll()]);
    } catch (err: unknown) {
      setGovError(err instanceof Error ? err.message : 'Unable to return workspace to read-only mode.');
    } finally {
      setWsAccessBusy(false);
    }
  };

  const handleStartWorker = async () => {
    if (!projectId) return;
    setWorkerBusyAction('start');
    setGovError(null);
    setGovSuccess(null);
    try {
      const stepUp = await orchestratorApi.createSignedStepUpAssertion('worker_start', projectId);
      const approvedAgents = !writesDisallowed ? (policyData?.active_policy?.approved_external_agents || []) : [];
      const primaryAgent = approvedAgents[0] || 'none';
      const fallbackAgents = approvedAgents.slice(1);
      const res = await orchestratorApi.startProjectWorker(projectId, {
        mode: 'live',
        external_agent: primaryAgent,
        external_agent_fallback: fallbackAgents,
        auto_handoff: fallbackAgents.length > 0,
        step_up: stepUp,
      });
      setGovSuccess(
        res.already_running
          ? 'Background worker is already running for this project.'
          : `Background work started. You can close this window; ${GUIDE} and ${ARCHITECT} keep working within your project permissions.`
      );
      await Promise.all([loadProjectPolicy(projectId), onRefreshAll()]);
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : 'Unable to start background worker.';
      if (raw.includes('CONVERSATION_ONLY_POLICY')) {
        setGovError(
          'Your current project permissions authorize conversation only. Ordinary chat does not require starting the background worker; enable Plan & Replan under Permissions for autonomous background tasks.'
        );
      } else if (raw.includes('NO_MODEL_CONFIGURED')) {
        setGovError(`No model is connected yet. Connect one for ${GUIDE} and ${ARCHITECT} in Settings › AI providers before starting background work.`);
      } else if (raw.includes('FLOODGATE_KEY_NOT_CONFIGURED')) {
        setGovError(`FloodGate API key is not configured yet. Save it once in ${keyringInText} under Diagnostics before starting background work.`);
      } else if (raw.includes('KEYRING_UNAVAILABLE')) {
        setGovError('The system keyring is locked or unavailable. Unlock it so the background worker can reuse your saved provider key.');
      } else if (raw.includes('PROVIDER_KEY_NOT')) {
        setGovError('A provider used by a role has no usable key yet. Add it in Settings › AI providers before starting background work.');
      } else {
        setGovError(raw);
      }
    } finally {
      setWorkerBusyAction(null);
    }
  };

  const handleControlWorker = async (action: 'pause' | 'resume' | 'stop') => {
    if (!projectId) return;
    setWorkerBusyAction(action);
    setGovError(null);
    setGovSuccess(null);
    try {
      await orchestratorApi.controlProjectWorker(projectId, action);
      setGovSuccess(
        action === 'pause'
          ? `Background work paused at a safe point; every checkpoint is kept. Chat with ${GUIDE} and ${ARCHITECT} stays available while AI access is active.`
          : action === 'resume'
          ? 'Background work resumed from its last checkpoint.'
          : `Background work stopped cleanly. Chat with ${GUIDE} and ${ARCHITECT} stays available while AI access is active.`
      );
      await Promise.all([loadProjectPolicy(projectId), onRefreshAll()]);
    } catch (err: unknown) {
      setGovError(err instanceof Error ? err.message : `Unable to ${action} background worker.`);
    } finally {
      setWorkerBusyAction(null);
    }
  };

  const effectiveStateRoot = stateRoot || '~/.local/state/deciplain';
  const pairCliCmd = `python3 -m integration.operator_cli device pair --state-root "${effectiveStateRoot}" --label "Debian KDE Workstation"`;

  const handleCompleteBrowserEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = enrollCode.trim();
    if (!trimmed) {
      setEnrollError('Paste the single-use enrollment code printed by `operator_cli device pair`.');
      return;
    }
    if (!isWebCryptoIdentityAvailable()) {
      setEnrollError('WebCrypto SubtleCrypto / IndexedDB is unavailable in this browser context.');
      return;
    }
    setEnrolling(true);
    setEnrollError(null);
    setGovError(null);
    setGovSuccess(null);

    let generatedKeyId: string | null = null;
    let targetDeviceId: string | null = null;
    try {
      const ch = await orchestratorApi.beginDeviceEnroll(trimmed);
      targetDeviceId = ch.device_id;
      const gen = await generateNonExtractableBrowserKey();
      generatedKeyId = gen.browserKeyId;

      await saveBrowserKeyRecord({
        slot: 'primary',
        browser_key_id: gen.browserKeyId,
        device_id: ch.device_id,
        origin: window.location.origin,
        created_at_iso: new Date().toISOString(),
        privateKey: gen.privateKey,
        publicKey: gen.publicKey,
      });

      const transcript = buildBrowserEnrollTranscript(
        ch.device_id,
        gen.browserKeyId,
        window.location.origin,
        ch.enroll_nonce_b64
      );
      const popSigB64 = await signBrowserTranscript(gen.privateKey, transcript);

      const done = await orchestratorApi.completeDeviceEnroll({
        challenge_id: ch.challenge_id,
        device_id: ch.device_id,
        browser_key_id: gen.browserKeyId,
        browser_public_key_spki_b64: gen.publicKeySpkiB64,
        pop_signature_b64: popSigB64,
      });
      setEnrollCode('');
      setEnrollModalOpen(false);
      setGovSuccess(
        `Browser profile enrolled for "${done.device.device_label}" (${done.device.device_id}). Future launches from the Deciplain launcher will authenticate automatically.`
      );
      await loadTrustedDevicesAndCreds();
    } catch (err: unknown) {
      // Idempotent lost-ACK recovery: NEVER delete the IndexedDB key if SQLite actually committed ACTIVE!
      let committedOnServer = false;
      if (targetDeviceId && generatedKeyId) {
        try {
          const st = await orchestratorApi.getDeviceEnrollStatus(targetDeviceId, generatedKeyId);
          committedOnServer = Boolean(st.committed_for_browser_key);
        } catch {
          committedOnServer = false;
        }
      }
      if (committedOnServer) {
        setEnrollCode('');
        setEnrollModalOpen(false);
        setGovSuccess('Enrollment committed on server (recovered after interrupted response).');
        await loadTrustedDevicesAndCreds();
      } else {
        if (generatedKeyId) {
          await deleteBrowserKeyRecord(generatedKeyId).catch(() => undefined);
        }
        if (err instanceof OrchestratorApiError) {
          setEnrollError(err.detail);
        } else if (err instanceof Error) {
          setEnrollError(err.message);
        } else {
          setEnrollError('Unable to enroll this browser profile.');
        }
      }
    } finally {
      setEnrolling(false);
    }
  };

  const renderTrustedDeviceCard = () => {
    const activeDevices = trustedDevices.filter((d) => d.status === 'ACTIVE');
    return (
      <section className="card" aria-labelledby="trusted-device-heading">
        <div className="card-header">
          <h2 id="trusted-device-heading" className="card-title">
            <Laptop size={16} color="var(--accent-blue)" aria-hidden="true" />
            <span>Trusted devices</span>
          </h2>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span className={`badge ${session?.auth_method === 'trusted_device' ? 'badge-green' : 'badge-slate'}`}>
              {session?.auth_method === 'trusted_device'
                ? `Trusted Device (${session.device_label || session.device_id})`
                : 'Manual Terminal Unlock'}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setEnrollError(null);
                setEnrollCode('');
                setEnrollModalOpen(true);
              }}
            >
              <KeyRound size={13} aria-hidden="true" />
              <span>Pair this browser</span>
            </button>
          </div>
        </div>

        <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '12px' }}>
          Pair this browser profile to sign in from the Deciplain launcher. Protected actions still require your confirmation.
        </p>

        {activeDevices.length === 0 ? (
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
            No trusted devices are enrolled yet.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Status</th>
                  <th>Expires</th>
                  <th>This Profile</th>
                </tr>
              </thead>
              <tbody>
                {activeDevices.map((d) => (
                  <tr key={d.device_id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{d.device_label}</div>
                      <div className="mono" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
                        {d.device_id}
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-green">{d.status}</span>
                    </td>
                    <td className="mono" style={{ fontSize: 'var(--fs-xs)' }}>
                      {d.expires_at_utc.slice(0, 10)}
                    </td>
                    <td>
                      {localBrowserKeyId && d.browser_key_id === localBrowserKeyId ? (
                        <span className="badge badge-blue">Bound here</span>
                      ) : (
                        <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>Other profile</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <details className="tech-details" style={{ marginTop: '10px' }}>
          <summary>
            <ChevronRight size={12} aria-hidden="true" />
            <span>Revoke a device or inspect pairing commands (CLI-only)</span>
          </summary>
          <div className="tech-details-body">
            <CopyableCommandBlock
              label="List paired devices"
              command={`python3 -m integration.operator_cli device list --state-root "${effectiveStateRoot}"`}
            />
            {activeDevices[0] && (
              <CopyableCommandBlock
                label={`Revoke ${activeDevices[0].device_id}`}
                command={`python3 -m integration.operator_cli device revoke --state-root "${effectiveStateRoot}" --device-id "${activeDevices[0].device_id}"`}
              />
            )}
          </div>
        </details>
      </section>
    );
  };

  const renderFloodgateVaultCard = () => usesFloodgate === false ? null : (
    <section className="card" aria-labelledby="floodgate-vault-heading">
      <div className="card-header">
        <h2 id="floodgate-vault-heading" className="card-title">
          <KeyRound size={16} color="var(--accent-green)" aria-hidden="true" />
          <span>Provider credentials</span>
        </h2>
        <span
          className={`badge ${
            credStatus?.floodgate_configured ? 'badge-green' : 'badge-amber'
          }`}
        >
          {credStatus?.source === 'kde_wallet'
            ? `Saved in ${keyringInText}`
            : credStatus?.source === 'environment'
            ? 'Loaded from environment'
            : 'Not configured'}
        </span>
      </div>
      <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '10px' }}>
        Save a FloodGate key in {keyringInText} for {ARCHITECT} and background work. This screen shows its status and keeps the stored value private.
      </p>
      <form
        onSubmit={handleSaveFloodgateKey}
        className="system-credentials-form"
      >
        <label htmlFor="system-floodgate-key">New FloodGate key</label>
        <input
          id="system-floodgate-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={
            credStatus?.source === 'kde_wallet'
              ? `Enter a new key to replace the key saved in ${keyringInText}...`
              : `Paste FloodGate API key (stored in ${keyringInText} only)...`
          }
          value={floodgateKeyInput}
          onChange={(e) => setFloodgateKeyInput(e.target.value)}
          disabled={savingCred}
          style={{ flex: 1, minWidth: '240px' }}
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={savingCred || !floodgateKeyInput.trim()}
        >
          <KeyRound size={13} aria-hidden="true" />
          <span>{savingCred ? 'Saving...' : `Save to ${keyringTitle}`}</span>
        </button>
        {credStatus?.source === 'kde_wallet' && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={savingCred}
            onClick={handleDeleteFloodgateKey}
          >
            <Trash2 size={13} aria-hidden="true" />
            <span>Remove</span>
          </button>
        )}
      </form>
    </section>
  );

  const renderEnrollModal = () => (
    <AccessibleModal
      open={enrollModalOpen}
      title="Pair This Browser Profile (One-Time Setup)"
      onClose={() => {
        if (!enrolling) {
          setEnrollModalOpen(false);
          setEnrollCode('');
          setEnrollError(null);
        }
      }}
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={enrolling}
            onClick={() => setEnrollModalOpen(false)}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="trusted-device-enroll-form"
            className="btn btn-primary"
            disabled={enrolling || !enrollCode.trim()}
          >
            <KeyRound size={14} aria-hidden="true" />
            <span>{enrolling ? 'Binding WebCrypto key...' : 'Complete Pairing'}</span>
          </button>
        </>
      }
    >
      <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
        Run the one-time terminal pairing command below, then paste its single-use 120-second code. This creates a non-extractable ECDSA P-256 key in this browser profile&apos;s IndexedDB and binds it to your Ed25519 device key in {keyringInText}.
      </p>

      <CopyableCommandBlock label="Step 1 — Start pairing in terminal" command={pairCliCmd} />

      <form
        id="trusted-device-enroll-form"
        onSubmit={handleCompleteBrowserEnrollment}
        style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
      >
        <label htmlFor="enroll-code-input" style={{ fontSize: 'var(--fs-xs)', fontWeight: 600 }}>
          Step 2 — Paste single-use enrollment code
        </label>
        <input
          id="enroll-code-input"
          type="password"
          autoComplete="off"
          spellCheck={false}
          className="mono"
          placeholder="pair_..."
          value={enrollCode}
          onChange={(e) => setEnrollCode(e.target.value)}
          disabled={enrolling}
        />
        {enrollError && (
          <div className="banner banner-danger" role="alert">
            <span className="break-anywhere">{enrollError}</span>
          </div>
        )}
      </form>
    </AccessibleModal>
  );

  const keyPathForCmd = operatorKeyPath || `${stateRoot || '~/.local/state/deciplain'}/operator.key`;
  const triggerHoldProofCmd = projectId
    ? [
        'python3 -m integration.operator_cli \\',
        `  --operator-key-path "${keyPathForCmd}" \\`,
        '  auth proof \\',
        '  --action trigger_global_human_rejection \\',
        `  --target-id "${projectId}" \\`,
        `  --actor "${ownerActor || 'local_owner'}"`,
      ].join('\n')
    : '';

  const workerCliCmd =
    projectId && worker?.state_dir
      ? `python3 -m integration.operator_cli --state-dir "${worker.state_dir}" --operator-key-path "${keyPathForCmd}" service pause --actor "${ownerActor || 'local_owner'}"`
      : '';

  const handleTriggerHold = async () => {
    if (!projectId || !triggerStatement.trim()) return;
    setSubmitting(true);
    setGovError(null);
    setGovSuccess(null);
    try {
      let proof: OperatorProofPayload | null = null;
      let stepUp: StepUpAssertionPayload | null = null;
      if (proofJson.trim()) {
        try {
          proof = JSON.parse(proofJson.trim()) as OperatorProofPayload;
        } catch {
          setGovError('The pasted proof is not valid JSON. Leave it blank for one-click in-app confirmation, or paste exact CLI JSON.');
          setSubmitting(false);
          return;
        }
      } else {
        stepUp = await orchestratorApi.createSignedStepUpAssertion(
          'trigger_global_human_rejection',
          projectId
        );
      }
      const res = await orchestratorApi.triggerGlobalHold(projectId, triggerStatement.trim(), proof, stepUp);
      setTriggerStatement('');
      setProofJson('');
      setTriggerModalOpen(false);
      setGovSuccess(
        res.hold.status === 'HOLD_REQUESTED'
          ? `Stopping (${res.hold.hold_id}). Verified files are still being written, so the stop is not confirmed yet.`
          : `Project-wide hold activated (${res.hold.hold_id}).`
      );
      await Promise.all([loadProjectPolicy(projectId), onRefreshAll()]);
    } catch (err: unknown) {
      if (err instanceof OrchestratorApiError) {
        setGovError(`Authorization rejected (HTTP ${err.status}): ${err.detail}`);
      } else {
        setGovError(err instanceof Error ? err.message : 'Unable to activate project-wide hold.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const openHoldDialog = () => {
    setProofJson('');
    setGovError(null);
    setTriggerModalOpen(true);
  };

  const renderRevokeModal = () => (
    <AccessibleModal
      open={revokeConfirmPolicyId !== null}
      title="Revoke AI access?"
      onClose={() => {
        if (!policyBusy) setRevokeConfirmPolicyId(null);
      }}
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={policyBusy}
            onClick={() => setRevokeConfirmPolicyId(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={policyBusy}
            onClick={() => {
              if (revokeConfirmPolicyId) {
                void handlePolicyStatusChange(revokeConfirmPolicyId, 'revoke');
              }
            }}
            data-testid="confirm-revoke-policy-btn"
          >
            <XCircle size={14} aria-hidden="true" />
            <span>{policyBusy ? 'Revoking…' : 'Revoke AI access'}</span>
          </button>
        </>
      }
    >
      <div className="banner banner-danger" role="alert">
        <span>
          Revoking immediately stops <strong>all</strong> paid AI calls for this project — background work and chat with
          {GUIDE} and {ARCHITECT}.
        </span>
      </div>
      <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
        These permissions cannot be reactivated afterwards. To allow AI calls again you save new permissions, which needs
        your confirmation on this device. Spending records, reconciliation and history are kept either way.
      </p>
      <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', lineHeight: 1.5 }}>
        To stop AI calls temporarily instead, use <strong>Suspend AI access</strong>. To stop only background work, use
        <strong> Pause</strong> or <strong>Stop</strong> under Background work.
      </p>
    </AccessibleModal>
  );

  if (!projectId) {
    return (
      <div className="page-container system-controls">
        <header className="system-controls-heading">
          <h1>Settings</h1>
          <p>Manage this browser’s access and provider credentials. Open a project to manage its permissions and background work.</p>
        </header>
        {govError && (
          <div className="banner banner-danger" role="alert">
            <span className="break-anywhere">{govError}</span>
          </div>
        )}
        {govSuccess && (
          <div className="banner banner-success" role="status">
            <span className="break-anywhere">{govSuccess}</span>
          </div>
        )}
        {freeze && freeze.archive_present !== false && <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <h2 className="card-title">
            <ShieldCheck size={16} color="var(--accent-green)" aria-hidden="true" />
            <span>System integrity</span>
          </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: 'var(--fs-sm)' }}>
              <span className={`badge ${freeze.ok ? 'badge-green' : 'badge-red'}`}>
                {freeze.ok ? 'Canonical freeze verified (0 diffs)' : 'Freeze check failed'}
              </span>
              <span style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-xs)' }}>
                {freeze.repo_artifacts_checked} repo · {freeze.historical_dbs_checked} DBs · {freeze.challenge_files_checked} challenges
              </span>
            </div>
        </section>}
        {renderTrustedDeviceCard()}
        {renderFloodgateVaultCard()}
        {renderRevokeModal()}

      {renderEnrollModal()}
      </div>
    );
  }

  const luna = routing?.frozen_routing.luna;
  const sol = routing?.frozen_routing.sol;
  const liveAvail = routing?.live_availability;

  const activeHoldRecord = holds.find((h) => h.status !== 'AUTHORIZED_TO_RESUME') || null;
  const workView = describeBackgroundWork(worker, activeHoldRecord);
  const accessView = describeAiAccess(policyData?.latest_policy?.status);
  const workerBadge = { text: workView.label, cls: TONE_BADGE[workView.tone] };
  const providerBalance = routing?.live_availability?.provider_balance ?? null;
  const balanceMicro =
    providerBalance && providerBalance.status === 'AVAILABLE' && typeof providerBalance.available_micro_usd === 'number'
      ? providerBalance.available_micro_usd
      : null;

  const auditAttentionCount =
    holds.filter((h) => h.status !== 'AUTHORIZED_TO_RESUME').length +
    (liabilities?.unresolved_liability_count ?? 0) +
    (incidents?.model_incidents.length ?? 0);

  return (
    <div className="page-container system-controls">
      <header className="system-controls-heading" data-testid="governance-orientation-banner">
        <h1>Project controls</h1>
        <p>{projectLabel || projectId}</p>
      </header>

      <div className="system-control-nav" role="group" aria-label="Control sections">
        <button type="button" aria-pressed={govSection === 'execution'} onClick={() => setGovSection('execution')} data-testid="gov-tab-daily">Background work</button>
        <button ref={budgetTabRef} type="button" aria-pressed={govSection === 'budget'} onClick={() => setGovSection('budget')} data-testid="gov-tab-budget">AI access &amp; spending</button>
        <button type="button" aria-pressed={govSection === 'audit'} onClick={() => setGovSection('audit')} data-testid="gov-tab-audit">
          Diagnostics
          {auditAttentionCount > 0 && <span className="system-attention-count" aria-label={`${auditAttentionCount} records need attention`}>{auditAttentionCount}</span>}
        </button>
      </div>

      {govError && (
        <div className="banner banner-danger" role="alert">
          <span className="break-anywhere">{govError}</span>
        </div>
      )}
      {govSuccess && (
        <div className="banner banner-success" role="status">
          <span className="break-anywhere">{govSuccess}</span>
        </div>
      )}

      {govSection === 'budget' && (
        <section className="card" aria-labelledby="project-policy-heading" data-testid="project-policy-card">
          <div className="card-header">
            <h2 id="project-policy-heading" className="card-title">
              <Shield size={16} color="var(--accent-primary)" aria-hidden="true" />
              <span>AI access &amp; permissions</span>
            </h2>
            <span
              className={`badge ${TONE_BADGE[accessView.tone]}`}
              title={policyData?.latest_policy ? undefined : 'Standing defaults apply until you save custom permissions.'}
            >
              {accessView.label}
            </span>
          </div>

          {policyData?.contract_drifted && (
            <div className="banner banner-danger" role="alert" style={{ marginBottom: '10px', fontSize: 'var(--fs-xs)' }}>
              <span>Workspace verification contract changed since permissions were last signed. Review and save permissions to re-bind the updated contract.</span>
            </div>
          )}

          {(() => {
            const activeOrPausedPol =
              policyData?.active_policy ||
              (policyData?.latest_policy?.status === 'PAUSED' ? policyData.latest_policy : null);
            const isPaused = activeOrPausedPol?.status === 'PAUSED';
            const spentMicro = policyData?.usage.effective_liability_micro_usd ?? 0;
            const totalCalls = policyData?.usage.cumulative_dispatches ?? 0;
            const unresCount = liabilities?.unresolved_liability_count ?? 0;
            return (
              <div className="system-budget">
                <p className="system-control-note">
                  What {GUIDE} and {ARCHITECT} may do in <strong>{projectLabel || projectId}</strong>. Permissions do not expire. {SPENDING_POLICY_NOTE}
                </p>

                <dl className="system-budget-limits">
                  <div>
                    <dt>AI access</dt>
                    <dd>{accessView.state === 'active' ? 'Active (no expiry)' : accessView.state === 'suspended' ? 'Suspended' : 'Revoked'}</dd>
                  </div>
                  <div>
                    <dt>Workspace</dt>
                    <dd>{isReadOnlyWs ? 'Read-only' : 'Scoped writes'}</dd>
                  </div>
                  <div>
                    <dt>Spent on this project</dt>
                    <dd>
                      {formatUsd(spentMicro, { precise: true })} · {totalCalls} paid {totalCalls === 1 ? 'call' : 'calls'}
                    </dd>
                  </div>
                  <div>
                    <dt>Provider balance</dt>
                    <dd title="From local preflight evidence; refreshed by a free metadata check, never a paid call.">
                      {balanceMicro != null
                        ? `${formatUsd(balanceMicro, { precise: true })} · ${formatSnapshotAge(providerBalance?.observed_at_utc)}`
                        : 'Not checked yet'}
                    </dd>
                  </div>
                </dl>

                {unresCount > 0 && (
                  <div className="banner banner-danger" role="alert" style={{ fontSize: 'var(--fs-xs)', padding: '7px 10px' }}>
                    <span>
                      {unresCount === 1
                        ? 'One charge is not yet confirmed by the provider. It stays on record until it is reconciled.'
                        : `${unresCount} charges are not yet confirmed by the provider. They stay on record until reconciled.`}
                    </span>
                  </div>
                )}

                {activeOrPausedPol && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                      Suspending or revoking AI access stops paid AI calls for this project immediately, <strong>including chat</strong>. It is different from pausing background work, which leaves chat available. Spending records are never affected.
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {isPaused ? (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={policyBusy}
                          onClick={() => handlePolicyStatusChange(activeOrPausedPol.policy_id, 'resume')}
                        >
                          <Play size={13} aria-hidden="true" />
                          <span>{policyBusy ? 'Restoring…' : 'Restore AI access'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-amber btn-sm"
                          disabled={policyBusy}
                          title="Temporarily stop all paid AI calls for this project, including chat."
                          onClick={() => handlePolicyStatusChange(activeOrPausedPol.policy_id, 'pause')}
                        >
                          <Pause size={13} aria-hidden="true" />
                          <span>Suspend AI access</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={policyBusy}
                        onClick={() => setRevokeConfirmPolicyId(activeOrPausedPol.policy_id)}
                        data-testid="revoke-policy-btn"
                      >
                        <XCircle size={13} aria-hidden="true" />
                        <span>Revoke AI access…</span>
                      </button>
                    </div>
                  </div>
                )}

                <form
                  onSubmit={handleCreateProjectPolicy}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    paddingTop: '6px',
                  }}
                >
                  <div style={{ fontSize: 'var(--fs-sm)', fontWeight: 600, color: 'var(--text-primary)' }}>
                    What {GUIDE} and {ARCHITECT} may do
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', fontSize: 'var(--fs-xs)' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <input type="checkbox" checked={actConversation} onChange={(e) => setActConversation(e.target.checked)} disabled={policyBusy} />
                      <span>Conversation</span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <input type="checkbox" checked={actPlan} onChange={(e) => setActPlan(e.target.checked)} disabled={policyBusy} />
                      <span>Plan &amp; Replan</span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <input type="checkbox" checked={actReview} onChange={(e) => setActReview(e.target.checked)} disabled={policyBusy} />
                      <span>Read-Only Review</span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', opacity: writesDisallowed ? 0.5 : 1 }}>
                      <input type="checkbox" checked={!writesDisallowed && actExecute} onChange={(e) => setActExecute(e.target.checked)} disabled={policyBusy || writesDisallowed} />
                      <span>Scoped Writes</span>
                    </label>
                    {!writesDisallowed && (
                      <>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <input type="checkbox" checked={agentCodex} onChange={(e) => setAgentCodex(e.target.checked)} disabled={policyBusy} />
                          <span>Codex</span>
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <input type="checkbox" checked={agentClaude} onChange={(e) => setAgentClaude(e.target.checked)} disabled={policyBusy} />
                          <span>Claude Code</span>
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <input type="checkbox" checked={agentAgy} onChange={(e) => setAgentAgy(e.target.checked)} disabled={policyBusy} />
                          <span>Antigravity</span>
                        </label>
                      </>
                    )}
                  </div>

                  {writesDisallowed ? (
                    <div
                      style={{
                        padding: '9px 11px',
                        borderRadius: '6px',
                        background: 'var(--bg-inset)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '7px',
                        fontSize: 'var(--fs-xs)',
                        color: 'var(--text-secondary)',
                        lineHeight: 1.45,
                      }}
                    >
                      <div>
                        {isCanonicalSystemRepo
                          ? 'Canonical System repository — writes and coding agents are permanently disabled.'
                          : isReadOnlyWs
                          ? 'This workspace is currently read-only: write execution and coding agents stay disabled until you explicitly opt into scoped writes.'
                          : 'No verification_contract.json found in this folder: read-only conversation and planning are permitted, while file edits and coding agents stay blocked until a scoped contract exists.'}
                      </div>
                      {!isCanonicalSystemRepo && (
                        <div>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={wsAccessBusy}
                            onClick={() => {
                              setWsAccessError(null);
                              setWsCreateContract(!hasScopedContract);
                              setWsAccessModalOpen(true);
                            }}
                            data-testid="open-scoped-writes-modal-btn"
                          >
                            <Lock size={13} aria-hidden="true" />
                            <span>Enable Scoped Writes...</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    !isCanonicalSystemRepo && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
                        <span>Scoped writes enabled for this non-canonical workspace.</span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={wsAccessBusy}
                          onClick={handleReturnToReadOnly}
                          data-testid="return-read-only-btn"
                        >
                          <Lock size={12} aria-hidden="true" />
                          <span>{wsAccessBusy ? 'Updating...' : 'Return to Read-Only'}</span>
                        </button>
                      </div>
                    )
                  )}

                  <div>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={policyBusy}>
                      <ShieldCheck size={14} aria-hidden="true" />
                      <span>
                        {policyBusy
                          ? 'Saving…'
                          : policyData?.latest_policy?.status === 'REVOKED'
                          ? 'Save new permissions'
                          : 'Save permissions'}
                      </span>
                    </button>
                  </div>
                </form>
              </div>
            );
          })()}
        </section>
      )}

      {govSection === 'execution' && (
        <>
        <section className="card" aria-labelledby="worker-heading" data-testid="background-worker-card">
          <div className="card-header">
            <h2 id="worker-heading" className="card-title">
              <Terminal size={16} color="var(--accent-primary)" aria-hidden="true" />
              <span>Background work</span>
            </h2>
            <span className={`badge ${workerBadge.cls}`}>{workerBadge.text}</span>
          </div>
          <p className="system-control-note">
            {workView.detail} Pausing or stopping background work never blocks chat with {GUIDE} and {ARCHITECT}; only suspending or revoking AI access does.
          </p>
          {!hasScopedContract && (
            <div className="banner banner-info" style={{ marginBottom: '10px', fontSize: 'var(--fs-xs)' }}>
              <span>
                No <span className="mono">verification_contract.json</span> in this folder: the worker can run read-only inspection and planning only; file modifications and external coding agents stay blocked.
              </span>
            </div>
          )}
          {policyData?.active_policy &&
            !(policyData.active_policy.approved_actions || []).some((a) =>
              ['plan', 'plan_correction', 'oneshot', 'correction', 'sol_review', 'post_execution_eval', 'replan_after_global_rejection'].includes(
                String(a).toLowerCase()
              )
            ) && (
              <div className="banner banner-warn" style={{ marginBottom: '10px', fontSize: 'var(--fs-xs)' }} data-testid="conversation-only-worker-notice">
                <span>
                  Your permissions allow <strong>chat only</strong> — chat with {GUIDE} and {ARCHITECT} does not need background work. Allow <strong>Plan &amp; Replan</strong> under AI access &amp; permissions to run tasks in the background.
                </span>
              </div>
            )}
          {credStatus && (credStatus.provider_ready === undefined ? !credStatus.floodgate_configured : !credStatus.provider_ready) && (
            <div className="banner banner-warn" style={{ marginBottom: '10px', fontSize: 'var(--fs-xs)' }}>
              <span>
                {(credStatus.provider_reason ?? (credStatus.source === 'keyring_unavailable' ? 'KEYRING_UNAVAILABLE' : 'FLOODGATE_KEY_NOT_CONFIGURED')) === 'KEYRING_UNAVAILABLE'
                  ? 'The system keyring is locked or unavailable. Unlock it to reuse your saved provider key.'
                  : credStatus.provider_reason === 'NO_MODEL_CONFIGURED'
                  ? `No model is connected yet. Connect one for ${GUIDE} and ${ARCHITECT} in Settings › AI providers before starting background work.`
                  : (credStatus.provider_reason ?? 'FLOODGATE_KEY_NOT_CONFIGURED') === 'FLOODGATE_KEY_NOT_CONFIGURED'
                  ? `FloodGate API key is not configured yet. Save it once in ${keyringInText} under Diagnostics before starting background work.`
                  : 'A provider used by a role has no usable key yet. Add it in Settings › AI providers before starting background work.'}
              </span>
            </div>
          )}
          <dl className="system-worker-state">
            <div><dt>Background service</dt><dd>{worker?.service_running ? 'Running' : 'Not running'}</dd></div>
            <div><dt>Waiting handoffs</dt><dd>{worker?.pending_handoffs.length ?? 0}</dd></div>
            <div>
              <dt>AI access</dt>
              <dd>{accessView.state === 'active' ? 'Active' : accessView.state === 'suspended' ? 'Suspended' : 'Revoked'}</dd>
            </div>
          </dl>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
            {!worker?.service_running ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={
                  workerBusy ||
                  policyData?.latest_policy?.status === 'REVOKED' ||
                  policyData?.latest_policy?.status === 'PAUSED' ||
                  (Boolean(policyData?.active_policy) &&
                    !(policyData?.active_policy?.approved_actions || []).some((a) =>
                      ['plan', 'plan_correction', 'oneshot', 'correction', 'sol_review', 'post_execution_eval', 'replan_after_global_rejection'].includes(
                        String(a).toLowerCase()
                      )
                    ))
                }
                onClick={handleStartWorker}
              >
                <Play size={13} aria-hidden="true" />
                <span>{workerBusyAction === 'start' ? 'Starting…' : 'Start background work'}</span>
              </button>
            ) : worker?.operator_run_state === 'PAUSED' ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={workerBusy}
                onClick={() => handleControlWorker('resume')}
              >
                <Play size={13} aria-hidden="true" />
                <span>{workerBusyAction === 'resume' ? 'Resuming…' : 'Resume'}</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={workerBusy}
                onClick={() => handleControlWorker('pause')}
              >
                <Pause size={13} aria-hidden="true" />
                <span>{workerBusyAction === 'pause' ? 'Pausing…' : 'Pause'}</span>
              </button>
            )}
            {worker?.service_running && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={workerBusy}
                onClick={() => handleControlWorker('stop')}
              >
                <Square size={12} aria-hidden="true" />
                <span>{workerBusyAction === 'stop' ? 'Stopping…' : 'Stop'}</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setGovSection('budget');
                budgetTabRef.current?.focus();
              }}
            >
              AI access &amp; permissions
            </button>
          </div>
          {workerCliCmd && (
            <details className="tech-details">
              <summary>
                <ChevronRight size={12} aria-hidden="true" />
                <span>Terminal command and worker state</span>
              </summary>
              <div className="tech-details-body">
                <p>Worker state: <code>{worker?.operator_run_state || 'Unavailable'}</code></p>
                <CopyableCommandBlock label="Example: pause local worker via CLI" command={workerCliCmd} />
              </div>
            </details>
          )}
        </section>
        <details className="tech-details" data-testid="control-semantics-strip">
          <summary><ChevronRight size={13} aria-hidden="true" /> What each control does</summary>
          <dl className="tech-details-body system-control-semantics">
            <div><dt>Stop generation</dt><dd>Cancels only the reply being written in chat. Background work continues.</dd></div>
            <div><dt>Pause (background work)</dt><dd>Stops new background work at the next safe point and keeps every checkpoint. Chat stays available. Resume continues from the checkpoint.</dd></div>
            <div><dt>Stop (background work)</dt><dd>Shuts the background worker down cleanly. Chat stays available. Start begins again from saved state.</dd></div>
            <div><dt>Put project on hold</dt><dd>Stops scheduling new work across the project until you release it, so {ARCHITECT} can re-plan. Only you can release it.</dd></div>
            <div><dt>Suspend AI access</dt><dd>Temporarily stops every paid AI call for this project, <strong>including chat</strong>, until you restore it.</dd></div>
            <div><dt>Revoke AI access</dt><dd>Permanently ends these permissions and stops every paid AI call, including chat. Saving new permissions is required to continue.</dd></div>
          </dl>
        </details>
        <section className="card system-hold-row" aria-labelledby="system-hold-heading">
          <div>
            <h2 id="system-hold-heading" className="card-title">Project hold</h2>
            <p>
              {activeHoldRecord?.status === 'HOLD_REQUESTED'
                ? 'The project is stopping. No new work starts; the stop is confirmed once the current file write has finished.'
                : activeHoldRecord
                ? `The project is on hold. Release it from the chat once you have reviewed ${ARCHITECT}’s revised plan.`
                : `Stops scheduling new work across the whole project so ${ARCHITECT} can re-plan. Chat stays available; only you can release it.`}
            </p>
          </div>
          {!activeHoldRecord && (
            <button type="button" className="btn btn-danger btn-sm" onClick={openHoldDialog}>Put project on hold…</button>
          )}
        </section>
        </>
      )}

      {govSection === 'audit' && (
        <div className="system-control-audit">
          {renderTrustedDeviceCard()}
          {renderFloodgateVaultCard()}
          {/* 1. Unified 4-Column Runtime Diagnostics Strip (3 columns without a benchmark archive) */}
          <div className={freeze?.archive_present === false ? 'summary-strip summary-strip-3' : 'summary-strip'}>
            {freeze?.archive_present !== false && (
            <div className="summary-cell">
              <div className="section-label">Canonical Freeze</div>
              <div style={{ marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                {freeze?.ok ? (
                  <CheckCircle2 size={15} color="var(--accent-green)" aria-hidden="true" />
                ) : (
                  <XCircle size={15} color="var(--accent-red)" aria-hidden="true" />
                )}
                <strong style={{ fontSize: 'var(--fs-body-sm)' }}>
                  {freeze ? (freeze.ok ? 'Verified (0 diffs)' : 'Mismatch') : 'Checking...'}
                </strong>
              </div>
              {freeze && (
                <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
                  {freeze.repo_artifacts_checked} repo · {freeze.historical_dbs_checked} DBs · {freeze.challenge_files_checked} challenges
                </div>
              )}
            </div>
            )}

            <div className="summary-cell">
              <div className="section-label">Live Reachability</div>
              <div style={{ marginTop: '4px' }}>
                <span
                  className={`badge ${
                    liveAvail?.live_availability_status === 'VERIFIED_LOCAL_PREFLIGHT_FRESH'
                      ? 'badge-green'
                      : 'badge-amber'
                  }`}
                >
                  {liveAvail?.live_availability_status === 'VERIFIED_LOCAL_PREFLIGHT_FRESH'
                    ? 'Fresh validation'
                    : liveAvail?.live_availability_status === 'CACHED_NEGATIVE_REQUIRES_REFRESH'
                    ? 'Cached negative (will refresh)'
                    : liveAvail?.live_availability_status === 'STALE'
                    ? 'Stale cache (will refresh)'
                    : 'Not yet checked'}
                </span>
              </div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
                Separate from frozen quality ranking.
              </div>
            </div>

            <div className="summary-cell">
              <div className="section-label">Spending</div>
              <div className="mono" style={{ fontSize: 'var(--fs-body)', fontWeight: 650, color: 'var(--text-primary)', marginTop: '3px' }}>
                {formatUsd(liabilities?.effective_liability_micro_usd ?? 0, { precise: true })}
              </div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
                {liabilities?.project_cumulative_dispatches ?? 0} paid calls · {liabilities?.unresolved_liability_count ?? 0} unconfirmed
                {balanceMicro != null ? ` · ${formatUsd(balanceMicro)} balance` : ''}
              </div>
            </div>

            <div className="summary-cell">
              <div className="section-label">Background work</div>
              <div style={{ marginTop: '4px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <span className={`badge ${workerBadge.cls}`}>{workerBadge.text}</span>
              </div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
                Owner run setting: <span className="mono">{worker?.operator_run_state || '—'}</span>
              </div>
            </div>
          </div>


      {/* 2. Authorization Boundaries & Selective Human Intervention */}
      <section aria-labelledby="auth-tiers-heading" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
          <h2 id="auth-tiers-heading" className="section-heading">
            <Lock size={15} color="var(--accent-primary)" aria-hidden="true" />
            <span>Authorization Boundaries — {projectLabel || projectId}</span>
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              loadProjectPolicy(projectId);
              loadTrustedDevicesAndCreds();
              onRefreshAll();
            }}
          >
            <RefreshCw size={13} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
        <div className="summary-strip" style={{ fontSize: 'var(--fs-xs)' }}>
          <div className="summary-cell">
            <strong style={{ color: 'var(--text-primary)' }}>Ordinary Local Actions</strong>
            <span style={{ color: 'var(--text-muted)', lineHeight: 1.48 }}>
              Viewing projects, opening folders read-only, chatting, and answering clarification questions work immediately without extra ceremony.
            </span>
          </div>
          <div className="summary-cell">
            <strong style={{ color: 'var(--accent-amber-ink)' }}>Selective Owner Decisions</strong>
            <span style={{ color: 'var(--text-muted)', lineHeight: 1.48 }}>
              Only mandatory gated tasks ask for your explicit in-app confirmation (never auto-approved; models cannot self-approve).
            </span>
          </div>
          <div className="summary-cell">
            <strong style={{ color: 'var(--accent-red-ink)' }}>Global Rejection Holds</strong>
            <span style={{ color: 'var(--text-muted)', lineHeight: 1.48 }}>
              Trigger or release a project-wide hold directly in-app with single-use confirmation bound to the exact hold and plan hash.
            </span>
          </div>
          <div className="summary-cell">
            <strong style={{ color: 'var(--accent-ink)' }}>Permissions &amp; background work</strong>
            <span style={{ color: 'var(--text-muted)', lineHeight: 1.48 }}>
              Your permissions decide what {GUIDE} and {ARCHITECT} may do and where. There are no local spending caps; every paid call is recorded and reconciled.
            </span>
          </div>
        </div>
      </section>

      {/* 3. Derived Internal Authorization Grants (Collapsible Technical Audit View) */}
      <details className="tech-details">
        <summary>
          <ChevronRight size={13} aria-hidden="true" />
          <span>Developer Audit: Derived Internal Grants (auto-synced from Permissions)</span>
        </summary>
        <div className="tech-details-body" style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px' }}>
          <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)', lineHeight: 1.48 }}>
            Internal revision-bound sub-grants are derived automatically from your standing project permissions while preserving project isolation and read-only / contract boundaries.
          </p>
          <div style={{ fontSize: 'var(--fs-xs)', display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
            <div>
              Workflow grant: <span className="mono">{grants?.active_workflow_grant ? String(grants.active_workflow_grant.grant_id) : 'None (disabled)'}</span>
            </div>
            <div>
              Conversation grant: <span className="mono">{grants?.active_conversation_grant ? String(grants.active_conversation_grant.grant_id) : 'None (disabled)'}</span>
            </div>
            <div>
              External agent grants: <span className="mono">{grants?.external_agent_authorizations.length ?? 0}</span>
            </div>
          </div>
        </div>
      </details>

      {/* 4. Frozen Model Selection vs Runtime Availability */}
      <div className="grid-2">
        <section className="card" aria-labelledby="frozen-routing-heading">
          <div className="card-header">
            <h2 id="frozen-routing-heading" className="card-title">
              <Cpu size={16} color="var(--accent-purple)" aria-hidden="true" />
              <span>Frozen Model Selection</span>
            </h2>
            <span className="badge badge-slate">
              Paid benchmark: {routing?.paid_benchmark_dispatch_allowed ? 'Allowed' : 'Disabled'}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: 'var(--fs-xs)' }}>
            <div style={{ padding: '10px 12px', background: 'var(--bg-inset)', borderRadius: '7px', border: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span className="badge badge-amber">{ARCHITECT} · Engineering Intelligence</span>
                <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>No enabled fallback</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}>
                <span>Primary: <strong className="mono">{sol?.primary.model_id || 'glm-5.4'}</strong> (Provisional)</span>
                <span className="badge badge-green">Enabled</span>
              </div>
              {sol?.conditional_fallback && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', gap: '8px', flexWrap: 'wrap' }}>
                  <span>Candidate: <strong className="mono">{sol.conditional_fallback.model_id}</strong></span>
                  <span className="badge badge-red">Disabled (never dispatched)</span>
                </div>
              )}
            </div>

            <div style={{ padding: '10px 12px', background: 'var(--bg-inset)', borderRadius: '7px', border: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span className="badge badge-purple">{GUIDE} · Conversation &amp; Coordination</span>
                <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>Primary + Fallback</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}>
                <span>Primary: <strong className="mono">{luna?.primary.model_id || 'deepseek-v4.1-flash'}</strong></span>
                <span className="badge badge-green">Enabled</span>
              </div>
              {luna?.fallback && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}>
                  <span>Fallback: <strong className="mono">{luna.fallback.model_id}</strong></span>
                  <span className="badge badge-blue">Fallback</span>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby="r3-availability-heading">
          <div className="card-header">
            <h2 id="r3-availability-heading" className="card-title">
              <Activity size={16} color="var(--accent-primary)" aria-hidden="true" />
              <span>Runtime Availability &amp; R3 Policy</span>
            </h2>
          </div>

          <div className="banner banner-info" style={{ marginBottom: '10px', fontSize: 'var(--fs-xs)' }}>
            <span>{liveAvail?.note || 'No fresh signed local preflight evidence loaded; live reachability is unknown.'}</span>
          </div>

          {!routing || routing.persisted_route_states.length === 0 ? (
            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
              No R3 availability failures recorded for this workspace (0 of 3 consecutive failures).
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: 'var(--fs-xs)' }}>
              {routing.persisted_route_states.map((rs) => (
                <div key={`${rs.role}:${rs.model_id}`} style={{ padding: '8px 10px', background: 'var(--bg-inset)', borderRadius: '6px', display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                  <span className="mono">{rs.role}: {rs.model_id}</span>
                  <span>
                    <span className={`badge ${rs.availability_status === 'AVAILABLE' ? 'badge-green' : 'badge-amber'}`}>
                      {rs.availability_status}
                    </span>{' '}
                    ({rs.consecutive_recoverable_failures}/3)
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 5. Holds, Decisions, Incidents & Financial Ledger */}
      <section className="card" aria-labelledby="holds-heading">
        <div className="card-header">
          <h2 id="holds-heading" className="card-title">
            <ShieldAlert size={16} color="var(--accent-red)" aria-hidden="true" />
            <span>Global Holds ({holds.length}) &amp; Owner Decisions ({decisions.length})</span>
          </h2>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={openHoldDialog}
          >
            <KeyRound size={13} aria-hidden="true" />
            <span>Put project on hold…</span>
          </button>
        </div>

        <div className="grid-2">
          <div>
            <div className="section-label" style={{ marginBottom: '6px' }}>Global Rejection Holds</div>
            {holds.length === 0 ? (
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>No project holds recorded.</div>
            ) : (
              holds.map((h) => (
                <div key={h.hold_id} style={{ padding: '9px 11px', background: 'var(--bg-inset)', borderRadius: '6px', marginBottom: '8px', fontSize: 'var(--fs-xs)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
                    <span className="mono" style={{ fontWeight: 600 }}>{h.hold_id}</span>
                    <span className={`badge ${h.status === 'AUTHORIZED_TO_RESUME' ? 'badge-green' : 'badge-red'}`}>{h.status}</span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)', marginTop: '4px' }}>{h.trigger_statement}</div>
                </div>
              ))
            )}
          </div>

          <div>
            <div className="section-label" style={{ marginBottom: '6px' }}>Recorded Decisions</div>
            {decisions.length === 0 ? (
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>No owner decisions recorded yet.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Status</th>
                      <th>Proposal match</th>
                    </tr>
                  </thead>
                  <tbody>
                    {decisions.map((d) => (
                      <tr key={d.decision_id}>
                        <td className="mono">{d.task_id}</td>
                        <td>
                          <span className={`badge ${d.status === 'APPROVED' ? 'badge-green' : d.status === 'PENDING' ? 'badge-amber' : 'badge-red'}`}>
                            {d.status}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${d.binding_currently_valid ? 'badge-green' : 'badge-red'}`}>
                            {d.binding_currently_valid ? 'Matches' : 'Changed'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="grid-2">
        <section className="card" aria-labelledby="incidents-heading">
          <div className="card-header">
            <h2 id="incidents-heading" className="card-title">
              <AlertOctagon size={16} color="var(--accent-amber)" aria-hidden="true" />
              <span>Incidents &amp; Alerts</span>
            </h2>
          </div>
          {!incidents || (incidents.model_incidents.length === 0 && incidents.operator_alerts.length === 0) ? (
            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>No provider incidents or alerts recorded.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: 'var(--fs-xs)' }}>
              {incidents.model_incidents.map((inc, idx) => (
                <div key={String(inc.incident_id || idx)} style={{ padding: '8px 10px', background: 'var(--bg-inset)', borderRadius: '6px' }}>
                  <div className="mono" style={{ fontWeight: 600 }}>{String(inc.role)} / {String(inc.model_id)} — {String(inc.status)}</div>
                </div>
              ))}
              {incidents.operator_alerts.slice(-6).map((al, idx) => (
                <div key={String(al.alert_id || idx)} style={{ padding: '8px 10px', background: 'var(--bg-inset)', borderRadius: '6px' }}>
                  <div style={{ fontWeight: 600 }}>{String(al.alert_code)}</div>
                  <div style={{ color: 'var(--text-secondary)', marginTop: '2px' }}>{String(al.summary || '')}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card" aria-labelledby="liabilities-heading">
          <div className="card-header">
            <h2 id="liabilities-heading" className="card-title">
              <DollarSign size={16} color="var(--accent-green)" aria-hidden="true" />
              <span>Financial Ledger</span>
            </h2>
          </div>

          <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', marginBottom: '10px', lineHeight: 1.45 }}>
            Reservations and charges for this project.
          </p>

          {!liabilities || liabilities.external_outcomes.length === 0 ? (
            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)' }}>
              Zero external spending recorded ($0.000000).
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>Status</th>
                    <th>Reserved</th>
                    <th>Billed</th>
                  </tr>
                </thead>
                <tbody>
                  {liabilities.external_outcomes.map((o) => (
                    <tr key={o.outcome_id}>
                      <td className="mono">{o.model_id}</td>
                      <td>
                        <span className={`badge ${o.outcome_status === 'UNRESOLVED_LIABILITY' ? 'badge-amber' : 'badge-green'}`}>
                          {o.outcome_status}
                        </span>
                      </td>
                      <td className="mono">{formatMicroUsd(o.reserved_micro_usd)}</td>
                      <td className="mono">{formatMicroUsd(o.actual_billed_micro_usd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
        </div>
      )}

      {/* Trigger Global Hold Modal (Preserved CLI OperatorAuthProof Boundary) */}
      <AccessibleModal
        open={triggerModalOpen}
        title={`Put ${projectLabel || 'project'} on hold`}
        onClose={() => {
          setTriggerModalOpen(false);
          setProofJson('');
        }}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setTriggerModalOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={submitting || !triggerStatement.trim()}
              onClick={handleTriggerHold}
            >
              <ShieldAlert size={14} aria-hidden="true" />
              <span>{submitting ? 'Putting on hold…' : 'Put on hold'}</span>
            </button>
          </>
        }
      >
        <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Background work for this project halts at once and no new work is scheduled. Checkpoints, files and spending records are kept. {ARCHITECT} prepares a revised plan, and only you can release the hold. Chat stays available. Confirming here signs the request on this device.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <label htmlFor="trigger-hold-stmt" style={{ fontSize: 'var(--fs-xs)', fontWeight: 600 }}>
            What should stop, and what should {ARCHITECT} change?
          </label>
          <textarea
            id="trigger-hold-stmt"
            rows={2}
            value={triggerStatement}
            onChange={(e) => setTriggerStatement(e.target.value)}
            placeholder="Describe what needs to change before work continues..."
          />
        </div>

        {govError && (
          <div className="banner banner-danger" role="alert">
            <span className="break-anywhere">{govError}</span>
          </div>
        )}

        {(govError || proofJson.trim()) && (
        <details className="tech-details">
          <summary>
            <ChevronRight size={12} aria-hidden="true" />
            <span>Developer CLI: Use terminal OperatorAuthProof instead (fallback)</span>
          </summary>
          <div className="tech-details-body" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <CopyableCommandBlock label="Optional CLI command" command={triggerHoldProofCmd} />
            <label htmlFor="trigger-hold-proof" style={{ fontSize: 'var(--fs-xs)', fontWeight: 600 }}>
              Paste JSON proof (optional — leave blank for one-click in-app confirmation)
            </label>
            <textarea
              id="trigger-hold-proof"
              rows={3}
              className="mono"
              spellCheck={false}
              value={proofJson}
              onChange={(e) => setProofJson(e.target.value)}
              placeholder='{"actor_id":"local_owner","action":"trigger_global_human_rejection",...}'
            />
          </div>
        </details>
        )}

        <details className="tech-details">
          <summary>
            <ChevronRight size={12} aria-hidden="true" />
            <span>Exact proof binding target</span>
          </summary>
          <div className="tech-details-body">
            <div className="tech-kv">
              <span className="tech-kv-k">Action</span>
              <span className="tech-kv-v">trigger_global_human_rejection</span>
            </div>
            <div className="tech-kv">
              <span className="tech-kv-k">Target project ID</span>
              <span className="tech-kv-v">{projectId}</span>
            </div>
          </div>
        </details>
      </AccessibleModal>

      {renderRevokeModal()}

      {/* In-App Scoped-Write & Starter Contract Confirmation Modal */}
      <AccessibleModal
        open={wsAccessModalOpen}
        title={`Enable Scoped Writes — ${projectLabel || projectId}`}
        onClose={() => {
          if (!wsAccessBusy) {
            setWsAccessModalOpen(false);
            setWsAccessError(null);
          }
        }}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={wsAccessBusy}
              onClick={() => setWsAccessModalOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="enable-scoped-writes-form"
              className="btn btn-primary"
              disabled={wsAccessBusy}
              data-testid="confirm-enable-scoped-writes-btn"
            >
              <ShieldCheck size={14} aria-hidden="true" />
              <span>{wsAccessBusy ? 'Enabling...' : 'Confirm & Enable Scoped Writes'}</span>
            </button>
          </>
        }
      >
        <form
          id="enable-scoped-writes-form"
          onSubmit={handleEnableScopedWrites}
          style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
        >
          <div className="banner banner-warn" style={{ fontSize: 'var(--fs-xs)' }}>
            <span>
              You are opting this non-canonical workspace out of read-only mode so authorized tasks and coding agents can propose verified edits strictly inside <span className="mono">allowed_write_paths</span>. You can return to read-only mode at any time.
            </span>
          </div>
          {workspacePath && (
            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)' }}>
              Target folder: <strong className="mono break-anywhere">{workspacePath}</strong>
            </div>
          )}
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: 'var(--fs-xs)' }}>
            <input
              type="checkbox"
              checked={wsCreateContract}
              onChange={(e) => setWsCreateContract(e.target.checked)}
              disabled={wsAccessBusy}
            />
            <span>
              Create starter <span className="mono">verification_contract.json</span> if missing (never overwrites an existing file)
            </span>
          </label>
          {wsCreateContract && (
            <>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: 'var(--fs-xs)' }}>
                <span>Allowed write paths (comma-separated relative paths)</span>
                <input
                  type="text"
                  className="mono"
                  value={wsAllowedPathsInput}
                  onChange={(e) => setWsAllowedPathsInput(e.target.value)}
                  placeholder="src/"
                  disabled={wsAccessBusy}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: 'var(--fs-xs)' }}>
                <span>Verification test command (python3 or pytest only)</span>
                <input
                  type="text"
                  className="mono"
                  value={wsTestCommandInput}
                  onChange={(e) => setWsTestCommandInput(e.target.value)}
                  placeholder="python3 -m unittest discover -s tests -v"
                  disabled={wsAccessBusy}
                />
              </label>
            </>
          )}
          {wsAccessError && (
            <div className="banner banner-danger" role="alert">
              <span className="break-anywhere">{wsAccessError}</span>
            </div>
          )}
        </form>
      </AccessibleModal>

      {renderEnrollModal()}
    </div>
  );
};
