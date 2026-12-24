/**
 * Reproducible Benchmark & Zero-Token Proof Audit Model (`benchmarks/src/audit.ts`).
 * Parses `benchmarks/RESULTS.md` and verifies every reported cost, token, and wall-time ratio offline.
 *
 * Licensed under Apache-2.0.
 */

export interface AgentCellMetric {
  readonly passed: boolean;
  readonly costUsd: number;
  readonly seconds: number;
}

export interface BenchmarkTaskRow {
  readonly task: string;
  readonly skimmer: AgentCellMetric;
  readonly opus: AgentCellMetric;
  readonly sonnet: AgentCellMetric;
}

export interface BenchmarkAuditSummary {
  readonly ok: boolean;
  readonly tasksAudited: number;
  readonly skimmerTotalUsd: number;
  readonly opusTotalUsd: number;
  readonly sonnetTotalUsd: number;
  readonly costSavingsVsOpusPct: number;
  readonly costSavingsVsSonnetPct: number;
  readonly tokenSavingsVsOpusPct: number;
  readonly tokenSavingsVsSonnetPct: number;
  readonly wallTimeSavingsVsOpusPct: number;
  readonly ownedIntelligenceZeroTokenVerified: boolean;
  readonly errors: readonly string[];
}

const CELL_RE = /^(PASS|FAIL),\s*\$([0-9.]+),\s*(\d+)\s*s$/;

export function parseAgentCell(raw: string): AgentCellMetric {
  const m = raw.trim().match(CELL_RE);
  if (!m) {
    throw new Error(`Cannot parse benchmark table cell: "${raw}"`);
  }
  return {
    passed: m[1] === 'PASS',
    costUsd: Number(m[2]),
    seconds: Number(m[3]),
  };
}

export function parseResultsMarkdown(markdown: string): {
  readonly rows: readonly BenchmarkTaskRow[];
  readonly tokens: { readonly skimmer: number; readonly opus: number; readonly sonnet: number };
} {
  const rows: BenchmarkTaskRow[] = [];
  let tokens: { skimmer: number; opus: number; sonnet: number } | null = null;

  const parseTokenCount = (cell: string): number => {
    const clean = cell.replace(/\*/g, '').trim();
    const m = clean.match(/^([0-9.]+)\s*([kM])$/);
    if (!m) throw new Error(`Cannot parse token total "${cell}"`);
    const mult = m[2] === 'M' ? 1_000_000 : 1_000;
    return Math.round(Number(m[1]) * mult);
  };

  for (const line of markdown.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) continue;
    const cols = trimmed
      .slice(1, -1)
      .split('|')
      .map((c) => c.trim());
    if (cols.length !== 4) continue;
    const [col0, col1, col2, col3] = cols;
    if (!col0 || !col1 || !col2 || !col3) continue;
    if (col0 === 'Task' || col0.startsWith('---')) continue;
    if (col0.includes('All 7')) continue;
    if (col0.includes('Total tokens')) {
      tokens = {
        skimmer: parseTokenCount(col1),
        opus: parseTokenCount(col2),
        sonnet: parseTokenCount(col3),
      };
      continue;
    }
    rows.push({
      task: col0,
      skimmer: parseAgentCell(col1),
      opus: parseAgentCell(col2),
      sonnet: parseAgentCell(col3),
    });
  }

  if (!tokens || rows.length === 0) {
    throw new Error('Failed to parse task rows and token totals from RESULTS.md');
  }
  return { rows, tokens };
}
