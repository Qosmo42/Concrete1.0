export interface TranscriptFragment {
  speaker: "user" | "assistant";
  delta: string;
  startMs: number;
  endMs: number;
}

export interface TimelineEntry {
  id: string;
  kind: "user_speech" | "assistant_speech" | "user_text" | "delegation" | "system";
  text: string;
  timestamp: number;
  startMs?: number;
  endMs?: number;
  delegationId?: string | null;
  runId?: string;
  status?: "running" | "done" | "cancelled" | "error";
  model?: string;
  elapsedMs?: number;
  tokens?: number;
}

export const MAX_TIMELINE_ENTRIES = 300;
export const MAX_TRANSCRIPT_FRAGMENTS = 400;
const MERGE_GAP_MS = 2200;

/**
 * Appends a GPT-Live transcript delta (`session.input_transcript.delta` or
 * `session.output_transcript.delta`) into bounded full-duplex timeline bubbles.
 */
export function appendTranscriptDeltaToTimeline(
  timeline: TimelineEntry[],
  fragment: TranscriptFragment,
): TimelineEntry[] {
  if (!fragment.delta) return timeline;

  const targetKind = fragment.speaker === "user" ? "user_speech" : "assistant_speech";
  const next = [...timeline];

  const searchStart = Math.max(0, next.length - 4);
  for (let i = next.length - 1; i >= searchStart; i--) {
    const entry = next[i];
    if (entry.kind !== targetKind) continue;

    const prevEnd = entry.endMs ?? entry.startMs ?? 0;
    if (fragment.startMs - prevEnd <= MERGE_GAP_MS) {
      next[i] = {
        ...entry,
        text: entry.text + fragment.delta,
        endMs: Math.max(prevEnd, fragment.endMs),
        timestamp: Date.now(),
      };
      return next;
    }
    break;
  }

  next.push({
    id: `tx_${fragment.speaker}_${fragment.startMs}_${Math.random().toString(36).slice(2, 7)}`,
    kind: targetKind,
    text: fragment.delta.trimStart(),
    timestamp: Date.now(),
    startMs: fragment.startMs,
    endMs: fragment.endMs,
  });

  return next.length > MAX_TIMELINE_ENTRIES ? next.slice(-MAX_TIMELINE_ENTRIES) : next;
}

/**
 * Extracts ONLY fresh spoken user fragments received after `lastDelegatedEndMs`.
 * Never falls back to stale historical fragments when no fresh speech exists.
 */
export function extractDelegationPrompt(
  fragments: TranscriptFragment[],
  lastDelegatedEndMs: number,
  offsetMs?: number,
): { prompt: string; consumedThroughMs: number } {
  const userFragments = fragments
    .filter((f) => f.speaker === "user")
    .sort((a, b) => a.startMs - b.startMs);

  if (userFragments.length === 0) {
    return { prompt: "", consumedThroughMs: lastDelegatedEndMs };
  }

  const cutoffUpper = typeof offsetMs === "number" ? offsetMs + 2500 : Number.POSITIVE_INFINITY;
  const fresh = userFragments.filter(
    (f) => f.endMs > lastDelegatedEndMs && f.startMs <= cutoffUpper,
  );

  if (fresh.length === 0) {
    return { prompt: "", consumedThroughMs: lastDelegatedEndMs };
  }

  const prompt = fresh
    .map((f) => f.delta)
    .join("")
    .replace(/\s+/g, " ")
    .trim();

  const maxEnd = fresh.reduce((m, f) => Math.max(m, f.endMs), lastDelegatedEndMs);
  return { prompt, consumedThroughMs: maxEnd };
}

const CANCEL_INTENT_REGEX =
  /^(?:hey\s+)?(?:open\s*sky\s+)?(?:please\s+)?(?:stop|cancel|abort|never\s*mind|hold\s+on\s+stop|stop\s+(?:that|it|now|the\s+agent|everything)|cancel\s+(?:that|it|the\s+task))[.!?]*$/i;

export function isExplicitCancelUtterance(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned || cleaned.length > 64) return false;
  return CANCEL_INTENT_REGEX.test(cleaned);
}

/**
 * Truncates text safely within GPT-Live's 500-token per-append budget.
 */
export function truncateForLiveAppend(text: string, maxChars = 1200): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1).trimEnd()}…`;
}

export interface BoundDelegationPayload {
  delegationId: string;
  computerId: string;
  sessionSeq: number;
  prompt: string;
}

/**
 * Coordinates delayed client delegations with immutable session & computer identity
 * bindings, duplicate delegation suppression, and synchronous invalidation on
 * stop, computer switch, disconnect, or credential change.
 */
export class DelegationCoordinator {
  private sessionSeq = 0;
  private boundComputerId: string | null = null;
  private fragments: TranscriptFragment[] = [];
  private lastDelegatedEndMs = 0;
  private seenDelegationIds = new Set<string>();
  private pendingTimers = new Set<ReturnType<typeof setTimeout>>();

  startSession(computerId: string | null): number {
    this.invalidatePending();
    this.sessionSeq += 1;
    this.boundComputerId = computerId;
    this.fragments = [];
    this.lastDelegatedEndMs = 0;
    this.seenDelegationIds.clear();
    return this.sessionSeq;
  }

  switchComputer(nextComputerId: string | null): void {
    if (nextComputerId === this.boundComputerId) return;
    this.invalidatePending();
    // Advance session generation so any in-flight callback bound to the old computer is dropped
    this.sessionSeq += 1;
    this.boundComputerId = nextComputerId;
    // Mark prior speech consumed so switching computers cannot replay old utterances on the new VM
    const latestEnd = this.fragments.reduce((m, f) => Math.max(m, f.endMs), this.lastDelegatedEndMs);
    this.lastDelegatedEndMs = latestEnd;
  }

  invalidatePending(): void {
    for (const timer of this.pendingTimers) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();
    this.sessionSeq += 1;
  }

  getSessionSeq(): number {
    return this.sessionSeq;
  }

  getBoundComputerId(): string | null {
    return this.boundComputerId;
  }

  pushFragment(fragment: TranscriptFragment): void {
    this.fragments.push(fragment);
    if (this.fragments.length > MAX_TRANSCRIPT_FRAGMENTS) {
      this.fragments = this.fragments.slice(-MAX_TRANSCRIPT_FRAGMENTS);
    }
  }

  scheduleDelegation(params: {
    delegationId: string;
    offsetMs?: number;
    delayMs?: number;
    onReady: (payload: BoundDelegationPayload) => void;
    onNoFreshSpeech?: (delegationId: string) => void;
  }): boolean {
    if (!params.delegationId || this.seenDelegationIds.has(params.delegationId)) {
      return false;
    }
    this.seenDelegationIds.add(params.delegationId);

    const capturedSeq = this.sessionSeq;
    const capturedComputerId = this.boundComputerId;
    const delayMs = params.delayMs ?? 220;

    const timer = setTimeout(() => {
      this.pendingTimers.delete(timer);

      // Drop silently if session ended, stopped, or computer switched during the settle window
      if (capturedSeq !== this.sessionSeq || capturedComputerId !== this.boundComputerId) {
        return;
      }

      const { prompt, consumedThroughMs } = extractDelegationPrompt(
        this.fragments,
        this.lastDelegatedEndMs,
        params.offsetMs,
      );
      this.lastDelegatedEndMs = consumedThroughMs;

      if (!prompt) {
        params.onNoFreshSpeech?.(params.delegationId);
        return;
      }

      if (!capturedComputerId) {
        params.onReady({
          delegationId: params.delegationId,
          computerId: "",
          sessionSeq: capturedSeq,
          prompt,
        });
        return;
      }

      params.onReady({
        delegationId: params.delegationId,
        computerId: capturedComputerId,
        sessionSeq: capturedSeq,
        prompt,
      });
    }, delayMs);

    this.pendingTimers.add(timer);
    return true;
  }
}
