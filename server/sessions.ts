import { SAMPLE_ESSAYS } from "./data/essays.js";
import { revisionHash, newId } from "./hash.js";
import { LIMITS } from "./rateLimit.js";
import type { EngineMode, SessionRecord, Submission } from "./types.js";

const SESSION_TTL_MS = 1000 * 60 * 60 * 6;
const sessions = new Map<string, SessionRecord>();

function sampleSubmissions(): Record<string, Submission> {
  const submissions: Record<string, Submission> = {};
  for (const essay of SAMPLE_ESSAYS) {
    submissions[essay.id] = {
      id: essay.id,
      title: `${essay.title} (${essay.draft})`,
      text: essay.text,
      revisionHash: revisionHash(essay.text),
      source: "sample",
      draft: essay.draft,
    };
  }
  return submissions;
}

export function createSession(engine: EngineMode = "v2-fixed"): SessionRecord {
  pruneSessions();
  evictOldestSessions();
  const now = Date.now();
  const session: SessionRecord = {
    id: newId("sess"),
    engine,
    createdAt: now,
    updatedAt: now,
    requestedRubricId: "argumentative-standard",
    activeSubmissionId: "essay-later-start-v1",
    submissions: sampleSubmissions(),
    messages: [],
    scorecard: null,
    scores: [],
    cache: {},
    traces: [],
  };
  sessions.set(session.id, session);
  return session;
}

export function submissionById(session: SessionRecord, submissionId: string | undefined): SessionRecord["submissions"][string] | undefined {
  if (!submissionId || !Object.hasOwn(session.submissions, submissionId)) return undefined;
  return session.submissions[submissionId];
}

export function getSession(id: string): SessionRecord | undefined {
  const session = sessions.get(id);
  if (!session) return undefined;
  if (Date.now() - session.updatedAt > SESSION_TTL_MS) {
    sessions.delete(id);
    return undefined;
  }
  return session;
}

export function touch(session: SessionRecord): void {
  session.updatedAt = Date.now();
}

export function upsertCustomSubmission(session: SessionRecord, title: string, text: string): Submission {
  const submission: Submission = {
    id: "essay-custom",
    title: title.trim() || "Pasted draft",
    text,
    revisionHash: revisionHash(text),
    source: "custom",
  };
  session.submissions[submission.id] = submission;
  session.activeSubmissionId = submission.id;
  touch(session);
  return submission;
}

export function resetSessionWork(session: SessionRecord): void {
  session.messages = [];
  session.scorecard = null;
  session.scores = [];
  session.cache = {};
  session.traces = [];
  touch(session);
}

function pruneSessions(): void {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [id, session] of sessions) {
    if (session.updatedAt < cutoff) sessions.delete(id);
  }
}

function evictOldestSessions(): void {
  if (sessions.size < LIMITS.maxSessions) return;
  const ordered = [...sessions.values()].sort((left, right) => left.updatedAt - right.updatedAt);
  const overflow = sessions.size - LIMITS.maxSessions + 1;
  for (const session of ordered.slice(0, overflow)) {
    sessions.delete(session.id);
  }
}

export function sessionCount(): number {
  return sessions.size;
}
