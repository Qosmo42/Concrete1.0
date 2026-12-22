import type { RemoteJobStatus, RemoteUsageTelemetry } from './types.js';

export interface JobCompletionUpdate {
  status: 'COMPLETED' | 'FAILED' | 'CAPPED';
  deliverable: string | null;
  errorMessage: string | null;
  usage: RemoteUsageTelemetry;
  completedAt: string;
}

export interface JobStoreOptions {
  maxEntries?: number;
  ttlMs?: number;
}

export class JobStore {
  private readonly jobs = new Map<string, RemoteJobStatus>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(options: JobStoreOptions = {}) {
    this.maxEntries = options.maxEntries ?? 1000;
    this.ttlMs = options.ttlMs ?? 24 * 60 * 60 * 1000;
  }

  createRunning(remoteJobId: string, runId: string): RemoteJobStatus {
    this.pruneExpired();
    const record: RemoteJobStatus = {
      remoteJobId,
      runId,
      status: 'RUNNING',
      deliverable: null,
      errorMessage: null,
      usage: null,
      startedAt: new Date().toISOString(),
      completedAt: null,
    };
    this.jobs.set(remoteJobId, record);
    this.enforceCapacity();
    return { ...record };
  }

  complete(remoteJobId: string, update: JobCompletionUpdate): RemoteJobStatus | null {
    const existing = this.jobs.get(remoteJobId);
    if (!existing) {
      return null;
    }
    const updated: RemoteJobStatus = {
      ...existing,
      status: update.status,
      deliverable: update.deliverable,
      errorMessage: update.errorMessage,
      usage: update.usage,
      completedAt: update.completedAt,
    };
    this.jobs.set(remoteJobId, updated);
    return { ...updated };
  }

  get(remoteJobId: string): RemoteJobStatus | null {
    const record = this.jobs.get(remoteJobId);
    if (!record) {
      return null;
    }
    return { ...record };
  }

  pruneExpired(nowMs: number = Date.now()): void {
    for (const [id, job] of this.jobs.entries()) {
      if (job.status === 'RUNNING' || !job.completedAt) {
        continue;
      }
      const completedMs = Date.parse(job.completedAt);
      if (Number.isFinite(completedMs) && nowMs - completedMs > this.ttlMs) {
        this.jobs.delete(id);
      }
    }
  }

  private enforceCapacity(): void {
    if (this.jobs.size <= this.maxEntries) {
      return;
    }
    // Prefer evicting oldest completed jobs first.
    for (const [id, job] of this.jobs.entries()) {
      if (this.jobs.size <= this.maxEntries) {
        break;
      }
      if (job.status !== 'RUNNING') {
        this.jobs.delete(id);
      }
    }
  }
}
