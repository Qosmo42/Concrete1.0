import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  Compass,
  ListChecks,
  ChevronRight,
  Clock,
  Copy,
  FolderOpen,
  FolderPlus,
  History,
  Info,
  KeyRound,
  OctagonAlert,
  Pencil,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import { OrchestratorApiError, orchestratorApi } from '../orchestratorApi';
import {
  ConversationMessageRecord,
  ConversationRecord,
  CredentialsStatusResponse,
  GlobalHoldRecord,
  HumanDecisionRecord,
  OperatorProofPayload,
  ProjectOverviewResponse,
  ProjectPolicyResponse,
  RegisteredProjectItem,
  StepUpAssertionPayload,
  StreamCheckpointRecord,
  TaskRecord,
  TransportDiagnostics,
} from '../orchestratorTypes';
import { SafeContentRenderer } from './SafeContentRenderer';
import { AccessibleModal } from './AccessibleModal';
import { CopyableCommandBlock } from './CopyableCommandBlock';
import { OnboardingModalMode } from './ProjectOnboardingModal';
import { findNotionLink, NotionApprovalDialog } from './NotionApprovalDialog';
import { addressesSolExplicitly, describeAiAccess, describeMessageRoute, ROLE_COPY } from '../projectState';
import './WorkspaceDesk.css';
import { deriveTitleFromPrompt, prepareOwnerMarkdown } from '../conversationTitles';
import { LunaGlyph, Orb, OrbitScene, SolGlyph } from './Identity';
import { ARCHITECT, GUIDE } from '../roleNames';
import { keyringIsSecretService, keyringName, keyringPhrase, keyringRetryLabel, keyringSubject } from '../keyringWording';

export interface ActiveGenerationState {
  generationId: string | null;
  streamId: string | null;
  messageId: string | null;
  conversationId: string;
  projectId: string;
  startedAtMs: number;
}

interface WorkspaceViewProps {
  projects: RegisteredProjectItem[];
  stateRoot: string;
  operatorKeyPath: string | null;
  ownerActor: string;
  selectedProjectId: string | null;
  onStartOpenFolder: () => void;
  onOpenOnboardingModal: (mode: OnboardingModalMode) => void;
  pickingFolder: boolean;
  pickerError: string | null;
  overview: ProjectOverviewResponse | null;
  tasks: TaskRecord[];
  decisions: HumanDecisionRecord[];
  holds: GlobalHoldRecord[];
  selectedConversationId: string | null;
  initialObjective?: string;
  onSelectConversation: (conversationId: string | null) => void;
  onConversationCreated: (conv: ConversationRecord) => void;
  messages: ConversationMessageRecord[];
  streamCheckpoints: StreamCheckpointRecord[];
  activeGeneration: ActiveGenerationState | null;
  onGenerationStarted: (info: {
    projectId: string;
    conversationId: string;
    ownerMessage: ConversationMessageRecord;
    replyMessage: ConversationMessageRecord;
    streamCheckpoint: StreamCheckpointRecord | null;
    generationId: string | null;
    streamId: string | null;
    isStreaming: boolean;
    supersededFromSeq?: number | null;
  }) => void;
  onGenerationStoppedLocally: (info: {
    projectId: string;
    conversationId: string;
    streamId: string | null;
    messageId: string | null;
  }) => void;
  onRefreshAll: () => Promise<void>;
  onRefreshProjects: () => Promise<void>;
  onRefreshOverviewOnly: (projectId: string) => Promise<void>;
  onNavigateTab: (tab: 'workspace' | 'projects' | 'tasks' | 'governance' | 'guide' | 'archive') => void;
  onOpenModelSetup?: () => void;
  onOpenProviders?: () => void;
  stopHoldTriggerNonce: number;
  loadingProject: boolean;
  loadingMessages: boolean;
  errorBanner: string | null;
}

function extractMessageDiagnostics(m: ConversationMessageRecord): TransportDiagnostics | null {
  const raw =
    m.metadata && typeof m.metadata === 'object'
      ? (m.metadata as Record<string, unknown>).transport_diagnostics
      : null;
  if (raw && typeof raw === 'object') {
    return raw as TransportDiagnostics;
  }
  return null;
}

function diagnosticCategoryLabel(category: string | null | undefined): string {
  switch (String(category || '').toUpperCase()) {
    case 'CANCELLED_BY_OWNER':
      return 'Stopped by you';
    case 'LOCAL_APPLICATION_FAILURE':
      return 'Local application error';
    case 'MISSING_OR_INACCESSIBLE_CREDENTIALS':
      return 'Credentials missing or inaccessible';
    case 'LOCAL_AUTHORIZATION_FAILURE':
      return 'Local project access blocked';
    case 'STALE_CACHED_AVAILABILITY':
      return 'Stale cached availability';
    case 'DNS_OR_NETWORK_FAILURE':
      return 'DNS / network failure';
    case 'CONNECTION_TIMEOUT':
      return 'Connection timeout';
    case 'PROVIDER_AUTH_REJECTED':
      return 'Provider rejected the key';
    case 'PROVIDER_RATE_LIMIT':
      return 'Provider rate limit';
    case 'PROVIDER_INSUFFICIENT_BALANCE':
      return 'Provider account balance too low';
    case 'PROVIDER_MODEL_UNAVAILABLE':
      return 'Model unavailable at the provider';
    case 'PROVIDER_HTTP_ERROR':
      return 'Provider HTTP error';
    default:
      return 'Request failed';
  }
}

function diagnosticDispatchBadge(diag: TransportDiagnostics): { label: string; cls: string } {
  if (!diag.http_request_attempted) {
    return { label: 'No HTTP request attempted', cls: 'badge-slate' };
  }
  if (diag.validation_request_attempted && !diag.inference_request_dispatched) {
    return {
      label: diag.provider_response_received
        ? `Provider validation attempted${diag.http_status ? ` (HTTP ${diag.http_status})` : ''} · No inference dispatched`
        : 'Provider validation attempted · No response received',
      cls: 'badge-amber',
    };
  }
  if (diag.inference_request_dispatched && !diag.provider_response_received) {
    return { label: 'Inference dispatched · No provider response received', cls: 'badge-amber' };
  }
  return {
    label: `Inference dispatched · Provider responded${diag.http_status ? ` (HTTP ${diag.http_status})` : ''}`,
    cls: 'badge-red',
  };
}

function formatHumanTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function buildProofCliCommand(
  operatorKeyPath: string | null,
  stateRoot: string,
  action: string,
  targetId: string,
  actor: string
): string {
  const keyPath = operatorKeyPath || `${stateRoot || '~/.local/state/deciplain'}/operator.key`;
  return [
    'python3 -m integration.operator_cli \\',
    `  --operator-key-path "${keyPath}" \\`,
    '  auth proof \\',
    `  --action ${action} \\`,
    `  --target-id "${targetId}" \\`,
    `  --actor "${actor || 'local_owner'}"`,
  ].join('\n');
}

function formatFriendlyError(
  raw: string | null | undefined,
  diag?: TransportDiagnostics | null,
  roleForModel?: (modelId: string) => string | null
): string {
  if (diag?.summary && diag.summary.trim()) {
    return diag.summary.trim();
  }
  const txt = String(raw || '').trim();
  if (!txt) return 'The request could not be completed.';
  if (txt.includes('PREFLIGHT_MODEL_UNAVAILABLE')) {
    const modelMatch = txt.match(/'([a-z0-9._-]+)'/i);
    const modelId = modelMatch?.[1] || '';
    const who = (modelId && roleForModel?.(modelId)) || (modelId ? `The model ${modelId}` : 'The model');
    if (txt.includes('STALE_CACHED_AVAILABILITY')) {
      return `${who} was unavailable at the last check, and automatic re-checking is turned off. Nothing was sent and nothing was charged.`;
    }
    return `${who} is unavailable at its provider right now. Nothing was sent and nothing was charged; ${GUIDE} never stands in for ${ARCHITECT}.`;
  }
  if (txt.includes('NO_MODEL_CONFIGURED')) {
    return `No model is connected yet. Connect one for ${GUIDE} and ${ARCHITECT} in Settings › AI providers (nothing was sent).`;
  }
  if (txt.includes('PROVIDER_KEY_NOT_CONFIGURED')) {
    return 'A provider has no usable key yet. Add it in Settings › AI providers (nothing was sent).';
  }
  if (txt.includes('FLOODGATE_KEY_NOT_CONFIGURED')) {
    return 'No FloodGate API key is configured yet. Save your key once in the system keyring (no HTTP request was attempted).';
  }
  if (txt.includes('KEYRING_UNAVAILABLE')) {
    return 'The system keyring is locked or inaccessible. Unlock it so Deciplain can read your saved provider key (no HTTP request was attempted).';
  }
  if (txt.includes('PREFLIGHT_COOLDOWN_ACTIVE')) {
    return 'The previous provider check failed recently; waiting briefly before retrying (no HTTP request attempted).';
  }
  return txt;
}

/** Long pasted owner messages (scripts, logs) collapse so they don't bury the conversation. */
const OWNER_COLLAPSE_CHARS = 900;
const OWNER_COLLAPSE_LINES = 16;

function OwnerBubble({ content, expanded, onToggle }: { content: string; expanded: boolean; onToggle: () => void }) {
  const lineCount = content.split('\n').length;
  const collapsible = content.length > OWNER_COLLAPSE_CHARS || lineCount > OWNER_COLLAPSE_LINES;
  const collapsed = collapsible && !expanded;
  return (
    <div className={`owner-bubble${collapsed ? ' owner-bubble-collapsed' : ''}`}>
      <div className="owner-bubble-body">
        <SafeContentRenderer content={prepareOwnerMarkdown(content)} />
      </div>
      {collapsible && (
        <button type="button" className="owner-bubble-toggle" onClick={onToggle} aria-expanded={expanded}>
          {expanded ? 'Show less' : `Show full message · ${lineCount} lines`}
        </button>
      )}
    </div>
  );
}

/** Technical message details as a quiet key/value grid (hidden until asked for). */
function MessageMetaGrid({ rows }: { rows: Array<[string, string | null | undefined]> }) {
  const shown = rows.filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '');
  return (
    <dl className="msg-meta-drawer msg-meta-grid">
      {shown.map(([k, v]) => (
        <div key={k} className="msg-meta-pair">
          <dt>{k}</dt>
          <dd className="mono">{String(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

function greetingForNow(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 5) return 'Working late.';
  if (hour < 12) return 'Good morning.';
  if (hour < 18) return 'Good afternoon.';
  return 'Good evening.';
}

function parseOfflinePolicySummary(content: string): { isOfflinePolicy: boolean } {
  return { isOfflinePolicy: content.includes('LIVE_CONVERSATION_DISABLED') };
}

async function copyTextReliable(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  projects,
  stateRoot,
  operatorKeyPath,
  ownerActor,
  selectedProjectId,
  onStartOpenFolder,
  onOpenOnboardingModal,
  pickingFolder,
  pickerError,
  overview,
  tasks,
  decisions,
  holds,
  selectedConversationId,
  initialObjective,
  onSelectConversation,
  onConversationCreated,
  messages,
  streamCheckpoints,
  activeGeneration,
  onGenerationStarted,
  onGenerationStoppedLocally,
  onRefreshAll,
  onRefreshProjects,
  onRefreshOverviewOnly,
  onNavigateTab,
  onOpenModelSetup,
  onOpenProviders,
  stopHoldTriggerNonce,
  loadingMessages,
  errorBanner,
}) => {
  const [composerText, setComposerText] = useState(initialObjective || '');
  const [submittingTurn, setSubmittingTurn] = useState(false);
  const [optimisticPendingPrompt, setOptimisticPendingPrompt] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionErrorDiag, setActionErrorDiag] = useState<TransportDiagnostics | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [expandedMetaIds, setExpandedMetaIds] = useState<Record<string, boolean>>({});
  const [expandedOwnerIds, setExpandedOwnerIds] = useState<Record<string, boolean>>({});
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [askSolMode, setAskSolMode] = useState(false);
  useEffect(() => {
    setAskSolMode(false);
  }, [selectedProjectId]);
  const [showSuperseded, setShowSuperseded] = useState(false);

  // Inline Edit & Resubmit state for previously sent owner messages
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [regeneratingMsgId, setRegeneratingMsgId] = useState<string | null>(null);

  // Cancellation race protection (clicking Stop before POST /messages resolves, or rapid repeated clicks)
  const cancelPendingSubmitRef = useRef(false);
  const stopInFlightRef = useRef(false);

  // Inline hold clarification & Sol replanning state
  const [clarifyText, setClarifyText] = useState('');
  const [clarifyConstraint, setClarifyConstraint] = useState('');
  const [submittingClarify, setSubmittingClarify] = useState(false);
  const [replanningHold, setReplanningHold] = useState(false);

  // Ordinary task clarification inline replies (NO OperatorAuthProof required)
  const [clarificationAnswers, setClarificationAnswers] = useState<Record<string, string>>({});
  const [submittingClarificationId, setSubmittingClarificationId] = useState<string | null>(null);

  // Privileged CLI / Step-Up modals (existing cryptographic workflow preserved unchanged)
  const [decisionModal, setDecisionModal] = useState<{
    decision: HumanDecisionRecord;
    outcome: 'approve' | 'reject';
  } | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [proofJsonText, setProofJsonText] = useState('');
  const [submittingPriv, setSubmittingPriv] = useState(false);

  const [releaseHoldModal, setReleaseHoldModal] = useState<GlobalHoldRecord | null>(null);
  const [releaseNote, setReleaseNote] = useState('');

  // Explicit Global Hold modal (triggered ONLY from Project Details / Controls — NEVER confused with Stop Generation!)
  const [stopHoldModalOpen, setStopHoldModalOpen] = useState(false);
  const [stopHoldStatement, setStopHoldStatement] = useState('');
  const [triggeringHold, setTriggeringHold] = useState(false);

  // Lightweight system-keyring FloodGate credential modal (ZERO budget configuration)
  const [credModalOpen, setCredModalOpen] = useState(false);
  const [loadingAuthContext, setLoadingAuthContext] = useState(false);
  const [credStatus, setCredStatus] = useState<CredentialsStatusResponse | null>(null);
  const [projectPolicy, setProjectPolicy] = useState<ProjectPolicyResponse | null>(null);
  const [chatCredKeyInput, setChatCredKeyInput] = useState('');
  const [savingChatCred, setSavingChatCred] = useState(false);
  const [credModalError, setCredModalError] = useState<string | null>(null);

  // Open Global Hold modal when requested externally (from Project Details panel)
  const lastStopHoldNonceRef = useRef(stopHoldTriggerNonce);
  useEffect(() => {
    if (stopHoldTriggerNonce > lastStopHoldNonceRef.current) {
      lastStopHoldNonceRef.current = stopHoldTriggerNonce;
      setStopHoldStatement('');
      setActionError(null);
      setStopHoldModalOpen(true);
    }
  }, [stopHoldTriggerNonce]);

  const loadInlineChatAuthContext = useCallback(async (pid: string | null) => {
    setLoadingAuthContext(true);
    try {
      const [cStat, pol] = await Promise.all([
        orchestratorApi.getCredentialsStatus().catch(() => null),
        pid ? orchestratorApi.getProjectPolicy(pid).catch(() => null) : Promise.resolve(null),
      ]);
      setCredStatus(cStat);
      setProjectPolicy(pol);
    } catch {
      // Non-fatal
    } finally {
      setLoadingAuthContext(false);
    }
  }, []);

  useEffect(() => {
    if (selectedProjectId) {
      void loadInlineChatAuthContext(selectedProjectId);
    }
  }, [
    selectedProjectId,
    overview?.live_conversation_enabled,
    overview?.active_policy?.policy_id,
    loadInlineChatAuthContext,
  ]);

  const handleOpenCredModal = () => {
    setCredModalError(null);
    setChatCredKeyInput('');
    setCredModalOpen(true);
    void loadInlineChatAuthContext(selectedProjectId);
  };

  // What the chat still needs before a model can answer, for whichever providers the roles use. FloodGate wording and
  // its key dialog appear only when a role actually uses FloodGate (an older backend reports only floodgate_configured).
  const keyringLocked = credStatus
    ? credStatus.provider_reason
      ? credStatus.provider_reason === 'KEYRING_UNAVAILABLE'
      : credStatus.source === 'keyring_unavailable'
    : false;
  const setupNeeded: 'model' | 'floodgate' | 'provider' | null =
    !credStatus || keyringLocked
      ? null
      : credStatus.provider_reason === undefined
      ? credStatus.floodgate_configured
        ? null
        : 'floodgate'
      : credStatus.provider_reason === 'NO_MODEL_CONFIGURED'
      ? 'model'
      : credStatus.provider_reason === 'FLOODGATE_KEY_NOT_CONFIGURED'
      ? 'floodgate'
      : credStatus.provider_ready
      ? null
      : 'provider';
  const setupAction = { model: 'Set up models', floodgate: 'Save FloodGate Key', provider: 'Open AI providers' };
  const runSetup = () => {
    if (setupNeeded === 'floodgate') handleOpenCredModal();
    else if (setupNeeded === 'model') onOpenModelSetup?.();
    else onOpenProviders?.();
  };
  const keyringTitle = keyringName(credStatus);
  const keyringInText = keyringPhrase(credStatus);
  const keyringStart = keyringSubject(credStatus);
  const keyringRetry = keyringRetryLabel(credStatus);

  // Smart scroll tracking
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [notionApprovalOpen, setNotionApprovalOpen] = useState(false);
  const isNearBottomRef = useRef<boolean>(true);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const handleTimelineScroll = useCallback(() => {
    const el = timelineRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom <= 96;
    isNearBottomRef.current = near;
    if (near) {
      setShowJumpToLatest(false);
    } else if (distanceFromBottom > el.clientHeight * 1.2) {
      // More than a screen away from the latest reply: offer a way back.
      setShowJumpToLatest(true);
    }
  }, []);

  const scrollToLatest = useCallback((smooth = true) => {
    const el = timelineRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    isNearBottomRef.current = true;
    setShowJumpToLatest(false);
  }, []);

  const selectedProject = projects.find((p) => p.project_id === selectedProjectId) || null;
  const activeHold = holds.find((h) => h.status !== 'AUTHORIZED_TO_RESUME') || overview?.active_global_hold || null;
  const pendingDecisions = decisions.filter((d) => d.status === 'PENDING');
  const pendingClarifications = pendingDecisions.filter(
    (d) => d.decision_kind === 'CLARIFICATION' && d.requires_operator_proof === false
  );
  const pendingPrivilegedDecisions = pendingDecisions.filter(
    (d) => !(d.decision_kind === 'CLARIFICATION' && d.requires_operator_proof === false)
  );
  const latestPolicyStatus = String(
    projectPolicy?.latest_policy?.status || overview?.latest_policy_status || ''
  ).toUpperCase();
  const standingReady =
    overview?.standing_authorization_ready ??
    projectPolicy?.standing_authorization_ready ??
    (latestPolicyStatus !== 'REVOKED' && latestPolicyStatus !== 'PAUSED');
  const liveEnabled = Boolean(overview?.live_conversation_enabled || standingReady);

  // Active generation detection for THIS conversation
  const activeStreamCheckpoint = useMemo(
    () =>
      streamCheckpoints.find(
        (s) => s.status === 'ACTIVE' && (!selectedConversationId || s.conversation_id === selectedConversationId)
      ) || null,
    [streamCheckpoints, selectedConversationId]
  );

  const activeGenMatchesHere =
    activeGeneration !== null &&
    activeGeneration.projectId === selectedProjectId &&
    (!selectedConversationId || activeGeneration.conversationId === selectedConversationId);

  const isGenerating =
    submittingTurn ||
    activeGenMatchesHere ||
    activeStreamCheckpoint !== null ||
    messages.some((m) => m.status === 'STREAMING' && !m.metadata?.superseded);

  const currentStreamId =
    (activeGenMatchesHere ? activeGeneration?.streamId : null) ||
    activeStreamCheckpoint?.stream_id ||
    null;
  const currentGenerationId = activeGenMatchesHere ? activeGeneration?.generationId || null : null;
  const currentStreamingMessageId =
    (activeGenMatchesHere ? activeGeneration?.messageId : null) ||
    activeStreamCheckpoint?.message_id ||
    messages.find((m) => m.status === 'STREAMING' && !m.metadata?.superseded)?.message_id ||
    null;

  // Separate active thread messages from superseded historical revisions (preserving full provenance!)
  const { visibleMessages, supersededCount } = useMemo(() => {
    let supCount = 0;
    for (const m of messages) {
      if (m.metadata && m.metadata.superseded) supCount += 1;
    }
    const vis = showSuperseded
      ? messages
      : messages.filter((m) => !(m.metadata && m.metadata.superseded));
    return { visibleMessages: vis, supersededCount: supCount };
  }, [messages, showSuperseded]);

  const lastMsgSignature =
    visibleMessages.length > 0
      ? `${visibleMessages[visibleMessages.length - 1].message_id}:${visibleMessages[visibleMessages.length - 1].content_text.length}:${visibleMessages[visibleMessages.length - 1].status}`
      : optimisticPendingPrompt
      ? `opt:${optimisticPendingPrompt.length}`
      : 'empty';

  useEffect(() => {
    isNearBottomRef.current = true;
    setShowJumpToLatest(false);
    setEditingMessageId(null);
    setEditingText('');
    setShowSuperseded(false);
  }, [selectedProjectId, selectedConversationId]);

  // A conversation keeps re-flowing for a moment after it loads (markdown, long replies). While the reader is
  // at the latest reply, stay there as the content settles; stop the moment they scroll up.
  useEffect(() => {
    const el = timelineRef.current;
    const column = el?.querySelector('.chat-column');
    if (!el || !column || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      if (isNearBottomRef.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(column);
    return () => observer.disconnect();
  }, [selectedProjectId, selectedConversationId]);

  useEffect(() => {
    const el = timelineRef.current;
    if (!el || loadingMessages) return;
    if (visibleMessages.length === 0 && !optimisticPendingPrompt) return;
    if (isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    } else {
      setShowJumpToLatest(true);
    }
  }, [visibleMessages.length, lastMsgSignature, loadingMessages, optimisticPendingPrompt]);

  useEffect(() => {
    const el = composerInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(220, Math.max(26, el.scrollHeight))}px`;
  }, [composerText, projects.length]);

  useEffect(() => {
    if (initialObjective && selectedProjectId) composerInputRef.current?.focus();
  }, [initialObjective, selectedProjectId]);

  const handleStopGeneration = useCallback(async () => {
    if (!selectedProjectId) return;
    if (stopInFlightRef.current) return;
    stopInFlightRef.current = true;

    const targetConvId =
      (activeGenMatchesHere ? activeGeneration?.conversationId : null) ||
      selectedConversationId ||
      activeStreamCheckpoint?.conversation_id ||
      null;
    const targetStreamId = currentStreamId;
    const targetGenId = currentGenerationId;
    const targetMsgId = currentStreamingMessageId;

    // 1. If POST /messages hasn't returned yet, flag pending submit for immediate cancellation
    if (submittingTurn && !targetStreamId) {
      cancelPendingSubmitRef.current = true;
    }

    // 2. IMMEDIATELY acknowledge cancellation in UI & restore composer (<5ms!)
    setSubmittingTurn(false);
    setOptimisticPendingPrompt(null);
    setRegeneratingMsgId(null);
    if (targetConvId) {
      onGenerationStoppedLocally({
        projectId: selectedProjectId,
        conversationId: targetConvId,
        streamId: targetStreamId,
        messageId: targetMsgId,
      });
    }
    window.setTimeout(() => composerInputRef.current?.focus(), 0);

    // 3. Fire genuine backend cancellation (closes upstream HTTP stream & freezes checkpoint)
    if (targetConvId) {
      try {
        await orchestratorApi.cancelGeneration(selectedProjectId, targetConvId, {
          stream_id: targetStreamId,
          generation_id: targetGenId,
          reason: 'owner_stopped_generation',
        });
      } catch (err: unknown) {
        // Ignore 404/already-finished races calmly; surface real transport errors
        if (!(err instanceof OrchestratorApiError && err.status === 404)) {
          setActionError(err instanceof Error ? err.message : 'Unable to send stop request.');
        }
      } finally {
        stopInFlightRef.current = false;
      }
    } else {
      stopInFlightRef.current = false;
    }
  }, [
    selectedProjectId,
    activeGenMatchesHere,
    activeGeneration,
    selectedConversationId,
    activeStreamCheckpoint,
    currentStreamId,
    currentGenerationId,
    currentStreamingMessageId,
    submittingTurn,
    onGenerationStoppedLocally,
  ]);

  // Keyboard shortcuts: Ctrl/Cmd+J focus composer; Escape stops active generation
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented) return;
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'j') {
        ev.preventDefault();
        composerInputRef.current?.focus();
      } else if (
        ev.key === 'Escape' &&
        isGenerating &&
        !editingMessageId &&
        // An open overlay (modal or the details sheet) owns Escape.
        !document.querySelector('.modal-dialog, dialog[open], [role="dialog"][aria-modal="true"]')
      ) {
        ev.preventDefault();
        void handleStopGeneration();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isGenerating, editingMessageId, handleStopGeneration]);

  const handleCopyMessage = async (msgId: string, text: string) => {
    const ok = await copyTextReliable(text);
    if (ok) {
      setCopiedMsgId(msgId);
      window.setTimeout(() => setCopiedMsgId((prev) => (prev === msgId ? null : prev)), 1500);
    }
  };

  const roleForModel = (modelId: string): string | null => {
    const fr = overview?.routing?.frozen_routing;
    if (!fr) return null;
    if (fr.sol.primary.model_id === modelId || fr.sol.enabled_route_chain.includes(modelId)) return ARCHITECT;
    if (fr.luna.primary.model_id === modelId || fr.luna.enabled_route_chain.includes(modelId)) return GUIDE;
    return null;
  };

  /** Prefix that the backend's explicit-Sol routing recognises. Very short messages are
   * classified as small talk before that check, so they get a slightly longer lead-in. */
  const addressToSol = (text: string): string => {
    if (addressesSolExplicitly(text)) return text;
    const words = text.split(/\s+/).filter(Boolean).length;
    return words <= 1 ? `${ARCHITECT}, please answer this: ${text}` : `${ARCHITECT}, ${text}`;
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const typed = composerText.trim();
    if (!typed) return;
    await sendContent(askSolMode ? addressToSol(typed) : typed, { restoreDraft: typed });
  };

  const handleAskSolAbout = async (lunaReply: ConversationMessageRecord) => {
    // Find the owner message that Luna answered and send it to Sol explicitly.
    const idx = visibleMessages.findIndex((x) => x.message_id === lunaReply.message_id);
    const prior = visibleMessages
      .slice(0, idx >= 0 ? idx : visibleMessages.length)
      .reverse()
      .find((x) => x.sender_role.toLowerCase() === 'owner');
    const question = prior?.content_text.trim();
    const content = question
      ? `${ARCHITECT}, please give me your own analysis of this. My question was: ${question}`
      : `${ARCHITECT}, please give me your own analysis of ${GUIDE}’s last answer.`;
    await sendContent(content, { restoreDraft: null });
  };

  const sendContent = async (content: string, opts: { restoreDraft: string | null }) => {
    if (!selectedProjectId || !content || isGenerating) return;

    // Immediately clear composer & show crisp processing state on frame 1!
    if (opts.restoreDraft !== null) setComposerText('');
    setSubmittingTurn(true);
    setOptimisticPendingPrompt(content);
    setActionError(null);
    setActionErrorDiag(null);
    setActionSuccess(null);
    setEditingMessageId(null);
    cancelPendingSubmitRef.current = false;
    isNearBottomRef.current = true;

    try {
      let targetConversationId = selectedConversationId;
      if (!targetConversationId) {
        const created = await orchestratorApi.createConversation(
          selectedProjectId,
          deriveTitleFromPrompt(content),
          activeHold?.hold_id ?? null
        );
        targetConversationId = created.conversation.conversation_id;
        onConversationCreated(created.conversation);
        onSelectConversation(targetConversationId);
      }

      if (cancelPendingSubmitRef.current) {
        cancelPendingSubmitRef.current = false;
        setOptimisticPendingPrompt(null);
        setSubmittingTurn(false);
        return;
      }

      const postRes = await orchestratorApi.postMessage(selectedProjectId, targetConversationId, content, {
        linkedHoldId: activeHold?.hold_id ?? null,
        asyncStream: true,
      });

      setOptimisticPendingPrompt(null);
      setSubmittingTurn(false);

      // Handle ultra-fast Stop clicked while POST /messages was in flight
      if (cancelPendingSubmitRef.current) {
        cancelPendingSubmitRef.current = false;
        onGenerationStarted({
          projectId: selectedProjectId,
          conversationId: targetConversationId,
          ownerMessage: postRes.owner_message,
          replyMessage: { ...postRes.reply_message, status: 'CANCELLED_UI_ONLY' },
          streamCheckpoint: postRes.stream_checkpoint,
          generationId: postRes.generation_id ?? null,
          streamId: postRes.stream_id ?? postRes.stream_checkpoint?.stream_id ?? null,
          isStreaming: false,
        });
        onGenerationStoppedLocally({
          projectId: selectedProjectId,
          conversationId: targetConversationId,
          streamId: postRes.stream_id ?? postRes.stream_checkpoint?.stream_id ?? null,
          messageId: postRes.reply_message.message_id,
        });
        void orchestratorApi.cancelGeneration(selectedProjectId, targetConversationId, {
          stream_id: postRes.stream_id ?? postRes.stream_checkpoint?.stream_id ?? null,
          generation_id: postRes.generation_id ?? null,
          reason: 'owner_stopped_before_first_token',
        });
        return;
      }

      onGenerationStarted({
        projectId: selectedProjectId,
        conversationId: targetConversationId,
        ownerMessage: postRes.owner_message,
        replyMessage: postRes.reply_message,
        streamCheckpoint: postRes.stream_checkpoint,
        generationId: postRes.generation_id ?? null,
        streamId: postRes.stream_id ?? postRes.stream_checkpoint?.stream_id ?? null,
        isStreaming: Boolean(postRes.streaming_started),
      });

      if (postRes.error && postRes.reply_message?.status !== 'FAILED') {
        setActionErrorDiag(postRes.transport_diagnostics ?? null);
        setActionError(formatFriendlyError(postRes.error, postRes.transport_diagnostics, roleForModel));
      } else if (postRes.global_hold_activated && postRes.hold) {
        setActionSuccess(
          `The project is now on hold: no new work is scheduled until ${ARCHITECT} re-plans and you release the hold. Chat stays available.`
        );
        void onRefreshOverviewOnly(selectedProjectId);
      } else if (postRes.worker_wakeup?.started) {
        setActionSuccess('Background work started on your objective. Closing this window will not stop it.');
        void onRefreshOverviewOnly(selectedProjectId);
      }
    } catch (err: unknown) {
      setOptimisticPendingPrompt(null);
      setSubmittingTurn(false);
      // Restore draft so owner never loses typed message on immediate error
      if (opts.restoreDraft !== null) setComposerText(opts.restoreDraft);
      const diag = err instanceof OrchestratorApiError ? err.transportDiagnostics ?? null : null;
      setActionErrorDiag(diag);
      setActionError(formatFriendlyError(err instanceof Error ? err.message : 'Unable to send message.', diag, roleForModel));
    }
  };

  const handleStartEditMessage = (m: ConversationMessageRecord) => {
    setEditingMessageId(m.message_id);
    setEditingText(m.content_text);
    setActionError(null);
    setActionErrorDiag(null);
  };

  const handleCancelEditMessage = () => {
    setEditingMessageId(null);
    setEditingText('');
  };

  const handleSaveAndResubmitEdit = async (origMsg: ConversationMessageRecord) => {
    const clean = editingText.trim();
    if (!selectedProjectId || !selectedConversationId || !clean) return;
    if (isGenerating) {
      await handleStopGeneration();
    }
    setEditingMessageId(null);
    setEditingText('');
    setSubmittingTurn(true);
    setOptimisticPendingPrompt(clean);
    setActionError(null);
    setActionErrorDiag(null);
    setActionSuccess(null);
    cancelPendingSubmitRef.current = false;
    isNearBottomRef.current = true;

    try {
      const res = await orchestratorApi.editResubmitMessage(
        selectedProjectId,
        selectedConversationId,
        origMsg.message_id,
        clean,
        true
      );
      setOptimisticPendingPrompt(null);
      setSubmittingTurn(false);
      if (cancelPendingSubmitRef.current) {
        cancelPendingSubmitRef.current = false;
        onGenerationStoppedLocally({
          projectId: selectedProjectId,
          conversationId: selectedConversationId,
          streamId: res.stream_id ?? res.stream_checkpoint?.stream_id ?? null,
          messageId: res.reply_message.message_id,
        });
        void orchestratorApi.cancelGeneration(selectedProjectId, selectedConversationId, {
          stream_id: res.stream_id ?? res.stream_checkpoint?.stream_id ?? null,
          generation_id: res.generation_id ?? null,
          reason: 'owner_stopped_edited_resubmit',
        });
        return;
      }
      onGenerationStarted({
        projectId: selectedProjectId,
        conversationId: selectedConversationId,
        ownerMessage: res.owner_message,
        replyMessage: res.reply_message,
        streamCheckpoint: res.stream_checkpoint,
        generationId: res.generation_id ?? null,
        streamId: res.stream_id ?? res.stream_checkpoint?.stream_id ?? null,
        isStreaming: Boolean(res.streaming_started),
        supersededFromSeq: origMsg.seq,
      });
    } catch (err: unknown) {
      setOptimisticPendingPrompt(null);
      setSubmittingTurn(false);
      const diag = err instanceof OrchestratorApiError ? err.transportDiagnostics ?? null : null;
      setActionErrorDiag(diag);
      setActionError(formatFriendlyError(err instanceof Error ? err.message : 'Unable to resubmit edited message.', diag, roleForModel));
    }
  };

  const handleRegenerateReply = async (replyMsg: ConversationMessageRecord) => {
    if (!selectedProjectId || !selectedConversationId || isGenerating) return;
    setRegeneratingMsgId(replyMsg.message_id);
    setSubmittingTurn(true);
    setActionError(null);
    setActionErrorDiag(null);
    setActionSuccess(null);
    cancelPendingSubmitRef.current = false;
    isNearBottomRef.current = true;

    try {
      const res = await orchestratorApi.regenerateMessage(
        selectedProjectId,
        selectedConversationId,
        replyMsg.message_id,
        true
      );
      setRegeneratingMsgId(null);
      setSubmittingTurn(false);
      if (cancelPendingSubmitRef.current) {
        cancelPendingSubmitRef.current = false;
        onGenerationStoppedLocally({
          projectId: selectedProjectId,
          conversationId: selectedConversationId,
          streamId: res.stream_id ?? res.stream_checkpoint?.stream_id ?? null,
          messageId: res.reply_message.message_id,
        });
        void orchestratorApi.cancelGeneration(selectedProjectId, selectedConversationId, {
          stream_id: res.stream_id ?? res.stream_checkpoint?.stream_id ?? null,
          generation_id: res.generation_id ?? null,
          reason: 'owner_stopped_regenerate',
        });
        return;
      }
      onGenerationStarted({
        projectId: selectedProjectId,
        conversationId: selectedConversationId,
        ownerMessage: res.owner_message,
        replyMessage: res.reply_message,
        streamCheckpoint: res.stream_checkpoint,
        generationId: res.generation_id ?? null,
        streamId: res.stream_id ?? res.stream_checkpoint?.stream_id ?? null,
        isStreaming: Boolean(res.streaming_started),
        supersededFromSeq: replyMsg.seq,
      });
    } catch (err: unknown) {
      setRegeneratingMsgId(null);
      setSubmittingTurn(false);
      const diag = err instanceof OrchestratorApiError ? err.transportDiagnostics ?? null : null;
      setActionErrorDiag(diag);
      setActionError(formatFriendlyError(err instanceof Error ? err.message : 'Unable to regenerate response.', diag, roleForModel));
    }
  };

  const handleTriggerExplicitStopHold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId || !stopHoldStatement.trim()) return;
    setTriggeringHold(true);
    setActionError(null);
    setActionErrorDiag(null);
    setActionSuccess(null);
    try {
      const stepUp = await orchestratorApi.createSignedStepUpAssertion(
        'trigger_global_human_rejection',
        selectedProjectId
      );
      const res = await orchestratorApi.triggerGlobalHold(
        selectedProjectId,
        stopHoldStatement.trim(),
        null,
        stepUp
      );
      setStopHoldStatement('');
      setStopHoldModalOpen(false);
      setActionSuccess(
        res.hold.status === 'HOLD_REQUESTED'
          ? `Stopping (${res.hold.hold_id}). No new work starts, but verified files are still being written. This page shows when the stop is confirmed.`
          : `Project-wide Global Hold (${res.hold.hold_id}) activated. Autonomous execution stopped while checkpoints and evidence remain preserved.`
      );
      await onRefreshAll();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Unable to activate project-wide hold.');
    } finally {
      setTriggeringHold(false);
    }
  };

  const handleSaveInlineFloodgateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = chatCredKeyInput.trim();
    if (!raw) return;
    setSavingChatCred(true);
    setCredModalError(null);
    try {
      const stepUp = await orchestratorApi.createSignedStepUpAssertion(
        'configure_provider_credential',
        'floodgate'
      );
      await orchestratorApi.saveFloodgateCredential({ api_key: raw, step_up: stepUp });
      setChatCredKeyInput('');
      setCredModalOpen(false);
      setActionSuccess(`FloodGate API key saved securely in ${keyringInText}.`);
      await loadInlineChatAuthContext(selectedProjectId);
    } catch (err: unknown) {
      setCredModalError(err instanceof Error ? err.message : `Unable to save FloodGate API key in ${keyringInText}.`);
    } finally {
      setSavingChatCred(false);
    }
  };

  const handleAnswerClarification = async (d: HumanDecisionRecord) => {
    if (!selectedProjectId) return;
    const answer = (clarificationAnswers[d.decision_id] || '').trim();
    if (!answer) return;
    setSubmittingClarificationId(d.decision_id);
    setActionError(null);
    setActionSuccess(null);
    try {
      await orchestratorApi.answerClarification(selectedProjectId, d.decision_id, {
        answer,
        expected_task_revision: d.bound_task_revision,
        expected_scope_hash: d.bound_scope_hash,
        conversation_id: selectedConversationId,
      });
      setClarificationAnswers((prev) => {
        const next = { ...prev };
        delete next[d.decision_id];
        return next;
      });
      setActionSuccess(`Clarification answer recorded for task ${d.task_id}. Task resumed.`);
      await onRefreshAll();
    } catch (err: unknown) {
      if (err instanceof OrchestratorApiError) {
        setActionError(`Unable to record answer (HTTP ${err.status}): ${err.detail}`);
      } else {
        setActionError(err instanceof Error ? err.message : 'Unable to record clarification answer.');
      }
    } finally {
      setSubmittingClarificationId(null);
    }
  };

  const handleSubmitClarification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId || !activeHold || !clarifyText.trim()) return;
    setSubmittingClarify(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const constraints = clarifyConstraint
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await orchestratorApi.clarifyGlobalHold(selectedProjectId, activeHold.hold_id, {
        text: clarifyText.trim(),
        conversation_id: selectedConversationId,
        new_constraints: constraints,
      });
      setClarifyText('');
      setClarifyConstraint('');
      setActionSuccess(
        `Saved clarification turn #${res.hold.clarification_turns.length}. Hold stays active until replanned and released.`
      );
      await onRefreshAll();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Unable to save clarification turn.');
    } finally {
      setSubmittingClarify(false);
    }
  };

  const handleReplanHold = async () => {
    if (!selectedProjectId || !activeHold) return;
    setReplanningHold(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await orchestratorApi.replanGlobalHold(selectedProjectId, activeHold.hold_id, {
        owner_clarification: clarifyText.trim(),
        changed_requirements: clarifyConstraint
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setActionSuccess(
        `${ARCHITECT} prepared a revised plan for hold ${res.hold.hold_id}. Review and click Release Hold when ready.`
      );
      await onRefreshAll();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : `Unable to ask ${ARCHITECT} to replan.`);
    } finally {
      setReplanningHold(false);
    }
  };

  const parseProofOrNull = (): OperatorProofPayload | null => {
    const raw = proofJsonText.trim();
    if (!raw) return null;
    return JSON.parse(raw) as OperatorProofPayload;
  };

  const handleSubmitDecision = async () => {
    if (!selectedProjectId || !decisionModal) return;
    setSubmittingPriv(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      let proof: OperatorProofPayload | null = null;
      let stepUp: StepUpAssertionPayload | null = null;
      if (proofJsonText.trim()) {
        try {
          proof = parseProofOrNull();
        } catch {
          setActionError('Pasted proof is not valid JSON. Leave blank for in-app confirmation, or paste exact CLI JSON.');
          setSubmittingPriv(false);
          return;
        }
      } else {
        stepUp = await orchestratorApi.createSignedStepUpAssertion(
          'resolve_human_decision',
          decisionModal.decision.decision_id
        );
      }
      const d = decisionModal.decision;
      const res = await orchestratorApi.resolveDecision(selectedProjectId, d.decision_id, decisionModal.outcome, {
        expected_task_revision: d.bound_task_revision,
        expected_scope_hash: d.bound_scope_hash,
        expected_artifact_sha256: d.bound_artifact_sha256 || null,
        decision_note: decisionNote.trim(),
        operator_proof: proof,
        step_up: stepUp,
      });
      setProofJsonText('');
      setDecisionNote('');
      setDecisionModal(null);
      setActionSuccess(`Decision recorded as ${res.decision.status.toLowerCase()} for task ${res.decision.task_id}.`);
      await onRefreshAll();
    } catch (err: unknown) {
      if (err instanceof OrchestratorApiError) {
        if (err.status === 409) {
          setActionError(`Task changed before approval (HTTP 409). Refresh and review latest proposal. Detail: ${err.detail}`);
        } else {
          setActionError(`Authorization check failed (HTTP ${err.status}): ${err.detail}`);
        }
      } else {
        setActionError(err instanceof Error ? err.message : 'Decision submission failed.');
      }
    } finally {
      setSubmittingPriv(false);
    }
  };

  const handleSubmitReleaseHold = async () => {
    if (!selectedProjectId || !releaseHoldModal) return;
    setSubmittingPriv(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      if (
        releaseHoldModal.base_plan_revision === null ||
        releaseHoldModal.base_plan_revision === undefined ||
        !releaseHoldModal.proposed_plan_hash
      ) {
        setActionError('This hold does not have a revised plan yet. Complete replanning before releasing it.');
        setSubmittingPriv(false);
        return;
      }
      let proof: OperatorProofPayload | null = null;
      let stepUp: StepUpAssertionPayload | null = null;
      if (proofJsonText.trim()) {
        try {
          proof = parseProofOrNull();
        } catch {
          setActionError('Pasted proof is not valid JSON. Leave blank for in-app confirmation, or paste exact CLI JSON.');
          setSubmittingPriv(false);
          return;
        }
      } else {
        stepUp = await orchestratorApi.createSignedStepUpAssertion(
          'authorize_global_rejection_resume',
          releaseHoldModal.hold_id
        );
      }
      await orchestratorApi.releaseGlobalHold(selectedProjectId, releaseHoldModal.hold_id, {
        expected_plan_revision: releaseHoldModal.base_plan_revision,
        expected_proposed_plan_hash: releaseHoldModal.proposed_plan_hash,
        resume_note: releaseNote.trim(),
        operator_proof: proof,
        step_up: stepUp,
      });
      setProofJsonText('');
      setReleaseNote('');
      setReleaseHoldModal(null);
      setActionSuccess('Project hold released with verified owner confirmation.');
      await onRefreshAll();
    } catch (err: unknown) {
      if (err instanceof OrchestratorApiError) {
        setActionError(`Hold release rejected (HTTP ${err.status}): ${err.detail}`);
      } else {
        setActionError(err instanceof Error ? err.message : 'Hold release failed.');
      }
    } finally {
      setSubmittingPriv(false);
    }
  };

  const activeStreamingMsg = useMemo(
    () =>
      messages.find(
        (m) =>
          (currentStreamingMessageId && m.message_id === currentStreamingMessageId) ||
          (m.status === 'STREAMING' && !m.metadata?.superseded)
      ) || null,
    [messages, currentStreamingMessageId]
  );

  // =========================================================================
  // FIRST-RUN WELCOME STAGE (Zero Registered Projects)
  // =========================================================================
  if (projects.length === 0) {
    return (
      <div className="stage-scroll">
        <div className="onboarding-stage" data-testid="first-run-onboarding">
          <div className="onboarding-hero desk-first-run">
            <h1>Work with {GUIDE} &amp; {ARCHITECT}<span>.</span></h1>
            <p>Open a project folder or create a private workspace to start a conversation.</p>
          </div>

          {(errorBanner || pickerError) && (
            <div className="banner banner-danger" role="alert">
              <span className="break-anywhere">{pickerError || errorBanner}</span>
            </div>
          )}

          <div className="onboarding-actions-grid">
            <section className="onboarding-option-card onboarding-option-card-featured" aria-labelledby="welcome-open-folder">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <FolderOpen size={17} color="var(--accent-primary)" aria-hidden="true" />
                  <h2 id="welcome-open-folder" style={{ fontSize: 'var(--fs-body-sm)', fontWeight: 600 }}>
                    Open a local folder
                  </h2>
                </div>
                <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  Choose an existing folder with your system&apos;s folder picker. Folders start strictly read-only.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onStartOpenFolder}
                disabled={pickingFolder}
                style={{ width: '100%' }}
              >
                <FolderOpen size={14} aria-hidden="true" />
                <span>{pickingFolder ? 'Waiting for the folder picker…' : 'Open Folder'}</span>
              </button>
            </section>

            <section className="onboarding-option-card" aria-labelledby="welcome-new-project">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <FolderPlus size={17} color="var(--text-muted)" aria-hidden="true" />
                  <h2 id="welcome-new-project" style={{ fontSize: 'var(--fs-body-sm)', fontWeight: 600 }}>
                    Start an isolated sandbox
                  </h2>
                </div>
                <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  Create a fresh local workspace inside your isolated state folder for notes, plans, and code.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onOpenOnboardingModal('new_project')}
                style={{ width: '100%' }}
              >
                <FolderPlus size={14} aria-hidden="true" />
                <span>New Project</span>
              </button>
            </section>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenOnboardingModal('cli')}>
              <Terminal size={13} aria-hidden="true" />
              <span>Register from terminal</span>
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onRefreshProjects()}>
              <RefreshCw size={13} aria-hidden="true" />
              <span>Check for CLI-registered projects</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const solModelId = overview?.routing?.frozen_routing?.sol?.primary?.model_id || 'glm-5.4';
  const lunaModelId = overview?.routing?.frozen_routing?.luna?.primary?.model_id || 'deepseek-v4.1-flash';
  const accessView = describeAiAccess(latestPolicyStatus);
  const lastAssistantMsg = [...visibleMessages]
    .reverse()
    .find((x) => ['luna', 'sol'].includes(x.sender_role.toLowerCase()));
  const lastAssistantName = lastAssistantMsg?.sender_role.toLowerCase() === 'sol' ? ARCHITECT : GUIDE;
  const latestAssistantId = lastAssistantMsg && !lastAssistantMsg.metadata?.superseded ? lastAssistantMsg.message_id : null;
  const liveAnnouncement = isGenerating
    ? activeStreamingMsg
      ? `${activeStreamingMsg.sender_role.toLowerCase() === 'sol' ? ARCHITECT : GUIDE} is responding`
      : 'Preparing a response'
    : lastAssistantMsg
    ? lastAssistantMsg.status === 'FAILED'
      ? `${lastAssistantName}'s response failed`
      : lastAssistantMsg.status === 'CANCELLED_UI_ONLY'
      ? `${lastAssistantName}'s response was stopped`
      : `${lastAssistantName} replied`
    : '';
  const showEmptyStage =
    !loadingMessages &&
    visibleMessages.length === 0 &&
    !optimisticPendingPrompt &&
    !activeHold &&
    pendingDecisions.length === 0;

  return (
    <div className="conversation-desk conversation-desk-primary">
      <section className="chat-main" aria-label="Conversation workspace">
        <div
          ref={timelineRef}
          onScroll={handleTimelineScroll}
          className={`timeline-scroll${showEmptyStage ? ' timeline-empty' : ''}`}
          data-testid="conversation-timeline"
        >
          <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {liveAnnouncement}
          </div>
          <div className="chat-column">
            {/* Errors & honest transport diagnostics */}
            {(errorBanner || actionError || pickerError) && (
              <div className="banner banner-danger" role="alert" data-testid="workspace-error-banner">
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: '100%' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      {actionErrorDiag?.error_category && (
                        <span className="badge badge-red">{diagnosticCategoryLabel(actionErrorDiag.error_category)}</span>
                      )}
                      {actionErrorDiag && (
                        <span className={`badge ${diagnosticDispatchBadge(actionErrorDiag).cls}`}>
                          {diagnosticDispatchBadge(actionErrorDiag).label}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                      {(actionErrorDiag?.failure_origin === 'missing_credentials' || actionErrorDiag?.failure_origin === 'no_model_configured') && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={
                            actionErrorDiag.failure_origin === 'no_model_configured'
                              ? () => onOpenModelSetup?.()
                              : credStatus?.uses_floodgate === false
                              ? () => onOpenProviders?.()
                              : handleOpenCredModal
                          }
                        >
                          <KeyRound size={12} aria-hidden="true" />
                          <span>
                            {actionErrorDiag.failure_origin === 'no_model_configured'
                              ? 'Set up models'
                              : credStatus?.uses_floodgate === false
                              ? 'Open AI providers'
                              : 'Save FloodGate Key'}
                          </span>
                        </button>
                      )}
                      {actionError && (
                        <button
                          type="button"
                          className="btn btn-icon"
                          onClick={() => {
                            setActionError(null);
                            setActionErrorDiag(null);
                          }}
                          aria-label="Dismiss error"
                        >
                          <X size={13} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                  <span className="break-anywhere">{actionError || pickerError || errorBanner}</span>
                </div>
              </div>
            )}

            {actionSuccess && (
              <div className="banner banner-success" role="status">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <span className="break-anywhere">{actionSuccess}</span>
                  <button
                    type="button"
                    className="btn btn-icon"
                    onClick={() => setActionSuccess(null)}
                    aria-label="Dismiss notice"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {/* Active Global Rejection Hold (only shown when active!) */}
            {activeHold && (
              <div className="banner banner-danger" id="workspace-hold" tabIndex={-1} role="alert" data-testid="active-global-hold-banner">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontWeight: 600, color: 'var(--accent-red-ink)' }}>
                    <ShieldAlert size={15} color="var(--accent-red)" aria-hidden="true" />
                    <span>{activeHold.status === 'HOLD_REQUESTED' ? 'Project is stopping' : 'Project on hold'}</span>
                  </span>
                  <span className={`badge ${activeHold.status === 'UPDATED_PLAN_PROPOSED' ? 'badge-blue' : 'badge-amber'}`}>
                    {activeHold.status === 'HOLD_REQUESTED'
                      ? 'Waiting for a file write to finish'
                      : activeHold.status === 'UPDATED_PLAN_PROPOSED'
                      ? 'Revised plan ready for review'
                      : activeHold.status === 'CLARIFICATION_RECORDED'
                      ? 'Clarification recorded'
                      : 'Awaiting explanation'}
                  </span>
                </div>
                <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-primary)' }} className="break-anywhere">
                  {activeHold.trigger_statement}
                </div>
                {activeHold.updated_plan && activeHold.updated_plan.length > 0 && (
                  <div data-testid="sol-revised-plan-preview" className="hold-plan-preview">
                    <strong>{ARCHITECT}&apos;s Revised Plan ({activeHold.updated_plan.length} tasks)</strong>
                    {Boolean((activeHold.updated_understanding as Record<string, unknown> | null)?.understanding_summary) && (
                      <p className="break-anywhere">
                        {String((activeHold.updated_understanding as Record<string, unknown>).understanding_summary)}
                      </p>
                    )}
                    {Array.isArray(activeHold.affected_approvals) &&
                      activeHold.affected_approvals.length > 0 && (
                        <p className="break-anywhere" style={{ fontSize: 'var(--fs-xs)', color: 'var(--accent-amber-ink)' }}>
                          Outdated approvals to invalidate on release: {activeHold.affected_approvals.length}
                        </p>
                      )}
                  </div>
                )}
                <form onSubmit={handleSubmitClarification} style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
                  <textarea
                    rows={2}
                    placeholder={`Explain what should change for ${ARCHITECT}'s revised plan...`}
                    aria-label="Global hold clarification note"
                    value={clarifyText}
                    onChange={(e) => setClarifyText(e.target.value)}
                    disabled={submittingClarify}
                  />
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      placeholder="Changed constraints (comma-separated, optional)"
                      aria-label="New hold constraints"
                      value={clarifyConstraint}
                      onChange={(e) => setClarifyConstraint(e.target.value)}
                      disabled={submittingClarify}
                      style={{ flex: 1, minWidth: '180px' }}
                    />
                    <button type="submit" className="btn btn-secondary btn-sm" disabled={submittingClarify || !clarifyText.trim()}>
                      {submittingClarify ? 'Saving...' : 'Save Clarification'}
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" disabled={replanningHold || activeHold.status === 'HOLD_REQUESTED'} onClick={handleReplanHold}>
                      <Sparkles size={13} aria-hidden="true" />
                      <span>{replanningHold ? `${ARCHITECT} is planning...` : `Ask ${ARCHITECT} to Replan`}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-amber btn-sm"
                      disabled={!activeHold.proposed_plan_hash}
                      onClick={() => {
                        setReleaseHoldModal(activeHold);
                        setProofJsonText('');
                        setReleaseNote('');
                        setActionError(null);
                      }}
                    >
                      <KeyRound size={13} aria-hidden="true" />
                      <span>Release Hold</span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Provenance toggle ONLY when edits/regenerations exist in this thread */}
            {supersededCount > 0 && (
              <div className="superseded-toggle-bar">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowSuperseded((v) => !v)}
                  data-testid="toggle-superseded-history-btn"
                >
                  <History size={12} aria-hidden="true" />
                  <span>
                    {showSuperseded
                      ? `Hide ${supersededCount} superseded message${supersededCount === 1 ? '' : 's'}`
                      : `Show ${supersededCount} prior edited / regenerated message${supersededCount === 1 ? '' : 's'}`}
                  </span>
                </button>
              </div>
            )}

            {/* Messages OR Calm Chat-First Empty Stage */}
            {loadingMessages && visibleMessages.length === 0 && !optimisticPendingPrompt ? (
              <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 'var(--fs-sm)' }}>
                Loading conversation…
              </div>
            ) : showEmptyStage ? (
              <div className="empty-chat-stage desk-empty" data-testid="empty-conversation-stage">
                <OrbitScene />
                <div className="desk-hello">
                  <span className="desk-greeting">{greetingForNow()}</span>
                  <h2>
                    What should we work on in <span>{selectedProject?.label || 'this project'}</span>?
                  </h2>
                </div>
                <div className="desk-starters" aria-label="Suggested prompts">
                  {(
                    [
                      [Compass, 'Explain this project', 'Architecture, key modules and invariants', 'Inspect this project and explain its architecture, key modules, and invariants.'],
                      [ListChecks, 'Plan my next change', 'Break it into clear, verifiable steps', 'Help me design and break down the next change into clear, verifiable steps.'],
                      [Activity, 'Where are we?', 'Done, pending, or waiting for you', 'Summarize what is done, what is pending, and anything needing my decision.'],
                    ] as const
                  ).map(([Icon, label, hint, starter]) => (
                    <button
                      key={label}
                      type="button"
                      className="desk-starter"
                      onClick={() => {
                        setComposerText(starter);
                        composerInputRef.current?.focus();
                      }}
                    >
                      <span className="desk-starter-icon">
                        <Icon size={16} aria-hidden="true" />
                      </span>
                      <span className="desk-starter-label">{label}</span>
                      <span className="desk-starter-hint">{hint}</span>
                    </button>
                  ))}
                </div>
                <div className="desk-roles" aria-label="Who you are working with">
                  <div className="desk-role desk-role-luna">
                    <Orb kind="luna" size={30} />
                    <div>
                      <div className="desk-role-name">
                        {GUIDE} <span>{ROLE_COPY.luna.title}</span>
                      </div>
                      <p>{ROLE_COPY.luna.summary}</p>
                    </div>
                  </div>
                  <div className="desk-role desk-role-sol">
                    <Orb kind="sol" size={30} />
                    <div>
                      <div className="desk-role-name">
                        {ARCHITECT} <span>{ROLE_COPY.sol.title}</span>
                      </div>
                      <p>{ROLE_COPY.sol.summary}</p>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {visibleMessages.map((m) => {
                  const roleLower = m.sender_role.toLowerCase();
                  const isOwner = roleLower === 'owner';
                  const isSystem = roleLower === 'system';
                  const isSuperseded = Boolean(m.metadata && m.metadata.superseded);
                  const isEdited = Boolean(m.metadata && m.metadata.edited_from_message_id);
                  const isRegenerated = Boolean(m.metadata && m.metadata.regenerated_from_message_id);
                  const isSyntheticFixture = m.response_origin === 'SIMULATED_OFFLINE_FIXTURE';
                  const isStreamingMsg = m.status === 'STREAMING';
                  const isStoppedMsg = m.status === 'CANCELLED_UI_ONLY';
                  const showMeta = Boolean(expandedMetaIds[m.message_id]);
                  const offlineParsed = isSystem ? parseOfflinePolicySummary(m.content_text) : { isOfflinePolicy: false };
                  const toggleMeta = () =>
                    setExpandedMetaIds((prev) => ({ ...prev, [m.message_id]: !prev[m.message_id] }));

                  if (isOwner) {
                    const isEditingThis = editingMessageId === m.message_id;
                    return (
                      <article
                        key={m.message_id}
                        className={`msg-row-owner${isSuperseded ? ' msg-superseded' : ''}${isEditingThis ? ' msg-owner-editing' : ''}`}
                        data-testid={`message-owner-${m.message_id}`}
                        aria-label="You"
                      >

                        {isEditingThis ? (
                          <div className="inline-edit-box" data-testid="inline-edit-form">
                            <textarea
                              className="inline-edit-textarea"
                              rows={3}
                              value={editingText}
                              onChange={(e) => setEditingText(e.target.value)}
                              aria-label="Edit message"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  e.preventDefault();
                                  handleCancelEditMessage();
                                } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleSaveAndResubmitEdit(m);
                                }
                              }}
                            />
                            <div className="inline-edit-footer">
                              <span className="inline-edit-hint">
                                Resubmitting preserves prior history and runs read-only conversation only.
                              </span>
                              <div className="inline-edit-actions">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={handleCancelEditMessage}
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={!editingText.trim()}
                                  onClick={() => void handleSaveAndResubmitEdit(m)}
                                  data-testid="save-resubmit-edit-btn"
                                >
                                  Save &amp; Resubmit
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <>
                            <OwnerBubble
                              content={m.content_text}
                              expanded={Boolean(expandedOwnerIds[m.message_id])}
                              onToggle={() =>
                                setExpandedOwnerIds((prev) => ({ ...prev, [m.message_id]: !prev[m.message_id] }))
                              }
                            />
                            <div className="msg-actions-row msg-owner-foot">
                              {isEdited && <span className="msg-flag">Edited</span>}
                              {isSuperseded && <span className="msg-flag">Prior version</span>}
                              <time className="desk-message-time" dateTime={m.created_at_utc}>
                                {formatHumanTime(m.created_at_utc)}
                              </time>
                              {!isSuperseded && (
                                <button
                                  type="button"
                                  className="msg-action-btn"
                                  onClick={() => handleStartEditMessage(m)}
                                  aria-label="Edit and resubmit message"
                                  data-testid={`edit-msg-${m.message_id}`}
                                >
                                  <Pencil size={11} aria-hidden="true" />
                                  <span>Edit</span>
                                </button>
                              )}
                              <button
                                type="button"
                                className="msg-action-btn"
                                onClick={() => handleCopyMessage(m.message_id, m.content_text)}
                                aria-label="Copy message"
                                data-testid={`copy-msg-${m.message_id}`}
                              >
                                {copiedMsgId === m.message_id ? <Check size={11} aria-hidden="true" /> : <Copy size={11} aria-hidden="true" />}
                                <span>{copiedMsgId === m.message_id ? 'Copied' : 'Copy'}</span>
                              </button>
                              <button
                                type="button"
                                className="msg-action-btn"
                                onClick={toggleMeta}
                                aria-expanded={showMeta}
                                aria-label="Toggle message details"
                              >
                                <Info size={11} aria-hidden="true" />
                                <span>{showMeta ? 'Hide details' : 'Details'}</span>
                              </button>
                            </div>
                          </>
                        )}

                        {showMeta && (
                          <MessageMetaGrid
                            rows={[
                              ['Sequence', `#${m.seq}`],
                              ['Message', m.message_id],
                              ['Origin', m.response_origin],
                              ['Edited from', m.metadata?.edited_from_message_id ? String(m.metadata.edited_from_message_id) : null],
                              ['Task', m.linked_task_id],
                            ]}
                          />
                        )}
                      </article>
                    );
                  }

                  if (isSystem) {
                    return (
                      <article
                        key={m.message_id}
                        className={`msg-row-system${isSuperseded ? ' msg-superseded' : ''}`}
                      >
                        <div className="system-notice-head">
                          <Info size={13} aria-hidden="true" />
                          <span className="system-notice-title">
                            {offlineParsed.isOfflinePolicy ? 'Saved locally · Live AI offline' : 'System notice'}
                          </span>
                          <span className="desk-message-time">{formatHumanTime(m.created_at_utc)}</span>
                        </div>

                        {offlineParsed.isOfflinePolicy ? (
                          <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', lineHeight: 1.55, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {keyringLocked ? (
                              <p>Saved locally (no HTTP request attempted). {keyringStart} is locked or inaccessible.</p>
                            ) : setupNeeded === 'model' ? (
                              <p>Saved locally; nothing was sent. Connect a model to chat with {GUIDE} and {ARCHITECT}.</p>
                            ) : setupNeeded === 'floodgate' ? (
                              <p>Saved locally; nothing was sent. Save your FloodGate API key once in {keyringInText} to chat with {GUIDE} and {ARCHITECT}.</p>
                            ) : setupNeeded === 'provider' ? (
                              <p>Saved locally; nothing was sent. A provider used by {GUIDE} or {ARCHITECT} still needs its key, in Settings › AI providers.</p>
                            ) : latestPolicyStatus === 'PAUSED' ? (
                              <p>Saved locally; nothing was sent. AI access for this project is suspended — restore it in Project Controls to chat.</p>
                            ) : latestPolicyStatus === 'REVOKED' ? (
                              <p>Saved locally; nothing was sent. AI access for this project was revoked — save new permissions in Project Controls to chat.</p>
                            ) : (
                              <p>Saved locally; nothing was sent to any AI service.</p>
                            )}
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                              {keyringLocked ? (
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadInlineChatAuthContext(selectedProjectId)}>
                                  <RefreshCw size={12} aria-hidden="true" />
                                  <span>Retry {keyringRetry}</span>
                                </button>
                              ) : setupNeeded ? (
                                <button type="button" className="btn btn-primary btn-sm" onClick={runSetup} data-testid="inline-setup-sol-btn">
                                  <KeyRound size={12} aria-hidden="true" />
                                  <span>{setupAction[setupNeeded]}</span>
                                </button>
                              ) : (latestPolicyStatus === 'PAUSED' || latestPolicyStatus === 'REVOKED') ? (
                                <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigateTab('governance')}>
                                  <span>Open Project Controls</span>
                                </button>
                              ) : null}
                            </div>
                          </div>
                        ) : (
                          <SafeContentRenderer content={m.content_text} />
                        )}

                        <div className="msg-actions-row">
                          <button type="button" className="msg-action-btn" onClick={toggleMeta} aria-expanded={showMeta}>
                            <Info size={11} aria-hidden="true" />
                            <span>{showMeta ? 'Hide details' : 'Details'}</span>
                          </button>
                        </div>

                        {showMeta && (
                          <MessageMetaGrid
                            rows={[
                              ['Sequence', `#${m.seq}`],
                              ['Message', m.message_id],
                              ['Origin', m.response_origin],
                            ]}
                          />
                        )}
                      </article>
                    );
                  }

                  // Sol / Luna Assistant Message — strictly honest role & model attribution
                  const isLuna = roleLower === 'luna';
                  const isSol = roleLower === 'sol';
                  const routingPath = typeof m.metadata?.routing_path === 'string' ? m.metadata.routing_path : '';
                  const routingReason = typeof m.metadata?.routing_reason === 'string' ? m.metadata.routing_reason : '';
                  const handoffEvidence =
                    m.metadata?.handoff_evidence && typeof m.metadata.handoff_evidence === 'object'
                      ? (m.metadata.handoff_evidence as Record<string, unknown>)
                      : null;
                  const isDeterministicLocal =
                    m.response_origin === 'DETERMINISTIC_LUNA_BRIDGE' || m.response_origin === 'SYSTEM_LOCAL_POLICY';
                  const isLunaSolCollab =
                    isSol &&
                    (routingPath === 'luna_escalated_to_sol' ||
                      Boolean(m.metadata?.luna_model_inference_used) ||
                      Boolean(handoffEvidence?.escalated));
                  const authorName = isSol ? ARCHITECT : isLuna ? GUIDE : m.sender_actor;
                  const routeView = describeMessageRoute(roleLower, m.metadata as Record<string, unknown>, m.response_origin);
                  const roleSubtitle = routeView.subtitle;
                  const roleTooltip = [
                    isSol ? `${ARCHITECT} · ${ROLE_COPY.sol.title}` : isLuna ? `${GUIDE} · ${ROLE_COPY.luna.title}` : '',
                    routeView.explanation,
                    m.model_id ? `Model: ${m.model_id}` : isDeterministicLocal ? 'No AI call (local)' : '',
                  ]
                    .filter(Boolean)
                    .join('\n');
                  const handoffBrief =
                    isLunaSolCollab && typeof handoffEvidence?.handoff_brief === 'string' && handoffEvidence.handoff_brief.trim()
                      ? handoffEvidence.handoff_brief.trim()
                      : null;
                  const canAskSol =
                    isLuna &&
                    routeView.answeredDirectlyByLuna &&
                    !isSuperseded &&
                    m.status !== 'FAILED' &&
                    Boolean(m.content_text.trim()) &&
                    accessView.chatAvailable &&
                    liveEnabled;
                  const msgDiag = extractMessageDiagnostics(m);
                  const ckpt = streamCheckpoints.find((c) => c.message_id === m.message_id);
                  const ckptErr = ckpt?.error_summary;
                  const stoppedBeforeDispatch = Boolean(m.metadata?.cancelled_before_dispatch);

                  return (
                    <article
                      key={m.message_id}
                      className={`msg-row-assistant ${isSol ? 'msg-from-sol' : isLuna ? 'msg-from-luna' : 'msg-from-agent'}${
                        isSuperseded ? ' msg-superseded' : ''
                      }${isStreamingMsg ? ' msg-streaming' : ''}${m.message_id === latestAssistantId ? ' msg-latest' : ''}`}
                      data-testid={`message-assistant-${m.message_id}`}
                    >
                      <div className="assistant-attr">
                        <div className="assistant-author">
                          <Orb
                            kind={isSol ? 'sol' : isLuna ? 'luna' : 'agent'}
                            initial={authorName}
                            size={30}
                            thinking={isStreamingMsg}
                            className="author-emblem"
                          />
                          <span className="author-primary-name">{authorName}</span>
                          {roleSubtitle && (
                            <span className="author-role-sub" title={roleTooltip}>
                              {roleSubtitle}
                            </span>
                          )}
                          {isStreamingMsg && (
                            <span className="badge badge-blue streaming-status-badge" data-testid="streaming-status-badge">
                              <span className="pulse-dot" aria-hidden="true" />
                              <span>{m.content_text.trim() ? 'Streaming…' : 'Thinking…'}</span>
                            </span>
                          )}
                          {isStoppedMsg && (
                            <span className="badge badge-amber" data-testid="stopped-status-badge">
                              Stopped
                            </span>
                          )}
                          {m.status === 'INTERRUPTED_PARTIAL' && (
                            <span className="badge badge-amber">Interrupted (partial)</span>
                          )}
                          {m.status === 'FAILED' && <span className="badge badge-red">Failed</span>}
                          {isRegenerated && !isSuperseded && <span className="badge badge-slate">Regenerated</span>}
                          {isSuperseded && <span className="badge badge-slate">Prior version</span>}
                          {isSyntheticFixture && <span className="badge badge-slate">Offline Fixture</span>}
                          <time className="desk-message-time" dateTime={m.created_at_utc}>
                            {formatHumanTime(m.created_at_utc)}
                          </time>
                        </div>
                      </div>

                      <div className="assistant-body-indent">
                        {handoffBrief && (
                          <div className="handoff-note" data-testid="luna-handoff-note">
                            <span className="handoff-note-label">
                              <Orb kind="luna" size={18} />
                              <ArrowRight size={11} aria-hidden="true" />
                              <Orb kind="sol" size={18} />
                              <span>{GUIDE}’s handoff note</span>
                            </span>
                            <span className="break-anywhere">{handoffBrief}</span>
                          </div>
                        )}
                        {m.content_text.trim() ? (
                          <div className={isStreamingMsg ? 'streaming-prose-live' : undefined}>
                            <SafeContentRenderer content={m.content_text} />
                            {isStreamingMsg && <span className="streaming-caret" aria-hidden="true" />}
                          </div>
                        ) : isStreamingMsg ? (
                          <div className="generating-placeholder" data-testid="generating-placeholder">
                            <span className="generating-dots" aria-hidden="true">
                              <span />
                              <span />
                              <span />
                            </span>
                            <span>
                              {isLuna
                                ? `${GUIDE} is responding…`
                                : isLunaSolCollab
                                ? `${GUIDE} handed this to ${ARCHITECT} — ${ARCHITECT} is thinking…`
                                : `${ARCHITECT} is thinking…`}
                            </span>
                          </div>
                        ) : isStoppedMsg ? (
                          <p className="stopped-empty-note" data-testid="stopped-empty-note">
                            {stoppedBeforeDispatch
                              ? 'Stopped before anything was sent.'
                              : 'Stopped before any text arrived. The provider may still finish the request on its side.'}
                          </p>
                        ) : m.status === 'FAILED' ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }} data-testid="sol-failed-message-summary">
                            {msgDiag && (
                              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                {msgDiag.error_category && (
                                  <span className="badge badge-red">{diagnosticCategoryLabel(msgDiag.error_category)}</span>
                                )}
                                <span className={`badge ${diagnosticDispatchBadge(msgDiag).cls}`}>
                                  {diagnosticDispatchBadge(msgDiag).label}
                                </span>
                              </div>
                            )}
                            <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--accent-red-ink)', lineHeight: 1.5 }}>
                              {formatFriendlyError(ckptErr || 'Response failed before completion.', msgDiag, roleForModel)}
                            </div>
                          </div>
                        ) : null}

                        {isStoppedMsg && m.content_text.trim() && (
                          <div className="stopped-partial-footnote">
                            Partial response kept. The provider may still finish the request on its side.
                          </div>
                        )}

                        {!isStreamingMsg && (
                          <div className="msg-actions-row">
                            {m.content_text.trim() && (
                              <button
                                type="button"
                                className="msg-action-btn"
                                onClick={() => handleCopyMessage(m.message_id, m.content_text)}
                                aria-label="Copy response"
                                data-testid={`copy-msg-${m.message_id}`}
                              >
                                {copiedMsgId === m.message_id ? <Check size={11} aria-hidden="true" /> : <Copy size={11} aria-hidden="true" />}
                                <span>{copiedMsgId === m.message_id ? 'Copied' : 'Copy'}</span>
                              </button>
                            )}
                            {canAskSol && (
                              <button
                                type="button"
                                className="msg-action-btn msg-action-btn-sol"
                                disabled={isGenerating}
                                onClick={() => void handleAskSolAbout(m)}
                                title={`Send your question to ${ARCHITECT} for a principal analysis`}
                                data-testid={`ask-sol-msg-${m.message_id}`}
                              >
                                <Sparkles size={11} aria-hidden="true" />
                                <span>Ask {ARCHITECT}</span>
                              </button>
                            )}
                            {!isSuperseded && (
                              <button
                                type="button"
                                className="msg-action-btn"
                                disabled={isGenerating || regeneratingMsgId === m.message_id}
                                onClick={() => void handleRegenerateReply(m)}
                                aria-label="Regenerate response"
                                data-testid={`regenerate-msg-${m.message_id}`}
                              >
                                <RotateCcw size={11} aria-hidden="true" />
                                <span>{regeneratingMsgId === m.message_id ? 'Regenerating…' : 'Regenerate'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="msg-action-btn"
                              onClick={toggleMeta}
                              aria-expanded={showMeta}
                            >
                              <Info size={11} aria-hidden="true" />
                              <span>{showMeta ? 'Hide details' : 'Details'}</span>
                            </button>
                          </div>
                        )}

                        {showMeta && (
                          <MessageMetaGrid
                            rows={[
                              ['Sequence', `#${m.seq}`],
                              ['Message', m.message_id],
                              ['Role', roleLower],
                              ['Origin', m.response_origin],
                              ['Model', m.model_id],
                              ['Route', routingPath || null],
                              ['Bridge', m.metadata?.bridge_mode ? String(m.metadata.bridge_mode) : null],
                              [`${GUIDE} model`, handoffEvidence?.luna_model_id ? String(handoffEvidence.luna_model_id) : null],
                              [`${GUIDE} request`, handoffEvidence?.luna_provider_request_id ? String(handoffEvidence.luna_provider_request_id) : null],
                              ['Upstream', isStoppedMsg ? (stoppedBeforeDispatch ? 'not_dispatched' : 'unconfirmed') : null],
                              ['Outcome', m.external_outcome_id],
                              ['Request', msgDiag?.provider_request_id ?? null],
                              ['HTTP', msgDiag?.http_status != null ? `HTTP ${msgDiag.http_status}` : null],
                              ['Handoff', handoffEvidence?.handoff_brief ? String(handoffEvidence.handoff_brief) : null],
                              ['Routing reason', routingReason || null],
                              ['Detail', ckptErr ?? null],
                            ]}
                          />
                        )}
                      </div>
                    </article>
                  );
                })}

                {/* Immediate optimistic bubble during the ~10ms before POST /messages returns */}
                {optimisticPendingPrompt && (
                  <>
                    <article className="msg-row-owner msg-optimistic" aria-label="You">
                      <OwnerBubble content={optimisticPendingPrompt} expanded={false} onToggle={() => undefined} />
                    </article>
                    <article className="msg-row-assistant msg-streaming" data-testid="optimistic-generating-row">
                      <div className="assistant-attr">
                        <div className="assistant-author">
                          {addressesSolExplicitly(optimisticPendingPrompt) ? (
                            <>
                              <Orb kind="sol" size={30} thinking className="author-emblem" />
                              <span className="author-primary-name">{ARCHITECT}</span>
                            </>
                          ) : (
                            <>
                              <Orb kind="duo" size={30} thinking className="author-emblem" />
                              <span className="author-primary-name">{GUIDE} &amp; {ARCHITECT}</span>
                            </>
                          )}
                          <span className="badge badge-blue streaming-status-badge">
                            <span className="pulse-dot" aria-hidden="true" />
                            <span>Preparing…</span>
                          </span>
                        </div>
                      </div>
                      <div className="assistant-body-indent">
                        <div className="generating-placeholder">
                          <span className="generating-dots" aria-hidden="true">
                            <span />
                            <span />
                            <span />
                          </span>
                          <span>Preparing response…</span>
                        </div>
                      </div>
                    </article>
                  </>
                )}
              </>
            )}

            {/* Pending Clarifications & Owner Approvals (ONLY rendered when actually waiting!) */}
            {pendingDecisions.length > 0 && (
              <section className="desk-decisions" id="workspace-decisions" tabIndex={-1} aria-label="Pending owner decisions">
                {pendingClarifications.map((d) => {
                  const linkedTask = tasks.find((t) => t.task_id === d.task_id);
                  return (
                    <div
                      key={d.decision_id}
                      id={`workspace-decision-${d.decision_id}`}
                      tabIndex={-1}
                      className="decision-card decision-card-clarif"
                      role="region"
                      aria-label={`Waiting for your answer on ${d.task_id}`}
                      data-testid={`clarification-banner-${d.decision_id}`}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontWeight: 600, fontSize: 'var(--fs-sm)', color: 'var(--accent-ink)' }}>
                          <Info size={14} color="var(--accent-primary)" aria-hidden="true" />
                          <span>Clarification from {ARCHITECT}</span>
                        </span>
                        {d.timeout_alert_emitted && (
                          <span className="badge badge-amber">
                            <Clock size={10} aria-hidden="true" />
                            <span>Parked &gt;5 min</span>
                          </span>
                        )}
                      </div>
                      <div className="decision-detail-grid">
                        <div role="group" aria-label="What information is missing">
                          <div className="decision-field-val break-anywhere">{d.prompt_summary}</div>
                        </div>
                        <div>
                          <div className="decision-field-label">Why it matters</div>
                          <div className="decision-field-val">
                            {linkedTask ? `Needed for "${linkedTask.title}". ` : ''}
                            Your answer lets {ARCHITECT} continue this task.
                          </div>
                        </div>
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleAnswerClarification(d);
                        }}
                        style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}
                      >
                        <input
                          type="text"
                          aria-label={`Answer clarification for ${d.task_id}`}
                          placeholder={`Reply to ${ARCHITECT}…`}
                          value={clarificationAnswers[d.decision_id] || ''}
                          onChange={(e) =>
                            setClarificationAnswers((prev) => ({
                              ...prev,
                              [d.decision_id]: e.target.value,
                            }))
                          }
                          disabled={submittingClarificationId === d.decision_id}
                          style={{ flex: 1, minWidth: '210px' }}
                        />
                        <button
                          type="submit"
                          className="btn btn-primary btn-sm"
                          disabled={
                            submittingClarificationId === d.decision_id ||
                            !(clarificationAnswers[d.decision_id] || '').trim()
                          }
                        >
                          <CheckCircle2 size={13} aria-hidden="true" />
                          <span>{submittingClarificationId === d.decision_id ? 'Sending…' : 'Send answer'}</span>
                        </button>
                      </form>
                    </div>
                  );
                })}

                {pendingPrivilegedDecisions.map((d) => {
                  const linkedTask = tasks.find((t) => t.task_id === d.task_id);
                  return (
                    <div
                      key={d.decision_id}
                      id={`workspace-decision-${d.decision_id}`}
                      tabIndex={-1}
                      className="decision-card decision-card-approval"
                      role="region"
                      aria-label={`Needs approval for ${d.task_id}`}
                      data-testid={`approval-banner-${d.decision_id}`}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontWeight: 600, fontSize: 'var(--fs-sm)', color: 'var(--accent-amber-ink)' }}>
                          <AlertTriangle size={14} color="var(--accent-amber)" aria-hidden="true" />
                          <span>Approval required</span>
                        </span>
                        <span className={`badge ${d.binding_currently_valid ? 'badge-green' : 'badge-red'}`}>
                          {d.binding_currently_valid ? 'Matches current proposal' : 'Proposal changed'}
                        </span>
                      </div>
                      <div className="decision-detail-grid">
                        <div className="decision-field-val break-anywhere">{d.prompt_summary}</div>
                        {linkedTask && linkedTask.scope_paths.length > 0 && (
                          <div className="decision-field-val">Scope: {linkedTask.scope_paths.join(', ')}</div>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                        <span className="desk-owner-only">Owner confirmation required</span>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              setDecisionModal({ decision: d, outcome: 'approve' });
                              setProofJsonText('');
                              setDecisionNote('');
                              setActionError(null);
                            }}
                          >
                            <KeyRound size={13} aria-hidden="true" />
                            <span>Review &amp; approve</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => {
                              setDecisionModal({ decision: d, outcome: 'reject' });
                              setProofJsonText('');
                              setDecisionNote('');
                              setActionError(null);
                            }}
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </section>
            )}

          </div>
        </div>

        {/* Clean, Persistent Chat-First Message Composer */}
        <form
          className="composer-dock"
          onSubmit={(e) => {
            if (isGenerating) {
              e.preventDefault();
              void handleStopGeneration();
            } else {
              void handleSendMessage(e);
            }
          }}
        >
          {showJumpToLatest && (
            <div className="jump-latest-bar">
              <button type="button" className="jump-latest-btn" onClick={() => scrollToLatest(true)}>
                <ArrowDown size={13} aria-hidden="true" />
                <span>Jump to latest</span>
              </button>
            </div>
          )}
          <div className="composer-inner">
            <div className={`composer-box${isGenerating ? ' composer-box-generating' : ''}${askSolMode ? ' composer-box-sol' : ''}`}>
              <textarea
                ref={composerInputRef}
                rows={1}
                className="composer-textarea"
                aria-label="Message input"
                data-testid="composer-textarea"
                placeholder={
                  isGenerating
                    ? 'Writing a reply… Press Stop or Esc to cancel'
                    : accessView.state === 'revoked'
                    ? 'AI access is revoked — messages are saved locally only'
                    : accessView.state === 'suspended'
                    ? 'AI access is suspended — messages are saved locally only'
                    : askSolMode
                    ? `Ask ${ARCHITECT} about ${selectedProject?.label || 'this project'}…`
                    : `Message ${GUIDE} and ${ARCHITECT} about ${selectedProject?.label || 'this project'}…`
                }
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (!isGenerating) {
                      void handleSendMessage();
                    }
                  }
                }}
                disabled={!selectedProjectId}
              />
              <div className="composer-footer">
                <div className="composer-toolbar-left">
                  {!isGenerating && accessView.chatAvailable && liveEnabled && (
                    <div className="composer-route" role="group" aria-label="Who should answer">
                      <button
                        type="button"
                        className={`composer-route-btn composer-route-auto${askSolMode ? '' : ' is-on'}`}
                        aria-pressed={!askSolMode}
                        aria-label={`Let ${GUIDE} decide`}
                        title={`${GUIDE} answers, or hands over to ${ARCHITECT} when it needs deep engineering.`}
                        onClick={() => {
                          setAskSolMode(false);
                          composerInputRef.current?.focus();
                        }}
                      >
                        <LunaGlyph size={12} />
                        <span>Auto</span>
                      </button>
                      <button
                        type="button"
                        className={`composer-route-btn composer-route-sol${askSolMode ? ' is-on' : ''}`}
                        aria-pressed={askSolMode}
                        aria-label={`Ask ${ARCHITECT} directly`}
                        title={
                          askSolMode
                            ? `Your messages go straight to ${ARCHITECT}. Click to let ${GUIDE} decide again.`
                            : `Send your next messages straight to ${ARCHITECT} (adds “${ARCHITECT},” to the start).`
                        }
                        onClick={() => {
                          setAskSolMode((v) => !v);
                          composerInputRef.current?.focus();
                        }}
                        data-testid="composer-ask-sol-toggle"
                      >
                        <SolGlyph size={12} />
                        <span>{ARCHITECT}</span>
                      </button>
                    </div>
                  )}
                  {selectedProjectId && !isGenerating && (
                    <button
                      type="button"
                      className={`composer-route-btn${findNotionLink(composerText) ? ' is-on' : ''}`}
                      title="Review a whole Notion project and approve it once. Typing that you approve is not enough; you confirm it here."
                      onClick={() => setNotionApprovalOpen(true)}
                      data-testid="composer-notion-project-btn"
                    >
                      <ListChecks size={12} aria-hidden="true" />
                      <span>{findNotionLink(composerText) ? 'Review linked project' : 'Notion project'}</span>
                    </button>
                  )}
                  <span className="composer-status-hint">
                    <span title={`${GUIDE}: ${lunaModelId} · ${ARCHITECT}: ${solModelId}`}>
                      {isGenerating
                        ? activeStreamingMsg?.sender_role === 'luna'
                          ? `${GUIDE} is responding · Esc to stop`
                          : activeStreamingMsg?.sender_role === 'sol'
                          ? activeStreamingMsg?.metadata?.routing_path === 'luna_escalated_to_sol'
                            ? `${ARCHITECT} is responding (escalated by ${GUIDE}) · Esc to stop`
                            : `${ARCHITECT} is analyzing · Esc to stop`
                          : 'Preparing response · Esc to stop'
                        : accessView.state === 'revoked'
                        ? 'AI access revoked'
                        : accessView.state === 'suspended'
                        ? 'AI access suspended'
                        : keyringLocked
                        ? `${keyringTitle} locked`
                        : setupNeeded === 'model'
                        ? 'No model connected yet'
                        : setupNeeded === 'floodgate'
                        ? 'FloodGate key not saved yet'
                        : setupNeeded === 'provider'
                        ? 'A provider key is missing'
                        : askSolMode
                        ? `Goes straight to ${ARCHITECT}`
                        : `${GUIDE} answers or hands over to ${ARCHITECT}`}
                    </span>
                  </span>
                  {selectedProjectId && keyringLocked && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm desk-enable-chat"
                      onClick={() => void loadInlineChatAuthContext(selectedProjectId)}
                    >
                      <RefreshCw size={12} aria-hidden="true" />
                      <span>Retry {keyringRetry}</span>
                    </button>
                  )}
                  {selectedProjectId && setupNeeded && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm desk-enable-chat"
                        onClick={runSetup}
                        data-testid="save-floodgate-key-composer-btn"
                      >
                        <KeyRound size={12} aria-hidden="true" />
                        <span>{setupAction[setupNeeded]}</span>
                      </button>
                    )}
                  {selectedProjectId && (latestPolicyStatus === 'REVOKED' || latestPolicyStatus === 'PAUSED') && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm desk-enable-chat"
                      onClick={() => onNavigateTab('governance')}
                    >
                      <span>Project Controls</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="composer-toolbar-right">
                  {isGenerating ? (
                    <button
                      type="button"
                      className="composer-stop-btn"
                      onClick={() => void handleStopGeneration()}
                      aria-label="Stop generation"
                      title="Stop writing this reply (Esc). Background work is not affected."
                      data-testid="composer-stop-btn"
                    >
                      <Square size={12} fill="currentColor" aria-hidden="true" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      className={`composer-send-circle ${askSolMode ? 'send-to-sol' : 'send-to-auto'}`}
                      disabled={!selectedProjectId || !composerText.trim()}
                      aria-label={liveEnabled ? 'Send message' : 'Save local note'}
                      title={liveEnabled ? 'Send message (Enter)' : 'Save local note (Enter)'}
                      data-testid="composer-send-btn"
                    >
                      <ArrowUp size={15} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </form>
      </section>

      {/* Lightweight system-keyring FloodGate Credential Modal (Zero Budget Configuration) */}
      <AccessibleModal
        open={credModalOpen}
        title={`Save FloodGate API Key (${keyringTitle})`}
        onClose={() => {
          if (!savingChatCred) {
            setCredModalOpen(false);
            setCredModalError(null);
          }
        }}
        footer={
          loadingAuthContext && !credStatus ? (
            <button type="button" className="btn btn-secondary" onClick={() => setCredModalOpen(false)}>
              Close
            </button>
          ) : credStatus?.source === 'keyring_unavailable' ? (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setCredModalOpen(false)}>
                Close
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void loadInlineChatAuthContext(selectedProjectId)}>
                <RefreshCw size={14} aria-hidden="true" />
                <span>Retry {keyringTitle} Check</span>
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-secondary" disabled={savingChatCred} onClick={() => setCredModalOpen(false)}>
                Close
              </button>
              <button
                type="submit"
                form="inline-floodgate-cred-form"
                className="btn btn-primary"
                disabled={savingChatCred || !chatCredKeyInput.trim()}
              >
                <KeyRound size={14} aria-hidden="true" />
                <span>{savingChatCred ? 'Saving…' : `Save Key to ${keyringTitle}`}</span>
              </button>
            </>
          )
        }
      >
        {credModalError && (
          <div className="banner banner-danger" role="alert">
            <span className="break-anywhere">{formatFriendlyError(credModalError)}</span>
          </div>
        )}
        {loadingAuthContext && !credStatus ? (
          <div style={{ padding: '16px 0', fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>
            Checking {keyringTitle} credentials…
          </div>
        ) : credStatus?.source === 'keyring_unavailable' ? (
          <div className="banner banner-warn">
            <span>{keyringStart} is currently locked or inaccessible. Unlock {keyringInText} to reuse your saved FloodGate API key.</span>
          </div>
        ) : (
          <form id="inline-floodgate-cred-form" onSubmit={handleSaveInlineFloodgateKey} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Store your FloodGate API key once in {keyringInText}{keyringIsSecretService(credStatus) ? <> (<span className="mono">org.freedesktop.secrets</span>)</> : null}. It is never written to browser storage, SQLite, logs, or agent prompts.
            </p>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: 'var(--fs-xs)' }}>
              <span style={{ fontWeight: 600 }}>FloodGate API key</span>
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="Paste FloodGate API key..."
                value={chatCredKeyInput}
                onChange={(e) => setChatCredKeyInput(e.target.value)}
                disabled={savingChatCred}
              />
            </label>
          </form>
        )}
      </AccessibleModal>

      {selectedProjectId && notionApprovalOpen && (
        <NotionApprovalDialog
          key={selectedProjectId}
          projectId={selectedProjectId}
          conversationId={selectedConversationId}
          initialLink={findNotionLink(composerText)}
          onClose={() => setNotionApprovalOpen(false)}
          onChanged={(message) => {
            setActionError(null);
            setActionSuccess(message);
            void onRefreshAll();
          }}
        />
      )}

      {/* Explicit Global Hold Modal (Triggered from Project Details — NOT from chat composer!) */}
      <AccessibleModal
        open={stopHoldModalOpen}
        title="Put project on hold"
        onClose={() => {
          if (!triggeringHold) setStopHoldModalOpen(false);
        }}
        footer={
          <>
            <button type="button" className="btn btn-secondary" disabled={triggeringHold} onClick={() => setStopHoldModalOpen(false)}>
              Cancel
            </button>
            <button
              type="submit"
              form="workspace-stop-hold-form"
              className="btn btn-danger"
              disabled={triggeringHold || !stopHoldStatement.trim()}
              data-testid="confirm-workspace-stop-hold-btn"
            >
              <OctagonAlert size={14} aria-hidden="true" />
              <span>{triggeringHold ? 'Putting on hold…' : 'Put on hold'}</span>
            </button>
          </>
        }
      >
        <div className="banner banner-danger" role="alert">
          <span>
            Background work for this project halts at once and no new work is scheduled. Checkpoints, files and spending records are kept. {ARCHITECT} prepares a revised plan, and only you can release the hold. Chat stays available.
          </span>
        </div>
        <form id="workspace-stop-hold-form" onSubmit={handleTriggerExplicitStopHold} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <label htmlFor="workspace-stop-hold-input" style={{ fontSize: 'var(--fs-xs)', fontWeight: 600 }}>
            What should stop, and what should {ARCHITECT} change?
          </label>
          <textarea
            id="workspace-stop-hold-input"
            rows={3}
            placeholder={`Describe what should stop and what ${ARCHITECT} should change in the revised plan...`}
            value={stopHoldStatement}
            onChange={(e) => setStopHoldStatement(e.target.value)}
            disabled={triggeringHold}
          />
        </form>
      </AccessibleModal>

      {/* Human Decision Approval / Rejection Modal */}
      <AccessibleModal
        open={decisionModal !== null}
        title={
          decisionModal
            ? `${decisionModal.outcome === 'approve' ? 'Approve' : 'Reject'} Task ${decisionModal.decision.task_id}`
            : 'Owner Decision'
        }
        onClose={() => {
          setDecisionModal(null);
          setProofJsonText('');
        }}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setDecisionModal(null);
                setProofJsonText('');
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className={`btn ${decisionModal?.outcome === 'approve' ? 'btn-primary' : 'btn-danger'}`}
              disabled={submittingPriv}
              onClick={handleSubmitDecision}
            >
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>
                {submittingPriv
                  ? 'Verifying…'
                  : decisionModal?.outcome === 'approve'
                  ? 'Confirm Approval'
                  : 'Confirm Rejection'}
              </span>
            </button>
          </>
        }
      >
        {decisionModal && (
          <>
            <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-primary)', lineHeight: 1.52 }}>
              {decisionModal.decision.prompt_summary}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              <label htmlFor="decision-note-input" style={{ fontSize: 'var(--fs-xs)', fontWeight: 600, color: 'var(--text-secondary)' }}>
                Optional decision note
              </label>
              <input
                id="decision-note-input"
                type="text"
                placeholder="Reason or context for this decision..."
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
              />
            </div>
            {(actionError || proofJsonText.trim()) && (
            <details className="tech-details">
              <summary>
                <ChevronRight size={13} aria-hidden="true" />
                <span>Confirm from a terminal instead (fallback)</span>
              </summary>
              <div className="tech-details-body" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <CopyableCommandBlock
                  label="Optional CLI command"
                  command={buildProofCliCommand(
                    operatorKeyPath,
                    stateRoot,
                    'resolve_human_decision',
                    decisionModal.decision.decision_id,
                    ownerActor
                  )}
                />
                <textarea
                  id="decision-proof-json"
                  rows={3}
                  className="mono"
                  placeholder='{"actor_id":"local_owner","action":"resolve_human_decision",...}'
                  value={proofJsonText}
                  onChange={(e) => setProofJsonText(e.target.value)}
                />
              </div>
            </details>
            )}
            {actionError && (
              <div className="banner banner-danger" role="alert">
                <span className="break-anywhere">{actionError}</span>
              </div>
            )}
          </>
        )}
      </AccessibleModal>

      {/* Release Global Hold Modal */}
      <AccessibleModal
        open={releaseHoldModal !== null}
        title="Release Project-Wide Hold"
        onClose={() => {
          setReleaseHoldModal(null);
          setProofJsonText('');
        }}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setReleaseHoldModal(null);
                setProofJsonText('');
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-amber"
              disabled={submittingPriv || !releaseHoldModal?.proposed_plan_hash}
              onClick={handleSubmitReleaseHold}
            >
              <KeyRound size={14} aria-hidden="true" />
              <span>{submittingPriv ? 'Verifying…' : 'Authorize Hold Release'}</span>
            </button>
          </>
        }
      >
        {releaseHoldModal && (
          <>
            <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Authorizing hold release confirms you reviewed {ARCHITECT}&apos;s revised plan and signs a single-use confirmation bound to this hold and plan hash.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              <label htmlFor="release-note-input" style={{ fontSize: 'var(--fs-xs)', fontWeight: 600, color: 'var(--text-secondary)' }}>
                Optional resume note
              </label>
              <input
                id="release-note-input"
                type="text"
                placeholder="Notes on releasing this hold..."
                value={releaseNote}
                onChange={(e) => setReleaseNote(e.target.value)}
              />
            </div>
            {(actionError || proofJsonText.trim()) && (
            <details className="tech-details">
              <summary>
                <ChevronRight size={13} aria-hidden="true" />
                <span>Confirm from a terminal instead (fallback)</span>
              </summary>
              <div className="tech-details-body" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <CopyableCommandBlock
                  label="Optional CLI command"
                  command={buildProofCliCommand(
                    operatorKeyPath,
                    stateRoot,
                    'authorize_global_rejection_resume',
                    releaseHoldModal.hold_id,
                    ownerActor
                  )}
                />
                <textarea
                  id="release-proof-json"
                  rows={3}
                  className="mono"
                  placeholder='{"actor_id":"local_owner","action":"authorize_global_rejection_resume",...}'
                  value={proofJsonText}
                  onChange={(e) => setProofJsonText(e.target.value)}
                />
              </div>
            </details>
            )}
            {actionError && (
              <div className="banner banner-danger" role="alert">
                <span className="break-anywhere">{actionError}</span>
              </div>
            )}
          </>
        )}
      </AccessibleModal>
    </div>
  );
};
