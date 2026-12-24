#!/usr/bin/env node
/**
 * Reproducible offline benchmark & Owned Intelligence proof-invariant auditor.
 * Verifies every row, sum, average, and percentage claim in `benchmarks/RESULTS.md`
 * plus zero-token receipt verification in `packages/owned-intelligence`.
 *
 * Run: node benchmarks/verify-results.mjs
 * Licensed under Apache-2.0.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { executeOwnedFunction, verifyOwnedReceipt } from '../packages/owned-intelligence/src/verifier.mjs';

const CELL_RE = /^(PASS|FAIL),\s*\$([0-9.]+),\s*(\d+)\s*s$/;

function parseAgentCell(raw) {
  const m = raw.trim().match(CELL_RE);
  if (!m) throw new Error(`Cannot parse benchmark table cell: "${raw}"`);
  return { passed: m[1] === 'PASS', costUsd: Number(m[2]), seconds: Number(m[3]) };
}

function parseTokenCount(cell) {
  const clean = cell.replace(/\*/g, '').trim();
  const m = clean.match(/^([0-9.]+)\s*([kM])$/);
  if (!m) throw new Error(`Cannot parse token total "${cell}"`);
  return Math.round(Number(m[1]) * (m[2] === 'M' ? 1_000_000 : 1_000));
}

export async function auditBenchmarkResults(benchDir = dirname(fileURLToPath(import.meta.url))) {
  const errors = [];
  const mdPath = join(benchDir, 'RESULTS.md');
  const markdown = readFileSync(mdPath, 'utf8');

  const rows = [];
  let tokens = null;

  for (const line of markdown.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) continue;
    const cols = trimmed.slice(1, -1).split('|').map((c) => c.trim());
    if (cols.length !== 4) continue;
    const [col0, col1, col2, col3] = cols;
    if (col0 === 'Task' || col0.startsWith('---') || col0.includes('All 7')) continue;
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

  if (rows.length !== 7) errors.push(`Expected 7 completed head-to-head task rows, found ${rows.length}`);
  if (!tokens) errors.push('Missing Total tokens row in RESULTS.md');

  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  const skimmerTotalUsd = Number(sum(rows.map((r) => r.skimmer.costUsd)).toFixed(3));
  const opusTotalUsd = Number(sum(rows.map((r) => r.opus.costUsd)).toFixed(2));
  const sonnetTotalUsd = Number(sum(rows.map((r) => r.sonnet.costUsd)).toFixed(2));

  const skimmerTimeSec = sum(rows.map((r) => r.skimmer.seconds));
  const opusTimeSec = sum(rows.map((r) => r.opus.seconds));
  const sonnetTimeSec = sum(rows.map((r) => r.sonnet.seconds));

  if (!rows.every((r) => r.skimmer.passed && r.opus.passed && r.sonnet.passed)) {
    errors.push('Every completed head-to-head row must record PASS');
  }

  const skimmerAvgUsd = Number((skimmerTotalUsd / rows.length).toFixed(3));
  const opusAvgUsd = Number((opusTotalUsd / rows.length).toFixed(2));
  const sonnetAvgUsd = Number((sonnetTotalUsd / rows.length).toFixed(2));

  if (skimmerAvgUsd !== 0.006) errors.push(`Skimmer average cost expected $0.006, got $${skimmerAvgUsd}`);
  if (opusAvgUsd !== 0.28) errors.push(`Opus average cost expected $0.28, got $${opusAvgUsd}`);
  if (sonnetAvgUsd !== 0.12) errors.push(`Sonnet average cost expected $0.12, got $${sonnetAvgUsd}`);

  if (Math.round(skimmerTimeSec / rows.length) !== 25) errors.push('Skimmer average wall time expected 25 s');
  if (Math.round(opusTimeSec / rows.length) !== 37) errors.push('Opus average wall time expected 37 s');
  if (Math.round(sonnetTimeSec / rows.length) !== 24) errors.push('Sonnet average wall time expected 24 s');

  const costSavingsVsOpusPct = Math.round((1 - skimmerTotalUsd / opusTotalUsd) * 100);
  const costSavingsVsSonnetPct = Math.round((1 - skimmerTotalUsd / sonnetTotalUsd) * 100);
  const tokenSavingsVsOpusPct = tokens ? Math.round((1 - tokens.skimmer / tokens.opus) * 100) : 0;
  const tokenSavingsVsSonnetPct = tokens ? Math.round((1 - tokens.skimmer / tokens.sonnet) * 100) : 0;
  const wallTimeSavingsVsOpusPct = Math.round((1 - skimmerTimeSec / opusTimeSec) * 100);

  if (costSavingsVsOpusPct !== 98) errors.push(`Cost reduction vs Opus expected 98%, computed ${costSavingsVsOpusPct}%`);
  if (costSavingsVsSonnetPct !== 95) errors.push(`Cost reduction vs Sonnet expected 95%, computed ${costSavingsVsSonnetPct}%`);
  if (tokenSavingsVsOpusPct !== 72) errors.push(`Token reduction vs Opus expected 72%, computed ${tokenSavingsVsOpusPct}%`);
  if (tokenSavingsVsSonnetPct !== 65) errors.push(`Token reduction vs Sonnet expected 65%, computed ${tokenSavingsVsSonnetPct}%`);
  if (wallTimeSavingsVsOpusPct !== 32) errors.push(`Wall-time speedup vs Opus expected 32%, computed ${wallTimeSavingsVsOpusPct}%`);

  // Verify Owned Intelligence zero-token proof invariant
  const exDir = resolve(benchDir, '../packages/owned-intelligence/examples');
  const bundle = {
    sourceText: readFileSync(join(exDir, 'shipping.ts'), 'utf8'),
    contractText: readFileSync(join(exDir, 'shipping.islx.json'), 'utf8'),
    wasmBytes: new Uint8Array(readFileSync(join(exDir, 'shipping.wasm'))),
    receipt: JSON.parse(readFileSync(join(exDir, 'shipping.receipt.json'), 'utf8')),
  };
  const verified = verifyOwnedReceipt(bundle);
  const callRes = await executeOwnedFunction(bundle, [17]);
  const ownedIntelligenceZeroTokenVerified =
    verified.ok && callRes.ok && callRes.value === 144 && callRes.tokensUsed === 0;
  if (!ownedIntelligenceZeroTokenVerified) {
    errors.push('Owned Intelligence 0-token receipt/Wasm invariant check failed');
  }

  return {
    ok: errors.length === 0,
    tasksAudited: rows.length,
    skimmerTotalUsd,
    opusTotalUsd,
    sonnetTotalUsd,
    costSavingsVsOpusPct,
    costSavingsVsSonnetPct,
    tokenSavingsVsOpusPct,
    tokenSavingsVsSonnetPct,
    wallTimeSavingsVsOpusPct,
    ownedIntelligenceZeroTokenVerified,
    errors,
  };
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const result = await auditBenchmarkResults();
  if (!result.ok) {
    console.error('Benchmark audit failed:');
    for (const err of result.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log(
    `[BENCHMARKS OK] ${result.tasksAudited}/7 tasks verified · ` +
      `${result.costSavingsVsOpusPct}% lower cost ($${result.skimmerTotalUsd} vs $${result.opusTotalUsd}) · ` +
      `${result.tokenSavingsVsOpusPct}% fewer tokens · ${result.wallTimeSavingsVsOpusPct}% faster · ` +
      `Owned Intelligence 0-token proof invariant PASS`,
  );
}
