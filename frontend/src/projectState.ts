/**
 * Single source of truth for how project state is described to the owner.
 *
 * The owner-approved model keeps independent dimensions separate (never merged into one enum):
 *   - Current response      → Stop generation (composer only)
 *   - Background work       → RUNNING (normal) · PAUSED · STOPPED   (chat stays available)
 *   - AI access             → Active · Suspended (policy pause) · Revoked (all paid calls stop, incl. chat)
 *   - Project hold          → GLOBAL_HUMAN_REJECTION_HOLD, released only explicitly by the owner
 * Role identities: Luna = Communication & Handoff Bridge, Sol = Principal Intelligence.
 * Spending: no local caps (owner decision 2026-12-07); actual spend stays fully visible.
 */
import type {
  GlobalHoldRecord,
  ProjectOverviewResponse,
  ProviderBalanceSnapshot,
  RoutingResponse,
  WorkerStatusResponse,
} from './orchestratorTypes';
import { ARCHITECT, GUIDE } from './roleNames';

export type Tone = 'active' | 'waiting' | 'paused' | 'idle' | 'danger' | 'success';

export const ROLE_COPY = {
  luna: {
    name: GUIDE,
    title: 'Conversation & Coordination',
    summary: `Understands your requests, keeps the context, talks with you and coordinates the work. Hands engineering to the ${ARCHITECT}.`,
  },
  sol: {
    name: ARCHITECT,
    title: 'Engineering Intelligence',
    summary: 'Reasons, plans, delegates, reviews and verifies the engineering work, always within the permissions you grant.',
  },
} as const;

// ---------------------------------------------------------------------------
// Background work (autonomous worker)
// ---------------------------------------------------------------------------

export type BackgroundWorkState =
  | 'working'
  | 'waiting'
  | 'needs_permission'
  | 'blocked'
  | 'paused'
  | 'stopped'
  | 'finished'
  | 'idle'
  | 'held';

export interface BackgroundWorkView {
  state: BackgroundWorkState;
  label: string;
  detail: string;
  tone: Tone;
  serviceRunning: boolean;
  /** Approved semantics: PAUSED and STOPPED never block manual conversation. */
  canPause: boolean;
  canResume: boolean;
  canStop: boolean;
  canStart: boolean;
}

type WorkerLike =
  | Pick<WorkerStatusResponse, 'service_running' | 'operator_run_state' | 'latest_worker'>
  | ProjectOverviewResponse['worker']
  | null
  | undefined;

export function describeBackgroundWork(worker: WorkerLike, activeHold: GlobalHoldRecord | null): BackgroundWorkView {
  const running = Boolean(worker?.service_running);
  const runState = String(worker?.operator_run_state || '').toUpperCase();
  const latest = String(((worker?.latest_worker as Record<string, unknown> | null) || {}).status || '').toUpperCase();
  const base = { serviceRunning: running, canPause: false, canResume: false, canStop: running, canStart: !running };

  if (activeHold?.status === 'HOLD_REQUESTED') {
    return {
      ...base,
      state: 'held',
      label: 'Stopping…',
      detail: 'Your stop is saved and no new work starts. Verified files are still being written, so it is not confirmed yet.',
      tone: 'danger',
      canStart: false,
    };
  }
  if (activeHold) {
    return {
      ...base,
      state: 'held',
      label: 'On hold',
      detail: 'Project hold is active: no new work is scheduled until you release it.',
      tone: 'danger',
      canStart: false,
    };
  }
  if (!running) {
    if (latest === 'COMPLETED_VERIFIED') {
      return { ...base, state: 'finished', label: 'Completed · verified', detail: 'All planned work finished and passed verification. Chat is available.', tone: 'success' };
    }
    if (runState === 'STOPPED') {
      return { ...base, state: 'stopped', label: 'Stopped', detail: `Background work is stopped. Chat with ${GUIDE} and ${ARCHITECT} stays available.`, tone: 'idle' };
    }
    return { ...base, state: 'idle', label: 'Ready', detail: 'Ready for your messages. No background work is running.', tone: 'idle' };
  }
  if (runState === 'PAUSED' || latest === 'PAUSED') {
    return {
      ...base,
      state: 'paused',
      label: 'Paused',
      detail: `Background work is paused with every checkpoint kept. Chat with ${GUIDE} and ${ARCHITECT} stays available.`,
      tone: 'paused',
      canResume: true,
    };
  }
  if (latest === 'IDLE_NO_AUTHORIZATION') {
    return {
      ...base,
      state: 'needs_permission',
      label: 'Needs permission',
      detail: 'The worker is running but the project permissions do not allow planning or execution yet.',
      tone: 'waiting',
      canPause: true,
    };
  }
  if (latest === 'AWAITING_HUMAN_APPROVAL') {
    return {
      ...base,
      state: 'waiting',
      label: 'Awaiting your approval',
      detail: 'A task is waiting for your answer or approval; independent work continues where possible.',
      tone: 'waiting',
      canPause: true,
    };
  }
  if (latest === 'WAITING_FOR_EVENT') {
    return {
      ...base,
      state: 'waiting',
      label: 'Waiting',
      detail: 'Waiting for the next task to become ready. Closing this window will not stop it.',
      tone: 'waiting',
      canPause: true,
    };
  }
  if (latest === 'SAFE_STOPPED' || latest === 'GLOBAL_HOLD') {
    return {
      ...base,
      state: 'blocked',
      label: 'Stopped safely',
      detail: 'Work stopped at a safe checkpoint (for example, no safe model route). See Activity for the reason.',
      tone: 'danger',
      canPause: true,
    };
  }
  if (latest === 'COMPLETED_VERIFIED') {
    return { ...base, state: 'finished', label: 'Completed · verified', detail: 'All planned work finished and passed verification.', tone: 'success', canPause: true };
  }
  return {
    ...base,
    state: 'working',
    label: 'Working',
    detail: 'Working in the background. Closing this window will not stop it.',
    tone: 'active',
    canPause: true,
  };
}

// ---------------------------------------------------------------------------
// AI access (project execution policy)
// ---------------------------------------------------------------------------

export type AiAccessState = 'active' | 'suspended' | 'revoked';

export interface AiAccessView {
  state: AiAccessState;
  label: string;
  detail: string;
  tone: Tone;
  chatAvailable: boolean;
}

export function describeAiAccess(latestPolicyStatus: string | null | undefined): AiAccessView {
  const s = String(latestPolicyStatus || '').toUpperCase();
  if (s === 'REVOKED') {
    return {
      state: 'revoked',
      label: 'AI access revoked',
      detail: 'All paid AI calls for this project are stopped, including chat.',
      tone: 'danger',
      chatAvailable: false,
    };
  }
  if (s === 'PAUSED') {
    return {
      state: 'suspended',
      label: 'AI access suspended',
      detail: 'Paid AI calls for this project, including chat, are suspended until you restore access.',
      tone: 'paused',
      chatAvailable: false,
    };
  }
  return {
    state: 'active',
    label: 'AI access active',
    detail: `${GUIDE} and ${ARCHITECT} can answer in chat and work within this project’s permissions.`,
    tone: 'success',
    chatAvailable: true,
  };
}

// ---------------------------------------------------------------------------
// Provider / route health (read-only, from local evidence; never probes)
// ---------------------------------------------------------------------------

export interface ProviderHealthView {
  tone: 'ok' | 'warn' | 'danger' | 'unknown';
  label: string;
  detail: string;
}

function roleForModel(routing: RoutingResponse | null | undefined, modelId: string): 'luna' | 'sol' | null {
  if (!routing) return null;
  const fr = routing.frozen_routing;
  if (fr.sol.enabled_route_chain.includes(modelId) || fr.sol.primary.model_id === modelId) return 'sol';
  if (fr.luna.enabled_route_chain.includes(modelId) || fr.luna.primary.model_id === modelId) return 'luna';
  return null;
}

export function describeProviderHealth(routing: RoutingResponse | null | undefined): ProviderHealthView {
  if (!routing) return { tone: 'unknown', label: 'Provider status unknown', detail: 'No routing information loaded yet.' };
  const troubled = (routing.persisted_route_states || []).filter((rs) => {
    const st = String(rs.availability_status || '').toUpperCase();
    return st !== 'AVAILABLE' && st !== 'VERIFIED';
  });
  const solPrimary = routing.frozen_routing.sol.primary.model_id;
  const lunaPrimary = routing.frozen_routing.luna.primary.model_id;
  const solDown = troubled.some((rs) => rs.role === 'sol' && rs.model_id === solPrimary);
  const lunaDown = troubled.some((rs) => rs.role === 'luna' && rs.model_id === lunaPrimary);
  if (solDown) {
    return {
      tone: 'danger',
      label: `${ARCHITECT} unavailable`,
      detail:
        `${ARCHITECT}’s model is temporarily unavailable at its provider. ${ARCHITECT} work waits at a checkpoint; ${GUIDE} never stands in for ${ARCHITECT}. Independent work continues.`,
    };
  }
  if (lunaDown) {
    return {
      tone: 'warn',
      label: `${GUIDE} on fallback`,
      detail: `${GUIDE}’s primary model is temporarily unavailable; ${GUIDE}’s approved fallback is used where safe.`,
    };
  }
  const la = routing.live_availability;
  if (la?.live_availability_status === 'CACHED_NEGATIVE_REQUIRES_REFRESH' && (la.unavailable_models || []).length) {
    const roles = (la.unavailable_models || []).map((m) => roleForModel(routing, m) || m);
    const who = Array.from(new Set(roles)).map((r) => (r === 'sol' ? ARCHITECT : r === 'luna' ? GUIDE : r)).join(' and ');
    return {
      tone: 'warn',
      label: `${who} unavailable at last check`,
      detail: 'The last provider check reported a model unavailable. The next message re-checks automatically (a model-list check, not a paid request).',
    };
  }
  return { tone: 'ok', label: 'No provider problems', detail: 'No provider problems recorded. A model is confirmed working only when it answers.' };
}

// ---------------------------------------------------------------------------
// Spending (no local caps — honest visibility only)
// ---------------------------------------------------------------------------

export function formatUsd(micro: number | null | undefined, opts?: { precise?: boolean }): string {
  const v = Number(micro ?? 0) / 1_000_000;
  if (!Number.isFinite(v)) return '$0.00';
  if (v === 0) return '$0.00';
  if (opts?.precise || Math.abs(v) < 0.01) return `$${v.toFixed(4)}`;
  return `$${v.toFixed(2)}`;
}

export function formatSnapshotAge(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

export interface SpendView {
  projectMicro: number;
  calls: number;
  unconfirmedCharges: number;
  balance: ProviderBalanceSnapshot | null;
  balanceMicro: number | null;
}

export function describeSpend(overview: ProjectOverviewResponse | null | undefined): SpendView {
  const fin = overview?.financial_summary;
  const balance = overview?.routing?.live_availability?.provider_balance ?? null;
  const balanceMicro =
    balance && balance.status === 'AVAILABLE' && typeof balance.available_micro_usd === 'number'
      ? balance.available_micro_usd
      : null;
  return {
    projectMicro: fin?.effective_liability_micro_usd ?? 0,
    calls: fin?.project_cumulative_dispatches ?? 0,
    unconfirmedCharges: fin?.unresolved_liability_count ?? 0,
    balance,
    balanceMicro,
  };
}

export const SPENDING_POLICY_NOTE =
  'No local spending caps: your provider decides usage and cost. Every paid call is still recorded and reconciled, and your provider stops requests if your balance runs out.';

// ---------------------------------------------------------------------------
// Conversation attribution
// ---------------------------------------------------------------------------

export interface MessageRouteView {
  subtitle: string;
  explanation: string;
  answeredDirectlyByLuna: boolean;
}

export function describeMessageRoute(
  role: 'luna' | 'sol' | string,
  metadata: Record<string, unknown> | null | undefined,
  responseOrigin: string | null | undefined
): MessageRouteView {
  const md = metadata || {};
  const path = typeof md.routing_path === 'string' ? md.routing_path : '';
  const reason = typeof md.routing_reason === 'string' ? md.routing_reason : '';
  const handoff = md.handoff_evidence && typeof md.handoff_evidence === 'object' ? (md.handoff_evidence as Record<string, unknown>) : null;
  const origin = String(responseOrigin || '');
  if (role === 'sol') {
    const escalated = path === 'luna_escalated_to_sol' || Boolean(md.luna_model_inference_used) || Boolean(handoff?.escalated);
    return {
      subtitle: escalated ? `Handed over by ${GUIDE}` : 'Principal analysis',
      explanation:
        reason ||
        (escalated
          ? `${GUIDE} judged this needed ${ARCHITECT}’s principal analysis and handed it over.`
          : `Sent to ${ARCHITECT} for principal analysis.`),
      answeredDirectlyByLuna: false,
    };
  }
  if (role === 'luna') {
    const isLocal = origin === 'DETERMINISTIC_LUNA_BRIDGE' || origin === 'SYSTEM_LOCAL_POLICY';
    if (isLocal) {
      return { subtitle: 'Status update', explanation: reason || 'Local handoff or status update (no AI call).', answeredDirectlyByLuna: false };
    }
    return {
      subtitle: 'Answered directly',
      explanation: reason || `${GUIDE} answered directly. ${ARCHITECT} can be asked for a deeper analysis.`,
      answeredDirectlyByLuna: path === 'direct_luna' || !path,
    };
  }
  return { subtitle: '', explanation: reason, answeredDirectlyByLuna: false };
}

/** True when the owner's text already addresses Sol explicitly (mirrors backend explicit-Sol routing). */
export function addressesSolExplicitly(text: string): boolean {
  // Mirrors integration/conversation_context.py `_EXPLICIT_SOL_DIRECTIVE_RE` so the UI can predict routing.
  return (
    /^\s*sol\s*[,:!—–-]/i.test(text) ||
    /\b(?:ask|have|let|tell|get|consult|escalate(?:\s+this|\s+it)?\s+to|hand(?:\s+this|\s+it)?\s+(?:off\s+)?to|route(?:\s+this|\s+it)?\s+to)\s+sol\b/i.test(
      text
    )
  );
}
