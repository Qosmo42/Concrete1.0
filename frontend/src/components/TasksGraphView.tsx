import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  FileCode2,
  FileDiff,
  GitBranch,
  History,
  MessageSquare,
  Shield,
  ShieldCheck,
  TerminalSquare,
  XCircle,
} from 'lucide-react';
import { orchestratorApi } from '../orchestratorApi';
import {
  ArtifactDiffResponse,
  ArtifactSummaryRecord,
  GrantsResponse,
  HumanDecisionRecord,
  PromotionsResponse,
  ReviewsResponse,
  TaskRecord,
  VerificationRecord,
  WorkerStatusResponse,
} from '../orchestratorTypes';
import { AccessibleModal } from './AccessibleModal';
import { SafeContentRenderer } from './SafeContentRenderer';
import { ARCHITECT, GUIDE } from '../roleNames';

interface TasksGraphViewProps {
  initialTaskId?: string;
  initialArtifactId?: string;
  projectId: string | null;
  projectLabel?: string | null;
  tasks: TaskRecord[];
  artifacts: ArtifactSummaryRecord[];
  verifications: VerificationRecord[];
  reviews: ReviewsResponse | null;
  promotions: PromotionsResponse | null;
  decisions?: HumanDecisionRecord[];
  worker?: WorkerStatusResponse | null;
  grants?: GrantsResponse | null;
  activePolicyExternalAgents?: string[];
  liveConversationEnabled?: boolean;
  hasVerificationContract?: boolean;
  onReturnToChat?: () => void;
  onOpenControls?: () => void;
  onOpenGuide?: () => void;
}

function humanTaskStatus(status: string, assignedRole?: string): { label: string; cls: string } {
  const s = status.toUpperCase();
  if (s === 'COMPLETED') return { label: 'Completed', cls: 'badge-green' };
  if (s === 'SUPERSEDED') return { label: 'Superseded', cls: 'badge-slate' };
  if (s === 'WAITING_FOR_HUMAN') return { label: 'Waiting for your answer', cls: 'badge-amber' };
  if (s === 'AWAITING_HUMAN_APPROVAL') return { label: 'Needs your approval', cls: 'badge-amber' };
  if (s === 'AWAITING_VERIFICATION') return { label: `${ARCHITECT} is reviewing results`, cls: 'badge-blue' };
  if (s === 'IN_PROGRESS' || s === 'NEEDS_CORRECTION') return { label: 'Working', cls: 'badge-blue' };
  if (s === 'PENDING') return { label: 'Queued', cls: 'badge-slate' };
  if (s === 'ROLE_UNAVAILABLE_BLOCKED' && String(assignedRole || '').toLowerCase() === 'sol') {
    return { label: `Blocked because ${ARCHITECT} is unavailable`, cls: 'badge-red' };
  }
  if (s === 'USAGE_LIMITED_PAUSED' || s === 'EXTERNAL_AGENT_UNAVAILABLE_PAUSED' || s === 'PAUSED') {
    return { label: 'Paused', cls: 'badge-amber' };
  }
  if (s.includes('BLOCKED') || s.includes('FAILED') || s.includes('HOLD') || s.includes('QUIESCED') || s === 'SAFE_STOPPED') {
    return { label: 'Blocked', cls: 'badge-red' };
  }
  return { label: status.replace(/_/g, ' ').toLowerCase(), cls: 'badge-amber' };
}

const EXECUTOR_LABELS: Record<string, string> = { codex: 'Codex', claude_code: 'Claude Code', antigravity: 'Antigravity' };

function executorLabel(kind: unknown): string {
  const k = String(kind || '');
  return EXECUTOR_LABELS[k] || k;
}

function routingBasisLabel(basis: unknown): string {
  switch (String(basis || '')) {
    case 'VERIFIED_EVIDENCE':
      return 'Verified record';
    case 'VERIFIED_EXECUTOR_EVIDENCE':
      return 'Verified record';
    case 'SOL_RECOMMENDATION_PROVISIONAL':
      return `${ARCHITECT}'s pick · provisional`;
    case 'OWNER_ORDER_PROVISIONAL':
      return 'Your order · provisional';
    case 'DEFAULT_ORDER_PROVISIONAL':
      return 'Default order · provisional';
    case 'NO_ELIGIBLE_EXECUTOR':
      return 'None eligible';
    default:
      return String(basis || 'Recorded');
  }
}

function modelBasisLabel(basis: unknown): string {
  switch (String(basis || '')) {
    case 'OWNER_PINNED':
      return 'Your pinned model';
    case 'EVIDENCE':
      return 'Verified record';
    case 'BENCHMARK_PROVISIONAL':
      return 'Benchmark · provisional';
    case 'PROVISIONAL_RULE':
      return 'Rule · provisional';
    case 'EXECUTOR_DEFAULT':
      return "Executor's default";
    default:
      return '';
  }
}

/** The chosen executor's candidate entry inside a stored routing decision (quota and model reason live there). */
function chosenCandidate(d: Record<string, unknown>): Record<string, unknown> | undefined {
  const dec = d.decision as Record<string, unknown> | undefined;
  const cands = (dec?.candidates as Array<Record<string, unknown>> | undefined) || [];
  return cands.find((c) => c.agent_kind === d.chosen_agent_kind);
}

function quotaText(q: unknown): string {
  if (!q || typeof q !== 'object') return '';
  const o = q as Record<string, unknown>;
  const rem = typeof o.remaining_fraction === 'number' ? `${Math.round(o.remaining_fraction * 100)}% left` : 'not reported';
  const win = o.limiting_window ? ` (${String(o.limiting_window)} limit)` : '';
  return `${String(o.group || 'Quota')}: ${rem}${win}`;
}

/** Only recorded facts; anything the executor did not report is shown as unavailable, never filled in. */
function runProvenanceRows(run: Record<string, unknown>, decision?: Record<string, unknown>): Array<[string, string]> {
  const reported = run.reported_model_id ? String(run.reported_model_id) : '';
  const requested = run.requested_model_id ? String(run.requested_model_id) : '';
  const requestedText = requested || "Executor's default (no model requested)";
  const actualText = reported
    ? reported === requested || !requested
      ? `${reported} · reported by the executor`
      : `${reported} · reported by the executor, differs from the request`
    : 'Not reported by the executor';
  const origin = String(run.execution_origin || '');
  const execution =
    origin === 'INSTALLED_CLI'
      ? 'Real run of the installed CLI'
      : origin === 'SUBSTITUTE_EXECUTABLE'
      ? 'Simulated: test double or substitute program, not the real CLI'
      : 'Not recorded';
  const usage = run.usage && typeof run.usage === 'object'
    ? Object.entries(run.usage as Record<string, unknown>).map(([k, v]) => `${k.replace(/_/g, ' ')} ${String(v)}`).join(' · ')
    : 'Unavailable';
  const rows: Array<[string, string]> = [
    ['Why this executor', decision ? String(decision.explanation || '') : 'No routing decision recorded'],
    ['Requested model', requestedText],
    ['Actual model', actualText],
    ['Execution', execution],
    ['Provider status', run.provider_status ? String(run.provider_status) : 'Unavailable'],
    ['Usage', usage],
    ['Billing', run.billing_note ? String(run.billing_note) : 'Unavailable'],
    ['Session', run.session_id ? String(run.session_id) : 'Unavailable'],
    ['Run', `${String(run.run_id || '')} · ${String(run.continuation_mode || 'FRESH').replace(/_/g, ' ').toLowerCase()}`],
  ];
  if (run.error_message) rows.push(['Problem', String(run.error_message)]);
  return rows;
}

export const TasksGraphView: React.FC<TasksGraphViewProps> = ({
  initialTaskId,
  initialArtifactId,
  projectId,
  projectLabel,
  tasks,
  artifacts,
  verifications,
  reviews,
  promotions,
  decisions = [],
  worker = null,
  grants = null,
  activePolicyExternalAgents = [],
  liveConversationEnabled = false,
  hasVerificationContract,
  onReturnToChat,
  onOpenControls,
  onOpenGuide,
}) => {
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(initialTaskId ?? tasks[0]?.task_id ?? null);
  const openedInitialDiff = useRef(false);
  const [diffModal, setDiffModal] = useState<ArtifactDiffResponse | null>(null);
  const [diffLoadingId, setDiffLoadingId] = useState<string | null>(null);
  const [diffError, setDiffError] = useState<string | null>(null);

  const effectiveTaskId =
    selectedTaskId && tasks.some((t) => t.task_id === selectedTaskId)
      ? selectedTaskId
      : tasks[0]?.task_id ?? null;

  const selectedTask = tasks.find((t) => t.task_id === effectiveTaskId) || null;

  /** A task's own dependencies plus those from its Notion task's dependencies (kept on the backlog item, not the task). */
  const depsById = useMemo(() => {
    const extra = reviews?.work_item_prerequisites || {};
    const m = new Map<string, string[]>();
    for (const t of tasks) m.set(t.task_id, Array.from(new Set([...(t.dependencies || []), ...(extra[t.task_id] || [])])));
    return m;
  }, [tasks, reviews]);

  const layers = useMemo(() => {
    const byId = new Map<string, TaskRecord>(tasks.map((t) => [t.task_id, t]));
    const depthCache = new Map<string, number>();

    const getDepth = (tid: string, visiting = new Set<string>()): number => {
      if (depthCache.has(tid)) return depthCache.get(tid)!;
      if (visiting.has(tid)) return 0;
      visiting.add(tid);
      const t = byId.get(tid);
      const deps = depsById.get(tid) || [];
      if (!t || deps.length === 0) {
        depthCache.set(tid, 0);
        return 0;
      }
      const d =
        1 +
        Math.max(
          ...deps.map((dep) => (byId.has(dep) ? getDepth(dep, new Set(visiting)) : 0))
        );
      depthCache.set(tid, d);
      return d;
    };

    const grouped = new Map<number, TaskRecord[]>();
    for (const t of tasks) {
      const d = getDepth(t.task_id);
      if (!grouped.has(d)) grouped.set(d, []);
      grouped.get(d)!.push(t);
    }
    return Array.from(grouped.entries()).sort((a, b) => a[0] - b[0]);
  }, [tasks, depsById]);

  const dependentsMap = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const t of tasks) {
      for (const dep of depsById.get(t.task_id) || []) {
        if (!m.has(dep)) m.set(dep, []);
        m.get(dep)!.push(t.task_id);
      }
    }
    return m;
  }, [tasks, depsById]);

  const taskArtifacts = useMemo(
    () => (effectiveTaskId ? artifacts.filter((a) => a.task_id === effectiveTaskId) : artifacts),
    [artifacts, effectiveTaskId]
  );

  const taskVerifications = useMemo(
    () => (effectiveTaskId ? verifications.filter((v) => v.task_id === effectiveTaskId) : verifications),
    [verifications, effectiveTaskId]
  );

  const taskSolReviews = useMemo(
    () => (reviews?.sol_reviews || []).filter((r) => !effectiveTaskId || r.task_id === effectiveTaskId),
    [reviews, effectiveTaskId]
  );

  const taskAgentRuns = useMemo(
    () => (reviews?.external_agent_runs || []).filter((r) => !effectiveTaskId || r.task_id === effectiveTaskId),
    [reviews, effectiveTaskId]
  );

  const taskRoutingDecisions = useMemo(
    () => (reviews?.executor_routing_decisions || []).filter((d) => !effectiveTaskId || d.task_id === effectiveTaskId),
    [reviews, effectiveTaskId]
  );
  const latestDecisionByTask = useMemo(() => {
    const m = new Map<string, Record<string, unknown>>();
    for (const d of reviews?.executor_routing_decisions || []) m.set(String(d.task_id || ''), d);
    return m;
  }, [reviews]);
  const routingById = useMemo(() => {
    const m = new Map<string, Record<string, unknown>>();
    for (const d of reviews?.executor_routing_decisions || []) m.set(String(d.decision_id || ''), d);
    return m;
  }, [reviews]);

  const handleInspectDiff = useCallback(async (artifactId: string) => {
    if (!projectId) return;
    setDiffLoadingId(artifactId);
    setDiffError(null);
    try {
      const diff = await orchestratorApi.getArtifactDiff(projectId, artifactId);
      setDiffModal(diff);
    } catch (err: unknown) {
      setDiffError(err instanceof Error ? err.message : 'Unable to load read-only diff.');
    } finally {
      setDiffLoadingId(null);
    }
  }, [projectId]);

  useEffect(() => {
    if (!initialArtifactId || openedInitialDiff.current || !artifacts.some(artifact => artifact.artifact_id === initialArtifactId)) return;
    openedInitialDiff.current = true;
    void handleInspectDiff(initialArtifactId);
  }, [artifacts, handleInspectDiff, initialArtifactId]);

  if (!projectId) {
    return (
      <div className="page-container">
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxWidth: '580px' }}>
          <h2 style={{ fontSize: 'var(--fs-body)', fontWeight: 650 }}>No project selected</h2>
          <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            Open a local folder or create a sandbox project first to see {GUIDE}, {ARCHITECT}, Codex, and Claude Code activity, task dependencies, diffs, and verification evidence.
          </p>
          {onReturnToChat && (
            <div>
              <button type="button" className="btn btn-primary btn-sm" onClick={onReturnToChat}>
                <MessageSquare size={13} aria-hidden="true" />
                <span>Go to Get Started</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Real runtime-derived 4-agent activity state (strictly attributed to each task's actual assigned_role)
  const tasksById = new Map(tasks.map((t) => [t.task_id, t]));
  const pendingDecisions = decisions.filter((d) => d.status === 'PENDING');
  const pendingClarifications = pendingDecisions.filter(
    (d) => d.decision_kind === 'CLARIFICATION' && d.requires_operator_proof === false
  );
  const pendingApprovals = pendingDecisions.filter(
    (d) => !(d.decision_kind === 'CLARIFICATION' && d.requires_operator_proof === false)
  );

  const lunaTasks = tasks.filter((t) => t.assigned_role === 'luna');
  const lunaDone = lunaTasks.filter((t) => t.status === 'COMPLETED').length;
  const lunaPendingClarifs = pendingClarifications.filter(
    (d) => tasksById.get(d.task_id)?.assigned_role === 'luna'
  );
  const lunaPendingApprovals = pendingApprovals.filter(
    (d) => tasksById.get(d.task_id)?.assigned_role === 'luna'
  );
  const lunaActive = lunaTasks.some((t) => t.status === 'IN_PROGRESS' || t.status === 'NEEDS_CORRECTION');
  const lunaTesting = lunaTasks.some((t) => t.status === 'AWAITING_VERIFICATION');
  const lunaBlocked = lunaTasks.some((t) =>
    ['ROLE_UNAVAILABLE_BLOCKED', 'SAFE_STOPPED', 'BLOCKED', 'FAILED'].includes(String(t.status || '').toUpperCase())
  );
  const lunaWaitingClarif =
    lunaTasks.some((t) => t.status === 'WAITING_FOR_HUMAN') || lunaPendingClarifs.length > 0;
  const lunaNeedsApproval =
    lunaTasks.some((t) => t.status === 'AWAITING_HUMAN_APPROVAL') || lunaPendingApprovals.length > 0;

  const solTasks = tasks.filter((t) => t.assigned_role === 'sol');
  const solDone = solTasks.filter((t) => t.status === 'COMPLETED').length;
  const solPendingClarifs = pendingClarifications.filter(
    (d) => tasksById.get(d.task_id)?.assigned_role === 'sol'
  );
  const solPendingApprovals = pendingApprovals.filter(
    (d) => tasksById.get(d.task_id)?.assigned_role === 'sol'
  );
  const solWaitingClarif =
    solTasks.some((t) => t.status === 'WAITING_FOR_HUMAN') || solPendingClarifs.length > 0;
  const solNeedsApproval =
    solTasks.some((t) => t.status === 'AWAITING_HUMAN_APPROVAL') || solPendingApprovals.length > 0;
  const solTesting = solTasks.some((t) => t.status === 'AWAITING_VERIFICATION');
  const solActive = solTasks.some((t) => t.status === 'IN_PROGRESS' || t.status === 'NEEDS_CORRECTION');
  const solBlocked = solTasks.some((t) =>
    ['ROLE_UNAVAILABLE_BLOCKED', 'SAFE_STOPPED', 'BLOCKED', 'FAILED'].includes(String(t.status || '').toUpperCase())
  );
  const solReviewing = (reviews?.sol_reviews.length ?? 0) > 0 && solActive;
  const hasScopedContract = hasVerificationContract ?? worker?.has_verification_contract ?? true;

  const allExtRuns = reviews?.external_agent_runs || [];
  const codexRuns = allExtRuns.filter((r) => String(r.agent_kind || '').toLowerCase() === 'codex');
  const claudeRuns = allExtRuns.filter((r) => String(r.agent_kind || '').toLowerCase() === 'claude_code');
  const agyRuns = allExtRuns.filter((r) => String(r.agent_kind || '').toLowerCase() === 'antigravity');
  const activeExtGrants = (grants?.external_agent_authorizations || []).filter(
    (g) => String(g.status || '').toUpperCase() === 'ACTIVE'
  );
  const normalizedPolicyAgents = activePolicyExternalAgents.map((a) => String(a || '').toLowerCase());
  const codexAuthorized =
    hasScopedContract &&
    (activeExtGrants.some((g) => JSON.stringify(g).toLowerCase().includes('codex')) ||
      normalizedPolicyAgents.includes('codex'));
  const claudeAuthorized =
    hasScopedContract &&
    (activeExtGrants.some((g) => JSON.stringify(g).toLowerCase().includes('claude_code')) ||
      normalizedPolicyAgents.includes('claude_code'));
  const agyAuthorized =
    hasScopedContract &&
    (activeExtGrants.some((g) => JSON.stringify(g).toLowerCase().includes('antigravity')) ||
      normalizedPolicyAgents.includes('antigravity'));
  const agyPaused = (worker?.external_agent_availability || []).some(
    (a) => String(a.agent_kind || '').toLowerCase() === 'antigravity' && String(a.status || '').toUpperCase() === 'USAGE_LIMITED'
  );
  const agyRunning = agyRuns.some((r) => String(r.status || '').toUpperCase() === 'RUNNING');
  const showAntigravity = agyAuthorized || agyRuns.length > 0;
  const codexPaused = (worker?.external_agent_availability || []).some(
    (a) => String(a.agent_kind || '').toLowerCase() === 'codex' && String(a.status || '').toUpperCase() === 'USAGE_LIMITED'
  );
  const claudePaused = (worker?.external_agent_availability || []).some(
    (a) => String(a.agent_kind || '').toLowerCase() === 'claude_code' && String(a.status || '').toUpperCase() === 'USAGE_LIMITED'
  );

  const codexRunning = codexRuns.some((r) => String(r.status || '').toUpperCase() === 'RUNNING');
  const claudeRunning = claudeRuns.some((r) => String(r.status || '').toUpperCase() === 'RUNNING');
  const workerPlanning = Boolean(worker?.service_running) && tasks.length === 0 && worker?.operator_run_state === 'RUNNING';

  const agentCards = [
    {
      name: ARCHITECT,
      role: 'Engineering Intelligence',
      dot: 'status-dot-amber',
      badge: solBlocked
        ? { text: 'Blocked', cls: 'badge-red' }
        : solNeedsApproval
        ? { text: 'Needs your approval', cls: 'badge-amber' }
        : solWaitingClarif
        ? { text: 'Waiting for your answer', cls: 'badge-amber' }
        : solTesting || solReviewing
        ? { text: `${ARCHITECT} is reviewing results`, cls: 'badge-blue' }
        : workerPlanning
        ? { text: `${ARCHITECT} is planning`, cls: 'badge-blue' }
        : solActive
        ? { text: `${ARCHITECT} is analyzing`, cls: 'badge-blue' }
        : solDone > 0 && solDone === solTasks.length
        ? { text: 'Completed', cls: 'badge-green' }
        : !liveConversationEnabled && solTasks.length === 0
        ? { text: 'Offline', cls: 'badge-slate' }
        : { text: 'Ready', cls: 'badge-slate' },
      summary: solBlocked
        ? `Blocked because ${ARCHITECT} is unavailable`
        : solNeedsApproval
        ? `${solDone}/${solTasks.length} tasks completed · Needs your approval`
        : solWaitingClarif
        ? `${solDone}/${solTasks.length} tasks completed · Waiting for your answer`
        : solTesting || solReviewing
        ? `${ARCHITECT} is reviewing results`
        : workerPlanning
        ? `${ARCHITECT} is planning`
        : solTasks.length > 0
        ? `${solDone}/${solTasks.length} tasks completed · ${reviews?.sol_reviews.length ?? 0} reviews`
        : !hasScopedContract
        ? 'Read-only analysis & planning (no verification_contract.json)'
        : 'Owns analysis, planning, review & next-step decisions',
      detail: 'glm-5.4 (provisional · no enabled fallback)',
    },
    {
      name: GUIDE,
      role: 'Conversation & Coordination',
      dot: 'status-dot-luna',
      badge: lunaBlocked
        ? { text: 'Blocked', cls: 'badge-red' }
        : lunaNeedsApproval
        ? { text: 'Needs your approval', cls: 'badge-amber' }
        : lunaWaitingClarif
        ? { text: 'Waiting for your answer', cls: 'badge-amber' }
        : lunaTesting || lunaActive || workerPlanning || codexRunning || claudeRunning || agyRunning
        ? { text: 'Passing info', cls: 'badge-blue' }
        : !liveConversationEnabled
        ? { text: 'Offline', cls: 'badge-slate' }
        : { text: 'Bridge ready', cls: 'badge-slate' },
      summary: lunaTesting || lunaActive || workerPlanning || codexRunning || claudeRunning || agyRunning
        ? `${GUIDE} is passing information`
        : `Talks with you and hands engineering work to ${ARCHITECT}`,
      detail: 'deepseek-v4.1-flash (fallback: glm-5.3-flash)',
    },
    {
      name: 'Codex',
      role: 'Execution Agent',
      dot: codexAuthorized ? 'status-dot-green' : 'status-dot-slate',
      badge: codexPaused
        ? { text: 'Waiting', cls: 'badge-amber' }
        : codexRunning
        ? { text: 'Working', cls: 'badge-blue' }
        : !hasScopedContract
        ? { text: 'Blocked', cls: 'badge-slate' }
        : codexAuthorized
        ? { text: 'Authorized', cls: 'badge-green' }
        : { text: 'Offline', cls: 'badge-slate' },
      summary: codexRunning
        ? 'An execution agent is working'
        : codexRuns.length > 0
        ? `${codexRuns.length} runs recorded · results return to ${ARCHITECT}`
        : !hasScopedContract
        ? 'Blocked without scoped verification_contract.json'
        : codexAuthorized
        ? 'Enabled in active project policy'
        : 'Not enabled in project policy',
      detail: worker?.service_running ? 'Local worker active' : 'Local worker stopped',
    },
    {
      name: 'Claude Code',
      role: 'Execution Agent',
      dot: claudeAuthorized ? 'status-dot-green' : 'status-dot-slate',
      badge: claudePaused
        ? { text: 'Waiting', cls: 'badge-amber' }
        : claudeRunning
        ? { text: 'Working', cls: 'badge-blue' }
        : !hasScopedContract
        ? { text: 'Blocked', cls: 'badge-slate' }
        : claudeAuthorized
        ? { text: 'Authorized', cls: 'badge-green' }
        : { text: 'Offline', cls: 'badge-slate' },
      summary: claudeRunning
        ? 'An execution agent is working'
        : claudeRuns.length > 0
        ? `${claudeRuns.length} runs recorded · results return to ${ARCHITECT}`
        : !hasScopedContract
        ? 'Blocked without scoped verification_contract.json'
        : claudeAuthorized
        ? 'Enabled in active project policy'
        : 'Not enabled in project policy',
      detail: worker?.pending_handoffs.length ? `${worker.pending_handoffs.length} pending handoff` : '0 pending handoffs',
    },
    ...(showAntigravity
      ? [
          {
            name: 'Antigravity',
            role: 'Execution Agent',
            dot: agyAuthorized ? 'status-dot-green' : 'status-dot-slate',
            badge: agyPaused
              ? { text: 'Waiting', cls: 'badge-amber' }
              : agyRunning
              ? { text: 'Working', cls: 'badge-blue' }
              : !hasScopedContract
              ? { text: 'Blocked', cls: 'badge-slate' }
              : agyAuthorized
              ? { text: 'Authorized', cls: 'badge-green' }
              : { text: 'Offline', cls: 'badge-slate' },
            summary: agyRunning
              ? 'An execution agent is working'
              : agyRuns.length > 0
              ? `${agyRuns.length} runs recorded · results return to ${ARCHITECT}`
              : 'Enabled in active project policy',
            detail: 'agy CLI · runs only with a confirmed sign-in',
          },
        ]
      : []),
  ];

  const completedTasksCount = tasks.filter((t) => t.status === 'COMPLETED').length;
  const blockedTasksCount = tasks.filter((t) => humanTaskStatus(t.status, t.assigned_role).label.startsWith('Blocked')).length;
  const runningRun = allExtRuns.find((r) => String(r.status || '').toUpperCase() === 'RUNNING');
  const nowText = runningRun
    ? `Now: ${String(runningRun.task_id || '')} with ${executorLabel(runningRun.agent_kind)}${
        runningRun.requested_model_id ? ` (${String(runningRun.requested_model_id)})` : ''
      }.`
    : '';
  const tasksNextStepText =
    tasks.length === 0
      ? `No task plan exists yet. Describe your goal in Chat and ${ARCHITECT} will plan it.`
      : pendingDecisions.length > 0
      ? `${completedTasksCount} of ${tasks.length} tasks done, with ${pendingDecisions.length} item${pendingDecisions.length > 1 ? 's' : ''} waiting for your input in Chat. Select any task below to inspect its scope, diffs, and test checks.`
      : completedTasksCount === tasks.length
      ? `All ${tasks.length} tasks are completed and verified. Click any task below to review proposed diffs, test runs, and ${ARCHITECT}'s final review.`
      : `${completedTasksCount} of ${tasks.length} tasks completed. Select any task card below to see files in scope, diffs, verification checks, and agent runs.`;

  return (
    <div className="page-container">
      {/* Clean Editorial Header (Zero Boxed Gradient Banners, Zero Duplicated Nav) */}
      <header className="page-header" aria-label="Tasks and evidence overview" data-testid="tasks-orientation-banner">
        <div className="page-header-main">
          <h1 className="page-title">Tasks &amp; Evidence</h1>
          <p className="page-subtitle">
            {tasksNextStepText}
            {blockedTasksCount > 0 ? ` ${blockedTasksCount} blocked.` : ''}
            {nowText ? ` ${nowText}` : ''}
          </p>
        </div>
        <div className="page-header-actions">
          {onOpenControls && (
            <button type="button" className="btn btn-secondary" onClick={onOpenControls}>
              <Shield size={14} aria-hidden="true" />
              <span>Permissions &amp; Agents</span>
            </button>
          )}
        </div>
      </header>

      {diffError && (
        <div className="banner banner-danger" role="alert">
          <span className="break-anywhere">{diffError}</span>
        </div>
      )}

      {/* 1. Unified 4-Column Team Summary Strip (Single Clean Surface + Vertical Hairlines) */}
      <section aria-labelledby="agents-activity-heading" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
          <h2 id="agents-activity-heading" className="section-heading">
            <span>Team Status</span>
          </h2>
          <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
            {ARCHITECT} plans &amp; reviews · {GUIDE} talks with you &amp; hands off ·{' '}
            {showAntigravity ? 'Codex, Claude Code & Antigravity execute scoped tasks' : 'Codex & Claude Code execute scoped tasks'}
          </span>
        </div>

        <div className={agentCards.length === 5 ? 'summary-strip summary-strip-5' : 'summary-strip'}>
          {agentCards.map((ag) => {
            const isExecAgent = ag.name === 'Codex' || ag.name === 'Claude Code' || ag.name === 'Antigravity';
            const canPromptEnable = isExecAgent && (ag.badge.text === 'Offline' || ag.badge.text === 'Blocked') && Boolean(onOpenControls);
            return (
              <div key={ag.name} className="summary-cell">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontWeight: 600, fontSize: 'var(--fs-sm)' }}>
                    <span className={`status-dot ${ag.dot}`} aria-hidden="true" />
                    <span>{ag.name}</span>
                  </span>
                  <span className={`badge ${ag.badge.cls}`}>{ag.badge.text}</span>
                </div>
                <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 550, color: 'var(--text-muted)' }}>{ag.role}</div>
                <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)', lineHeight: 1.44, marginTop: '2px' }}>{ag.summary}</div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginTop: 'auto', paddingTop: '6px' }}>
                  <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--text-faint)' }} className="mono">
                    {ag.detail}
                  </span>
                  {canPromptEnable && onOpenControls && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ height: '24px', padding: '0 6px', fontSize: 'var(--fs-xs)' }}
                      onClick={onOpenControls}
                    >
                      Configure →
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Structured Task List + Inspection Split (Replaces Nested Cards-Inside-Cards) */}
      <section aria-labelledby="dag-heading" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
          <h2 id="dag-heading" className="section-heading">
            <GitBranch size={15} color="var(--accent-primary)" aria-hidden="true" />
            <span>Task Plan ({tasks.length})</span>
          </h2>
          {tasks.length > 0 && (
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
              Ordered by dependency stage · Click a task to inspect scope, diffs, and verification
            </span>
          )}
        </div>

        {tasks.length === 0 ? (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '22px' }}>
            <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--fs-sm)', lineHeight: 1.55, maxWidth: '62ch' }}>
              No tasks have been planned for this project yet. Once {ARCHITECT} generates a task plan, each step, its dependencies, proposed diffs, and isolated verification checks will appear here.
            </p>
            {onReturnToChat && (
              <div>
                <button type="button" className="btn btn-primary btn-sm" onClick={onReturnToChat}>
                  <MessageSquare size={13} aria-hidden="true" />
                  <span>Open Chat</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="structured-list">
            {layers.map(([depth, layerTasks]) => (
              <div key={depth}>
                <div
                  className="section-label"
                  style={{
                    padding: '8px 16px',
                    background: 'var(--bg-canvas)',
                    borderBottom: '1px solid var(--border-subtle)',
                  }}
                >
                  Stage {depth + 1} {depth === 0 ? '· Starting tasks' : '· Dependent tasks'}
                </div>
                {layerTasks.map((t) => {
                  const selected = t.task_id === effectiveTaskId;
                  const unlocks = dependentsMap.get(t.task_id) || [];
                  const st = humanTaskStatus(t.status, t.assigned_role);
                  return (
                    <button
                      key={t.task_id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setSelectedTaskId(t.task_id)}
                      className={`structured-row structured-row-clickable ${selected ? 'structured-row-selected' : ''}`}
                      style={{ flexWrap: 'wrap' }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0, flex: '1 1 300px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span className="mono" style={{ fontWeight: 600, fontSize: 'var(--fs-xs)', color: 'var(--accent-ink)' }}>
                            {t.task_id}
                          </span>
                          <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 550, color: 'var(--text-primary)' }} className="break-anywhere">
                            {t.title}
                          </span>
                        </div>
                        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
                          {(depsById.get(t.task_id) || []).length > 0 ? `After ${(depsById.get(t.task_id) || []).join(', ')}` : 'No prerequisites'}
                          {unlocks.length > 0 ? ` · Unlocks ${unlocks.join(', ')}` : ''}
                          {latestDecisionByTask.get(t.task_id)?.chosen_agent_kind
                            ? ` · ${executorLabel(latestDecisionByTask.get(t.task_id)?.chosen_agent_kind)}${
                                latestDecisionByTask.get(t.task_id)?.chosen_model_id ? ` (${String(latestDecisionByTask.get(t.task_id)?.chosen_model_id)})` : ''
                              }`
                            : ''}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span className={`badge ${t.assigned_role === 'luna' ? 'badge-blue' : 'badge-slate'}`}>
                          {t.assigned_role === 'luna' ? GUIDE : ARCHITECT}
                        </span>
                        {t.recommended_execution_agent && t.recommended_execution_agent !== 'none' && (
                          <span className="badge badge-blue">
                            {executorLabel(t.recommended_execution_agent)}
                          </span>
                        )}
                        {t.requires_human_approval && <span className="badge badge-amber">Owner gate</span>}
                        <span className={`badge ${st.cls}`}>{st.label}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Selected Task Inspector & Progressive Evidence */}
      {tasks.length > 0 && (
        <div className="tasks-layout">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
            <section className="card" aria-labelledby="task-inspector-heading">
              <div className="card-header">
                <h2 id="task-inspector-heading" className="card-title">
                  <FileCode2 size={16} color="var(--accent-primary)" aria-hidden="true" />
                  <span>{selectedTask ? `Task ${selectedTask.task_id}` : 'Task Details'}</span>
                </h2>
                {selectedTask && (
                  <span className={`badge ${humanTaskStatus(selectedTask.status, selectedTask.assigned_role).cls}`}>
                    {humanTaskStatus(selectedTask.status, selectedTask.assigned_role).label}
                  </span>
                )}
              </div>

              {selectedTask ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: 'var(--fs-sm)' }}>
                  <div style={{ fontWeight: 600, fontSize: 'var(--fs-body-sm)' }}>{selectedTask.title}</div>
                  <SafeContentRenderer content={selectedTask.description} />

                  <div>
                    <div className="section-label" style={{ marginBottom: '5px' }}>Files in scope</div>
                    {selectedTask.scope_paths.length === 0 ? (
                      <span style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-xs)' }}>
                        No writable file paths (design / planning task).
                      </span>
                    ) : (
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {selectedTask.scope_paths.map((sp) => (
                          <span key={sp} className="badge badge-blue mono">
                            {sp}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <details className="tech-details">
                    <summary>
                      <ChevronRight size={13} aria-hidden="true" />
                      <span>Technical task metadata (revision &amp; scope hash)</span>
                    </summary>
                    <div className="tech-details-body">
                      <div className="tech-kv">
                        <span className="tech-kv-k">Task revision</span>
                        <span className="tech-kv-v">{selectedTask.task_revision}</span>
                      </div>
                      {selectedTask.recommended_execution_agent && selectedTask.recommended_execution_agent !== 'none' && (
                        <div className="tech-kv">
                          <span className="tech-kv-k">Recommended execution agent</span>
                          <span className="tech-kv-v">
                            {selectedTask.recommended_execution_agent === 'claude_code'
                              ? 'Claude Code'
                              : selectedTask.recommended_execution_agent === 'codex'
                              ? 'Codex'
                              : selectedTask.recommended_execution_agent}
                          </span>
                        </div>
                      )}
                      <div className="tech-kv">
                        <span className="tech-kv-k">Executions / corrections</span>
                        <span className="tech-kv-v">
                          {selectedTask.execution_count} runs · {selectedTask.correction_count} corrections
                        </span>
                      </div>
                      <div className="tech-kv">
                        <span className="tech-kv-k">Raw status</span>
                        <span className="tech-kv-v">{selectedTask.status}</span>
                      </div>
                      <div className="tech-kv">
                        <span className="tech-kv-k">Scope hash</span>
                        <span className="tech-kv-v">{selectedTask.scope_hash}</span>
                      </div>
                    </div>
                  </details>
                </div>
              ) : (
                <div style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-sm)' }}>
                  Select a task above to inspect its scope and evidence.
                </div>
              )}
            </section>

            <section className="card" aria-labelledby="artifacts-heading">
              <div className="card-header">
                <h2 id="artifacts-heading" className="card-title">
                  <FileDiff size={16} color="var(--accent-purple)" aria-hidden="true" />
                  <span>Proposals &amp; Diffs ({taskArtifacts.length})</span>
                </h2>
              </div>

              {taskArtifacts.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-xs)' }}>
                  No proposals recorded for this task yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {taskArtifacts.map((a) => (
                    <div
                      key={a.artifact_id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-sm)',
                        backgroundColor: 'var(--bg-inset)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span className={`badge ${a.role === 'sol' ? 'badge-amber' : 'badge-purple'}`}>
                            {a.role === 'sol' ? ARCHITECT : GUIDE}
                          </span>
                          <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 500, color: 'var(--text-primary)' }}>
                            {a.decision_summary || 'Recorded proposal'}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={diffLoadingId === a.artifact_id}
                          onClick={() => handleInspectDiff(a.artifact_id)}
                        >
                          <FileDiff size={13} aria-hidden="true" />
                          <span>{diffLoadingId === a.artifact_id ? 'Loading...' : 'View Diff'}</span>
                        </button>
                      </div>
                      <details className="tech-details">
                        <summary>
                          <ChevronRight size={12} aria-hidden="true" />
                          <span>Artifact integrity &amp; provenance</span>
                        </summary>
                        <div className="tech-details-body">
                          <div className="tech-kv">
                            <span className="tech-kv-k">Artifact ID</span>
                            <span className="tech-kv-v">{a.artifact_id}</span>
                          </div>
                          <div className="tech-kv">
                            <span className="tech-kv-k">SHA-256</span>
                            <span className="tech-kv-v">{a.content_sha256}</span>
                          </div>
                          <div className="tech-kv">
                            <span className="tech-kv-k">Model / Origin</span>
                            <span className="tech-kv-v">{a.model_id} · {a.response_origin}</span>
                          </div>
                        </div>
                      </details>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
            <section className="card" aria-labelledby="verifications-heading">
              <div className="card-header">
                <h2 id="verifications-heading" className="card-title">
                  <ShieldCheck size={16} color="var(--accent-green)" aria-hidden="true" />
                  <span>Verification Evidence ({taskVerifications.length})</span>
                </h2>
              </div>

              {taskVerifications.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-xs)' }}>
                  No verification checks recorded for this task yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {taskVerifications.map((v) => (
                    <div
                      key={v.verification_id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-sm)',
                        backgroundColor: 'var(--bg-inset)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 600 }}>
                          {v.passed ? 'Verification passed' : 'Verification failed'}
                        </span>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <span className={`badge ${v.passed ? 'badge-green' : 'badge-red'}`}>
                            {v.passed ? <CheckCircle2 size={11} aria-hidden="true" /> : <XCircle size={11} aria-hidden="true" />}
                            <span>{v.passed ? 'Passed' : 'Failed'}</span>
                          </span>
                          <span className={`badge ${v.security_checks_passed ? 'badge-green' : 'badge-red'}`}>
                            {v.security_checks_passed ? 'Security OK' : 'Security issue'}
                          </span>
                        </div>
                      </div>
                      {v.blockers && v.blockers.length > 0 && (
                        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--accent-red-ink)' }} className="break-anywhere">
                          {v.blockers.join(' · ')}
                        </div>
                      )}
                      <details className="tech-details">
                        <summary>
                          <ChevronRight size={12} aria-hidden="true" />
                          <span>Verification record &amp; checkpoints</span>
                        </summary>
                        <div className="tech-details-body">
                          <div className="tech-kv">
                            <span className="tech-kv-k">Verification ID</span>
                            <span className="tech-kv-v">{v.verification_id}</span>
                          </div>
                          <div className="tech-kv">
                            <span className="tech-kv-k">Artifact / turn</span>
                            <span className="tech-kv-v">{v.artifact_id || '—'} · turn {v.turn_index}</span>
                          </div>
                        </div>
                      </details>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card" aria-labelledby="reviews-heading">
              <div className="card-header">
                <h2 id="reviews-heading" className="card-title">
                  <TerminalSquare size={16} color="var(--accent-sol)" aria-hidden="true" />
                  <span>{ARCHITECT} Reviews &amp; Agent Runs</span>
                </h2>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: 'var(--fs-xs)' }}>
                <div>
                  <div className="section-label" style={{ marginBottom: '5px' }}>
                    {ARCHITECT} Engineering Decisions ({taskSolReviews.length})
                  </div>
                  {taskSolReviews.length === 0 ? (
                    <div style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-xs)' }}>No {ARCHITECT} review artifacts for this task.</div>
                  ) : (
                    taskSolReviews.map((sr) => (
                      <div key={sr.artifact_id} style={{ padding: '8px 10px', background: 'var(--bg-inset)', borderRadius: '6px', marginBottom: '6px' }}>
                        <div style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{sr.decision_summary}</div>
                        <div className="mono" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', marginTop: '3px' }}>
                          {sr.model_id} · {sr.response_origin}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {taskRoutingDecisions.length > 0 && (
                  <div>
                    <div className="section-label" style={{ marginBottom: '5px' }}>
                      Executor Choices ({taskRoutingDecisions.length})
                    </div>
                    {taskRoutingDecisions.map((d, idx) => (
                      <div key={String(d.decision_id || idx)} style={{ padding: '8px 10px', background: 'var(--bg-inset)', borderRadius: '6px', marginBottom: '6px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 600 }}>{executorLabel(d.chosen_agent_kind) || 'No executor'}</span>
                          <span className={`badge ${d.provisional ? 'badge-amber' : 'badge-slate'}`}>{routingBasisLabel(d.basis)}</span>
                        </div>
                        {d.chosen_agent_kind ? (
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap', marginTop: '3px' }}>
                            <span className="mono break-anywhere" style={{ fontSize: 'var(--fs-xs)' }}>
                              {d.chosen_model_id ? String(d.chosen_model_id) : "Executor's default model"}
                            </span>
                            {modelBasisLabel(d.model_basis) && (
                              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>{modelBasisLabel(d.model_basis)}</span>
                            )}
                          </div>
                        ) : null}
                        <div style={{ color: 'var(--text-secondary)', marginTop: '3px' }} className="break-anywhere">
                          {String(d.explanation || '')}
                        </div>
                        <div className="mono" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', marginTop: '3px' }}>
                          {String(d.trigger || '').replace(/_/g, ' ').toLowerCase()} · {String(d.outcome || 'in progress').replace(/_/g, ' ').toLowerCase()}
                          {quotaText(chosenCandidate(d)?.model_quota) ? ` · ${quotaText(chosenCandidate(d)?.model_quota)}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <div className="section-label" style={{ marginBottom: '5px' }}>
                    External Coding Agent Runs ({taskAgentRuns.length})
                  </div>
                  {taskAgentRuns.length === 0 ? (
                    <div style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-xs)' }}>No external agent runs recorded.</div>
                  ) : (
                    taskAgentRuns.map((run, idx) => {
                      const decision = routingById.get(String(run.routing_decision_id || ''));
                      return (
                        <div key={String(run.run_id || idx)} style={{ padding: '8px 10px', background: 'var(--bg-inset)', borderRadius: '6px', marginBottom: '6px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 600 }}>
                              {executorLabel(run.agent_kind) || 'Agent'}
                              <span className="mono" style={{ fontWeight: 400, fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
                                {' · '}
                                {String(run.reported_model_id || run.requested_model_id || 'default model')}
                              </span>
                            </span>
                            <span className={`badge ${String(run.status || '').toUpperCase() === 'RUNNING' ? 'badge-blue' : 'badge-slate'}`}>
                              {String(run.status || 'recorded').replace(/_/g, ' ').toLowerCase()}
                            </span>
                          </div>
                          <details className="tech-details">
                            <summary>
                              <ChevronRight size={12} aria-hidden="true" />
                              <span>Model, execution &amp; usage</span>
                            </summary>
                            <div className="tech-details-body">
                              {runProvenanceRows(run, decision).map(([k, v]) => (
                                <div className="tech-kv" key={k}>
                                  <span className="tech-kv-k">{k}</span>
                                  <span className="tech-kv-v break-anywhere">{v}</span>
                                </div>
                              ))}
                            </div>
                          </details>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </section>

            <section className="card" aria-labelledby="promotions-heading">
              <div className="card-header">
                <h2 id="promotions-heading" className="card-title">
                  <History size={16} color="var(--accent-primary)" aria-hidden="true" />
                  <span>Promotion History ({promotions?.promotion_journals.length ?? 0})</span>
                </h2>
              </div>
              {!promotions || promotions.promotion_journals.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-xs)' }}>
                  No workspace file promotions recorded yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: 'var(--fs-xs)' }}>
                  {promotions.promotion_journals.slice(-8).map((pj, idx) => (
                    <div key={String(pj.journal_id || idx)} style={{ padding: '8px 10px', background: 'var(--bg-inset)', borderRadius: '6px', display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                      <span>Task {String(pj.task_id || '')}</span>
                      <span className="badge badge-slate">{String(pj.status || 'recorded')}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Read-Only Artifact Diff Modal */}
      <AccessibleModal
        open={diffModal !== null}
        title={diffModal ? `Read-Only Diff — Task ${diffModal.task_id || diffModal.artifact_id}` : 'Read-Only Diff'}
        onClose={() => setDiffModal(null)}
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setDiffModal(null)}>
            Close
          </button>
        }
      >
        {diffModal && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <span className="badge badge-green">Integrity verified</span>
              <span className="badge badge-blue">Read-only preview</span>
              <span className="badge badge-slate">{diffModal.model_id}</span>
            </div>
            {diffModal.file_diffs.length === 0 ? (
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-secondary)' }}>
                No file edits in this proposal. Previewing payload:
                <div style={{ marginTop: '8px', background: 'var(--bg-inset)', padding: '10px', borderRadius: '6px' }}>
                  <SafeContentRenderer content={diffModal.payload_preview} />
                </div>
              </div>
            ) : (
              diffModal.file_diffs.map((fd) => (
                <div key={fd.relative_path} style={{ border: '1px solid var(--border-subtle)', borderRadius: '6px', overflow: 'hidden' }}>
                  <div style={{ padding: '7px 10px', background: 'var(--bg-secondary)', display: 'flex', justifyContent: 'space-between', gap: '8px', fontSize: 'var(--fs-xs)' }}>
                    <span className="mono">{fd.relative_path}</span>
                    <span className={`badge ${fd.status === 'PATH_OUTSIDE_WORKSPACE_BLOCKED' ? 'badge-red' : 'badge-blue'}`}>
                      {fd.status}
                    </span>
                  </div>
                  <div style={{ background: 'var(--bg-inset)', overflowX: 'auto', padding: '8px 0', fontSize: 'var(--fs-xs)' }} className="mono">
                    {fd.unified_diff ? (
                      fd.unified_diff.split('\n').map((line, i) => {
                        const cls = line.startsWith('+') && !line.startsWith('+++')
                          ? 'diff-line diff-add'
                          : line.startsWith('-') && !line.startsWith('---')
                          ? 'diff-line diff-del'
                          : line.startsWith('@@')
                          ? 'diff-line diff-hunk'
                          : 'diff-line';
                        return (
                          <div key={i} className={cls}>
                            {line || ' '}
                          </div>
                        );
                      })
                    ) : (
                      <div style={{ padding: '0 12px', color: 'var(--text-muted)' }}>No textual diff lines.</div>
                    )}
                  </div>
                </div>
              ))
            )}
            <details className="tech-details">
              <summary>
                <ChevronRight size={12} aria-hidden="true" />
                <span>Artifact hash &amp; provenance</span>
              </summary>
              <div className="tech-details-body">
                <div className="tech-kv">
                  <span className="tech-kv-k">Artifact ID</span>
                  <span className="tech-kv-v">{diffModal.artifact_id}</span>
                </div>
                <div className="tech-kv">
                  <span className="tech-kv-k">SHA-256</span>
                  <span className="tech-kv-v">{diffModal.content_sha256}</span>
                </div>
              </div>
            </details>
          </div>
        )}
      </AccessibleModal>
    </div>
  );
};
