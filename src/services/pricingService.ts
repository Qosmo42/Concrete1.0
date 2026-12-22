import type { SqlExecutor } from '../db/sqlClient';
import type { PricingSnapshot } from '../shared/types';

interface PricingSnapshotRow {
  id: string;
  backing_model: string;
  input_per_million_usd: number;
  output_per_million_usd: number;
  cached_per_million_usd: number;
  version: number;
  is_active: number;
  created_by: string;
  created_at: string;
}

function mapPricingSnapshotRow(row: PricingSnapshotRow): PricingSnapshot {
  return {
    id: String(row.id),
    backingModel: String(row.backing_model),
    inputPerMillionUsd: Number(row.input_per_million_usd),
    outputPerMillionUsd: Number(row.output_per_million_usd),
    cachedPerMillionUsd: Number(row.cached_per_million_usd),
    version: Number(row.version),
    isActive: Boolean(Number(row.is_active)),
    createdBy: String(row.created_by),
    createdAt: String(row.created_at),
  };
}

/**
 * Lists all active Pricing Snapshots ordered by Backing Model name.
 */
export async function listActivePricingSnapshots(db: SqlExecutor): Promise<PricingSnapshot[]> {
  const rows = await db.execute<PricingSnapshotRow>(
    `SELECT id, backing_model, input_per_million_usd, output_per_million_usd, cached_per_million_usd, version, is_active, created_by, created_at
     FROM pricing_snapshots
     WHERE is_active = 1
     ORDER BY backing_model ASC`
  );
  return rows.map(mapPricingSnapshotRow);
}

/**
 * Returns the latest active Pricing Snapshot for a specific Backing Model.
 */
export async function getActivePricingSnapshot(
  db: SqlExecutor,
  backingModel: string
): Promise<PricingSnapshot | null> {
  const rows = await db.execute<PricingSnapshotRow>(
    `SELECT id, backing_model, input_per_million_usd, output_per_million_usd, cached_per_million_usd, version, is_active, created_by, created_at
     FROM pricing_snapshots
     WHERE backing_model = ? AND is_active = 1
     ORDER BY version DESC
     LIMIT 1`,
    [backingModel]
  );
  return rows.length > 0 ? mapPricingSnapshotRow(rows[0]) : null;
}

/**
 * Computes Estimated USD cost from non-cached input, output, and cached input token counts
 * using per-million token rates from a Pricing Snapshot. Rounded to 6 decimal places.
 */
export function computeEstimatedCostUsd(
  inputTokens: number,
  outputTokens: number,
  cachedTokens: number,
  snapshot: PricingSnapshot
): number {
  const safeInput = Math.max(0, inputTokens);
  const safeOutput = Math.max(0, outputTokens);
  const safeCached = Math.max(0, cachedTokens);
  const rawCost =
    (safeInput * snapshot.inputPerMillionUsd +
      safeOutput * snapshot.outputPerMillionUsd +
      safeCached * snapshot.cachedPerMillionUsd) /
    1_000_000;
  return Math.round(rawCost * 1_000_000) / 1_000_000;
}
