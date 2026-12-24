import { Injectable } from '@nestjs/common';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';

export type AsyncJobType = 'kb_reindex' | 'qa_batch' | 'faq_generate' | 'faq_mine';

export interface AsyncJobRecord {
  id: string;
  type: AsyncJobType;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  progressPct: number;
  totalItems: number;
  processedItems: number;
  payload: Record<string, unknown>;
  result: Record<string, unknown>;
  errorMessage: string | null;
  createdBy: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

function mapJob(row: Record<string, unknown>): AsyncJobRecord {
  return {
    id: String(row.id),
    type: row.type as AsyncJobType,
    status: row.status as AsyncJobRecord['status'],
    progressPct: Number(row.progress_pct ?? 0),
    totalItems: Number(row.total_items ?? 0),
    processedItems: Number(row.processed_items ?? 0),
    payload: (row.payload_json || {}) as Record<string, unknown>,
    result: (row.result_json || {}) as Record<string, unknown>,
    errorMessage: row.error_message ? String(row.error_message) : null,
    createdBy: row.created_by ? String(row.created_by) : null,
    startedAt: row.started_at ? String(row.started_at) : null,
    finishedAt: row.finished_at ? String(row.finished_at) : null,
    createdAt: String(row.created_at),
  };
}

@Injectable()
export class JobsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async createAndRun(
    type: AsyncJobType,
    payload: Record<string, unknown>,
    createdBy: string,
    runner: (helpers: {
      jobId: string;
      setProgress: (processed: number, total: number) => Promise<void>;
    }) => Promise<Record<string, unknown>>,
  ): Promise<AsyncJobRecord> {
    const res = await this.db.pool.query(
      `INSERT INTO async_jobs (tenant_id, type, status, progress_pct, payload_json, created_by)
       VALUES ($1, $2, 'queued', 0, $3::jsonb, $4)
       RETURNING *`,
      [DEFAULT_TENANT_ID, type, JSON.stringify(payload), createdBy],
    );
    const job = mapJob(res.rows[0]);
    this.realtime.emitJobUpdated(job.id, { type: job.type, status: job.status, progressPct: 0 });

    setImmediate(async () => {
      try {
        await this.db.pool.query(
          `UPDATE async_jobs SET status = 'running', started_at = NOW(), progress_pct = 5 WHERE id = $1`,
          [job.id],
        );
        this.realtime.emitJobUpdated(job.id, { type, status: 'running', progressPct: 5 });

        const setProgress = async (processed: number, total: number) => {
          const pct = total > 0 ? Math.min(99, Math.max(5, Math.round((processed / total) * 100))) : 50;
          await this.db.pool.query(
            `UPDATE async_jobs SET processed_items = $1, total_items = $2, progress_pct = $3 WHERE id = $4`,
            [processed, total, pct, job.id],
          );
          this.realtime.emitJobUpdated(job.id, {
            type,
            status: 'running',
            progressPct: pct,
            processedItems: processed,
            totalItems: total,
          });
        };

        const result = await runner({ jobId: job.id, setProgress });
        await this.db.pool.query(
          `UPDATE async_jobs
           SET status = 'succeeded', progress_pct = 100, result_json = $1::jsonb, finished_at = NOW()
           WHERE id = $2`,
          [JSON.stringify(result), job.id],
        );
        this.realtime.emitJobUpdated(job.id, {
          type,
          status: 'succeeded',
          progressPct: 100,
          result,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await this.db.pool.query(
          `UPDATE async_jobs SET status = 'failed', error_message = $1, finished_at = NOW() WHERE id = $2`,
          [message.slice(0, 1000), job.id],
        );
        this.realtime.emitJobUpdated(job.id, {
          type,
          status: 'failed',
          errorMessage: message.slice(0, 300),
        });
      }
    });

    return job;
  }

  async getJob(id: string): Promise<AsyncJobRecord | null> {
    const res = await this.db.pool.query(
      `SELECT * FROM async_jobs WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    return res.rows[0] ? mapJob(res.rows[0]) : null;
  }

  async listJobs(limit = 30): Promise<AsyncJobRecord[]> {
    const res = await this.db.pool.query(
      `SELECT * FROM async_jobs WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [DEFAULT_TENANT_ID, Math.min(100, Math.max(1, limit))],
    );
    return res.rows.map(mapJob);
  }
}
