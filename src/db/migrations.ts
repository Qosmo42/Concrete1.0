import type { SqlExecutor } from './sqlClient';

/**
 * Single-statement DDL definitions for Forge SQL (TiDB / MySQL compatible).
 * Per ADR-0001:
 * - No foreign key constraints (referential integrity is enforced in application code).
 * - No multi-statement SQL batches.
 */
export const SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS agent_runs (
    id VARCHAR(128) PRIMARY KEY,
    cloud_id VARCHAR(128) NOT NULL,
    account_id VARCHAR(128) NOT NULL,
    actor_name VARCHAR(255) NOT NULL,
    project_key VARCHAR(64) NOT NULL,
    issue_key VARCHAR(64) NOT NULL,
    agent VARCHAR(32) NOT NULL,
    backing_model VARCHAR(128) NOT NULL,
    deliverable_style VARCHAR(32) NOT NULL,
    instructions TEXT NOT NULL,
    execution_mode VARCHAR(32) NOT NULL,
    status VARCHAR(32) NOT NULL,
    remote_job_id VARCHAR(128),
    reserved_usd DOUBLE NOT NULL DEFAULT 0,
    effective_ceiling_usd DOUBLE,
    deliverable TEXT,
    error_message TEXT,
    jira_comment_posted INT NOT NULL DEFAULT 0,
    expires_at VARCHAR(64) NOT NULL,
    created_at VARCHAR(64) NOT NULL,
    completed_at VARCHAR(64)
  )`,
  `CREATE TABLE IF NOT EXISTS spend_entries (
    id VARCHAR(128) PRIMARY KEY,
    run_id VARCHAR(128) NOT NULL,
    cloud_id VARCHAR(128) NOT NULL,
    account_id VARCHAR(128) NOT NULL,
    actor_name VARCHAR(255) NOT NULL,
    project_key VARCHAR(64) NOT NULL,
    issue_key VARCHAR(64) NOT NULL,
    agent VARCHAR(32) NOT NULL,
    backing_model VARCHAR(128) NOT NULL,
    input_tokens INT NOT NULL,
    output_tokens INT NOT NULL,
    cached_tokens INT NOT NULL DEFAULT 0,
    cost_usd DOUBLE NOT NULL,
    cost_basis VARCHAR(32) NOT NULL,
    pricing_snapshot_id VARCHAR(128),
    created_at VARCHAR(64) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS budgets (
    id VARCHAR(128) PRIMARY KEY,
    cloud_id VARCHAR(128) NOT NULL,
    scope VARCHAR(32) NOT NULL,
    scope_key VARCHAR(128) NOT NULL,
    label VARCHAR(255) NOT NULL,
    limit_usd DOUBLE NOT NULL,
    warning_threshold_pct DOUBLE NOT NULL DEFAULT 80,
    hard_cap INT NOT NULL DEFAULT 1,
    is_active INT NOT NULL DEFAULT 1,
    created_by VARCHAR(128) NOT NULL,
    created_at VARCHAR(64) NOT NULL,
    updated_at VARCHAR(64) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS pricing_snapshots (
    id VARCHAR(128) PRIMARY KEY,
    backing_model VARCHAR(128) NOT NULL,
    input_per_million_usd DOUBLE NOT NULL,
    output_per_million_usd DOUBLE NOT NULL,
    cached_per_million_usd DOUBLE NOT NULL,
    version INT NOT NULL DEFAULT 1,
    is_active INT NOT NULL DEFAULT 1,
    created_by VARCHAR(128) NOT NULL,
    created_at VARCHAR(64) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS audit_events (
    id VARCHAR(128) PRIMARY KEY,
    cloud_id VARCHAR(128) NOT NULL,
    actor_account_id VARCHAR(128) NOT NULL,
    actor_name VARCHAR(255) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    project_key VARCHAR(64),
    issue_key VARCHAR(64),
    summary VARCHAR(512) NOT NULL,
    metadata_json TEXT NOT NULL,
    created_at VARCHAR(64) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS app_settings (
    setting_key VARCHAR(128) PRIMARY KEY,
    cloud_id VARCHAR(128) NOT NULL,
    setting_value TEXT NOT NULL,
    updated_by VARCHAR(128) NOT NULL,
    updated_at VARCHAR(64) NOT NULL
  )`,
];

export interface SeedPricingSnapshot {
  id: string;
  backingModel: string;
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  cachedPerMillionUsd: number;
  version: number;
}

export const DEFAULT_PRICING_SNAPSHOTS: readonly SeedPricingSnapshot[] = [
  {
    id: 'ps-gemini-3-5-flash-lite-v1',
    backingModel: 'gemini/gemini-3.5-flash-lite',
    inputPerMillionUsd: 0.1,
    outputPerMillionUsd: 0.4,
    cachedPerMillionUsd: 0.025,
    version: 1,
  },
  {
    id: 'ps-gemini-3-5-flash-v1',
    backingModel: 'gemini/gemini-3.5-flash',
    inputPerMillionUsd: 0.3,
    outputPerMillionUsd: 2.5,
    cachedPerMillionUsd: 0.075,
    version: 1,
  },
  {
    id: 'ps-gemini-2-5-flash-v1',
    backingModel: 'gemini/gemini-2.5-flash',
    inputPerMillionUsd: 0.15,
    outputPerMillionUsd: 0.6,
    cachedPerMillionUsd: 0.0375,
    version: 1,
  },
  {
    id: 'ps-gemini-2-5-pro-v1',
    backingModel: 'gemini/gemini-2.5-pro',
    inputPerMillionUsd: 1.25,
    outputPerMillionUsd: 10.0,
    cachedPerMillionUsd: 0.3125,
    version: 1,
  },
  {
    id: 'ps-claude-sonnet-4-20250514-v1',
    backingModel: 'claude-sonnet-4-20250514',
    inputPerMillionUsd: 3.0,
    outputPerMillionUsd: 15.0,
    cachedPerMillionUsd: 0.3,
    version: 1,
  },
  {
    id: 'ps-gpt-4-1-v1',
    backingModel: 'gpt-4.1',
    inputPerMillionUsd: 2.0,
    outputPerMillionUsd: 8.0,
    cachedPerMillionUsd: 0.5,
    version: 1,
  },
];

const SEED_TIMESTAMP = '2026-01-01T00:00:00.000Z';

const initializedExecutors = new WeakMap<SqlExecutor, Promise<void>>();

async function runMigrations(db: SqlExecutor): Promise<void> {
  for (const statement of SCHEMA_STATEMENTS) {
    await db.execute(statement);
  }

  for (const snapshot of DEFAULT_PRICING_SNAPSHOTS) {
    const existing = await db.execute<{ id: string }>(
      'SELECT id FROM pricing_snapshots WHERE id = ?',
      [snapshot.id]
    );
    if (existing.length === 0) {
      await db.execute(
        `INSERT INTO pricing_snapshots (id, backing_model, input_per_million_usd, output_per_million_usd, cached_per_million_usd, version, is_active, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          snapshot.id,
          snapshot.backingModel,
          snapshot.inputPerMillionUsd,
          snapshot.outputPerMillionUsd,
          snapshot.cachedPerMillionUsd,
          snapshot.version,
          1,
          'system',
          SEED_TIMESTAMP,
        ]
      );
    }
  }
}

/**
 * Ensures all ledger tables exist and default Pricing Snapshots are seeded.
 * Safe to call repeatedly within one invocation or across tests.
 */
export async function ensureSchema(db: SqlExecutor): Promise<void> {
  let pending = initializedExecutors.get(db);
  if (!pending) {
    pending = runMigrations(db).catch((err) => {
      initializedExecutors.delete(db);
      throw err;
    });
    initializedExecutors.set(db, pending);
  }
  return pending;
}
