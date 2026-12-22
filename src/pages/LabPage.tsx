import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Clock,
  Database,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { PlanTree } from '@/components/explain/PlanTree';
import { parsePgExplain } from '@/lib/planParser';
import type { LabExecutionResult, LabState } from '@/types/domain';

export interface LabPageProps {
  scenarioId?: string;
}

interface PGliteQueryResult {
  rows: Array<Record<string, unknown>>;
  fields: Array<{ name: string }>;
}

interface PGliteHandle {
  exec: (sql: string) => Promise<PGliteQueryResult[]>;
  query: (sql: string) => Promise<PGliteQueryResult>;
  close: () => Promise<void>;
}

interface LabPreset {
  id: string;
  label: string;
  description: string;
  sql: string;
  matchScenario?: string;
}

const LAB_PRESETS: LabPreset[] = [
  {
    id: 'offset-slow',
    label: '1a. OFFSET 40000 (遅い)',
    description: '先頭40,000行を捨てながら20行取得する典型的なアンチパターン。',
    sql: `SELECT id, tenant_id, status, created_at
FROM events
ORDER BY id
LIMIT 20 OFFSET 40000;`,
    matchScenario: 'offset-vs-keyset',
  },
  {
    id: 'keyset-fast',
    label: '1b. Keyset ページネーション (速い)',
    description: 'WHERE id > 40000 で B-Tree から直接シーク。ページ数が激減します。',
    sql: `SELECT id, tenant_id, status, created_at
FROM events
WHERE id > 40000
ORDER BY id
LIMIT 20;`,
  },
  {
    id: 'skew-filter',
    label: '2. 偏りフィルタ (Seq vs Index)',
    description:
      '全体の約1%しか存在しない status = \'pending\' を抽出。インデックス作成前後で計画を比較。',
    sql: `SELECT id, tenant_id, status, created_at
FROM events
WHERE status = 'pending'
ORDER BY id
LIMIT 50;`,
    matchScenario: 'skewed-filter',
  },
  {
    id: 'create-index',
    label: '3. 複合インデックス作成 & ANALYZE',
    description:
      '(status, id) 複合インデックスを作成して統計情報を更新。作成後に「2. 偏りフィルタ」を再実行してください。',
    sql: `CREATE INDEX IF NOT EXISTS idx_events_status_id
  ON events (status, id);
ANALYZE events;
SELECT indexname, indexdef
FROM pg_indexes
WHERE tablename = 'events';`,
  },
  {
    id: 'dead-tuples',
    label: '4. 大量UPDATE後のデッドタプル確認',
    description:
      '5,000行を更新し、PostgreSQL の追記型 MVCC が生む n_dead_tup を pg_stat_user_tables で確認します。',
    sql: `UPDATE events
SET payload = payload || '!'
WHERE id <= 5000;
SELECT pg_stat_force_next_flush();
SELECT relname, n_live_tup, n_dead_tup, n_tup_upd
FROM pg_stat_user_tables
WHERE relname = 'events';`,
    matchScenario: 'mvcc-bloat',
  },
  {
    id: 'brin-vs-btree',
    label: '5. BRIN vs B-Tree サイズ比較',
    description:
      '時系列順の created_at 列に B-Tree と BRIN (pages_per_range = 16) を作成し、物理サイズと圧縮倍率を実測します。',
    sql: `CREATE INDEX IF NOT EXISTS idx_events_created_btree
  ON events (created_at);
CREATE INDEX IF NOT EXISTS idx_events_created_brin
  ON events USING brin (created_at) WITH (pages_per_range = 16);
ANALYZE events;
SELECT
  pg_size_pretty(pg_relation_size('idx_events_created_btree')) AS btree_size,
  pg_relation_size('idx_events_created_btree') AS btree_bytes,
  pg_size_pretty(pg_relation_size('idx_events_created_brin')) AS brin_size,
  pg_relation_size('idx_events_created_brin') AS brin_bytes,
  ROUND(
    pg_relation_size('idx_events_created_btree')::numeric
    / NULLIF(pg_relation_size('idx_events_created_brin'), 0),
    1
  ) || 'x' AS btree_to_brin_ratio;`,
    matchScenario: 'brin-vs-btree',
  },
  {
    id: 'partial-index-failed',
    label: "6. 部分インデックス (WHERE status = 'failed')",
    description:
      '少数派の failed 行だけに部分インデックスを張り、インデックスサイズ削減と高速な Index Scan を同時に検証します。',
    sql: `CREATE INDEX IF NOT EXISTS idx_events_failed_partial
  ON events (created_at DESC)
  WHERE status = 'failed';
ANALYZE events;
SELECT
  pg_size_pretty(pg_relation_size('idx_events_failed_partial')) AS partial_size,
  pg_relation_size('idx_events_failed_partial') AS partial_bytes,
  pg_size_pretty(pg_relation_size('events_pkey')) AS full_pk_size,
  pg_relation_size('events_pkey') AS full_pk_bytes;
EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT id, tenant_id, status, created_at
FROM events
WHERE status = 'failed'
  AND created_at >= NOW() - INTERVAL '2 hours'
ORDER BY created_at DESC
LIMIT 25;`,
    matchScenario: 'partial-index',
  },
];

const SEED_SQL = `
CREATE TABLE events (
  id BIGSERIAL PRIMARY KEY,
  tenant_id INT NOT NULL,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  payload TEXT NOT NULL
);

INSERT INTO events (tenant_id, status, created_at, payload)
SELECT
  CASE WHEN g % 10 < 8 THEN 1 ELSE (g % 50) + 2 END AS tenant_id,
  CASE
    WHEN g % 100 = 0 THEN 'pending'
    WHEN g % 20 = 0 THEN 'failed'
    ELSE 'done'
  END AS status,
  NOW() - ((50000 - g) || ' seconds')::INTERVAL AS created_at,
  'evt-' || g || '-' || repeat('x', 24) AS payload
FROM generate_series(1, 50000) AS g;

ANALYZE events;
`;

function stripLeadingComments(sql: string): string {
  return sql
    .replace(/^\s*(?:--[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*/g, '')
    .trim();
}

function isSingleExplainableQuery(sql: string): boolean {
  const trimmed = stripLeadingComments(sql).replace(/;+\s*$/, '');
  if (!trimmed) return false;
  const withoutStrings = trimmed.replace(/'(?:''|[^'])*'/g, '');
  if (withoutStrings.includes(';')) return false;
  return /^(?:SELECT|WITH)\b/i.test(trimmed);
}

function isExplainResult(result: PGliteQueryResult): boolean {
  return (
    result.fields.length === 1 &&
    result.fields[0]?.name.toUpperCase() === 'QUERY PLAN'
  );
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function LabPage({ scenarioId }: LabPageProps) {
  const initialPreset =
    LAB_PRESETS.find((p) => scenarioId && p.matchScenario === scenarioId) ??
    LAB_PRESETS[0]!;

  const [labState, setLabState] = useState<LabState>({ status: 'idle' });
  const [sql, setSql] = useState<string>(initialPreset.sql);
  const [seedTimeMs, setSeedTimeMs] = useState<number | null>(null);
  const dbRef = useRef<PGliteHandle | null>(null);

  useEffect(() => {
    if (!scenarioId) return;
    const matched = LAB_PRESETS.find((p) => p.matchScenario === scenarioId);
    if (matched) {
      setSql(matched.sql);
    }
  }, [scenarioId]);

  useEffect(() => {
    return () => {
      const db = dbRef.current;
      dbRef.current = null;
      if (db) {
        void db.close().catch(() => {});
      }
    };
  }, []);

  const bootEngine = async () => {
    try {
      setLabState({
        status: 'loading',
        stage: 'PostgreSQL (WASM) モジュールを読み込み中...',
      });

      const { PGlite } = await import('@electric-sql/pglite');

      setLabState({
        status: 'loading',
        stage: 'メモリ内インスタンスを初期化中...',
      });

      const db = (new PGlite() as unknown) as PGliteHandle;

      setLabState({
        status: 'loading',
        stage: '偏りのある 50,000 行の events テーブルを生成・ANALYZE 中...',
      });

      const t0 = performance.now();
      await db.exec(SEED_SQL);
      const elapsed = Math.round(performance.now() - t0);

      dbRef.current = db;
      setSeedTimeMs(elapsed);
      setLabState({ status: 'ready' });
    } catch (err: unknown) {
      setLabState({
        status: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'PostgreSQL (WASM) の起動に失敗しました。',
        recoverable: true,
      });
    }
  };

  const resetDatabase = async () => {
    const prev = dbRef.current;
    dbRef.current = null;
    if (prev) {
      await prev.close().catch(() => {});
    }
    await bootEngine();
  };

  const executeSql = async (targetSql: string) => {
    const db = dbRef.current;
    if (!db) return;

    const trimmed = targetSql.trim();
    if (!trimmed) return;

    const previousResult =
      labState.status === 'ready' || labState.status === 'running'
        ? labState.lastResult
        : undefined;

    setLabState({
      status: 'running',
      sql: trimmed,
      lastResult: previousResult,
    });

    try {
      if (isSingleExplainableQuery(trimmed)) {
        const cleanSql = trimmed.replace(/;+\s*$/, '');
        const explainRes = await db.query(
          `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${cleanSql}`,
        );
        const rawPlan = explainRes.rows[0]?.['QUERY PLAN'];
        const parsed = parsePgExplain(rawPlan);

        const dataRes = await db.query(cleanSql);
        const columns = dataRes.fields.map((f) => f.name);
        const sampleRows = dataRes.rows.slice(0, 20);

        const result: LabExecutionResult = {
          sql: trimmed,
          executionTimeMs: parsed.executionTimeMs,
          planningTimeMs: parsed.planningTimeMs,
          rowCount: dataRes.rows.length,
          columns,
          sampleRows,
          nodes: parsed.nodes,
          primaryBottleneck: parsed.primaryBottleneck,
          pagesOrRowsSummary: parsed.pagesOrRowsSummary,
          rawExplain:
            typeof rawPlan === 'string'
              ? rawPlan
              : JSON.stringify(rawPlan, null, 2),
        };

        setLabState({ status: 'ready', lastResult: result });
      } else {
        const t0 = performance.now();
        const results = await db.exec(trimmed);
        const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;

        const lastExplain = [...results].reverse().find(isExplainResult);
        const lastData = [...results]
          .reverse()
          .find((r) => r.fields.length > 0 && !isExplainResult(r));

        const columns = lastData ? lastData.fields.map((f) => f.name) : [];
        const sampleRows = lastData ? lastData.rows.slice(0, 20) : [];
        const rowCount = lastData ? lastData.rows.length : 0;

        let parsedExplain: ReturnType<typeof parsePgExplain> | null = null;
        let rawExplainJson = '';

        if (lastExplain) {
          const rawPlan = lastExplain.rows[0]?.['QUERY PLAN'];
          try {
            parsedExplain = parsePgExplain(rawPlan);
            rawExplainJson =
              typeof rawPlan === 'string'
                ? rawPlan
                : JSON.stringify(rawPlan, null, 2);
          } catch {
            parsedExplain = null;
          }
        }

        if (parsedExplain) {
          const result: LabExecutionResult = {
            sql: trimmed,
            executionTimeMs: parsedExplain.executionTimeMs,
            planningTimeMs: parsedExplain.planningTimeMs,
            rowCount,
            columns,
            sampleRows,
            nodes: parsedExplain.nodes,
            primaryBottleneck: parsedExplain.primaryBottleneck,
            pagesOrRowsSummary: parsedExplain.pagesOrRowsSummary,
            rawExplain: rawExplainJson,
          };
          setLabState({ status: 'ready', lastResult: result });
        } else if (lastExplain) {
          const plainPlan = lastExplain.rows
            .map((r) => String(r['QUERY PLAN'] ?? ''))
            .join('\n');
          const result: LabExecutionResult = {
            sql: trimmed,
            executionTimeMs: elapsedMs,
            rowCount,
            columns,
            sampleRows,
            nodes: [],
            primaryBottleneck: 'EXPLAIN テキスト出力',
            pagesOrRowsSummary: `${results.length} ステートメント実行`,
            rawExplain: plainPlan,
          };
          setLabState({ status: 'ready', lastResult: result });
        } else {
          const result: LabExecutionResult = {
            sql: trimmed,
            executionTimeMs: elapsedMs,
            rowCount,
            columns,
            sampleRows,
            nodes: [],
            primaryBottleneck: 'DDL / DML 直接実行',
            pagesOrRowsSummary: `${results.length} ステートメント実行 / ${rowCount.toLocaleString()} 行返却`,
            rawExplain:
              'DDL・DML を含む複数ステートメントを直接実行しました。下の結果プレビューを確認してください。SELECT 単文または EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) を実行すると計画ツリーが表示されます。',
          };
          setLabState({ status: 'ready', lastResult: result });
        }
      }
    } catch (err: unknown) {
      setLabState({
        status: 'error',
        message:
          err instanceof Error ? err.message : 'SQL の実行に失敗しました。',
        recoverable: true,
      });
    }
  };

  const activeResult =
    labState.status === 'ready' || labState.status === 'running'
      ? labState.lastResult
      : undefined;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-text sm:text-2xl">
            SQL を試す (PGlite)
          </h1>
          <p className="mt-0.5 text-xs text-text-muted sm:text-sm">
            ブラウザ上で動作する本物の PostgreSQL (WASM) に 50,000 行を生成し、EXPLAIN (ANALYZE, BUFFERS) をライブ検証します。
          </p>
        </div>

        {(labState.status === 'ready' || labState.status === 'running') && (
          <div className="flex items-center gap-2">
            {seedTimeMs !== null && (
              <span className="rounded-lg border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-text-muted tabular-nums">
                50,000行生成: {seedTimeMs} ms
              </span>
            )}
            <button
              type="button"
              onClick={resetDatabase}
              disabled={labState.status === 'running'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-text hover:border-primary hover:text-primary disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>DB初期化</span>
            </button>
          </div>
        )}
      </header>

      {labState.status === 'idle' && (
        <section className="rounded-2xl border border-border bg-surface p-6 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-pg-soft text-pg">
            <Database className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-base font-bold text-text sm:text-lg">
            ブラウザ内 PostgreSQL をオンデマンド起動
          </h2>
          <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-text-muted sm:text-sm">
            初期読み込みを軽く保つため、ボタンを押したタイミングでのみ PGlite (WASM) を読み込みます。起動時に偏りのある 50,000 行の
            <code className="mx-1 rounded bg-surface-2 px-1 py-0.5 font-mono text-text">
              events
            </code>
            テーブルを自動生成します。
          </p>
          <button
            type="button"
            onClick={bootEngine}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-fg shadow-xs transition-colors hover:bg-primary-hover"
          >
            <Terminal className="h-4 w-4" aria-hidden="true" />
            <span>PostgreSQL (WASM) を起動する</span>
          </button>
        </section>
      )}

      {labState.status === 'loading' && (
        <section className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-surface p-8 text-center">
          <Loader2
            className="h-7 w-7 animate-spin text-primary"
            aria-hidden="true"
          />
          <p className="text-sm font-semibold text-text">{labState.stage}</p>
        </section>
      )}

      {labState.status === 'error' && (
        <section className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)]/30 p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-[var(--danger)]">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>エラーが発生しました</span>
          </div>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap font-mono text-xs text-text">
            {labState.message}
          </pre>
          {labState.recoverable && (
            <div className="mt-3 flex gap-2">
              {dbRef.current ? (
                <button
                  type="button"
                  onClick={() => setLabState({ status: 'ready' })}
                  className="rounded-lg bg-surface px-3 py-1.5 text-xs font-semibold text-text hover:bg-surface-2"
                >
                  エディタに戻る
                </button>
              ) : (
                <button
                  type="button"
                  onClick={bootEngine}
                  className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-fg hover:bg-primary-hover"
                >
                  再起動を試す
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {(labState.status === 'ready' || labState.status === 'running') && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="space-y-4 lg:col-span-5">
            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-text-muted">
                <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>プリセット（クリックでSQLをセット）</span>
              </div>
              <div className="mt-2.5 flex flex-col gap-2">
                {LAB_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSql(preset.sql)}
                    className="rounded-lg border border-border bg-surface-2/60 p-2.5 text-left transition-colors hover:border-primary hover:bg-surface"
                  >
                    <div className="text-xs font-bold text-text">
                      {preset.label}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-text-muted">
                      {preset.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-4">
              <label
                htmlFor="lab-sql-editor"
                className="block text-xs font-bold text-text"
              >
                SQL エディタ
              </label>
              <p className="mt-0.5 text-[11px] text-text-muted">
                SELECT / WITH 単文は自動で EXPLAIN JSON を付与します。DDL と SELECT / EXPLAIN JSON の連続実行にも対応しています。
              </p>
              <textarea
                id="lab-sql-editor"
                value={sql}
                onChange={(e) => setSql(e.target.value)}
                rows={9}
                spellCheck={false}
                className="mt-2 w-full rounded-lg border border-border bg-surface-2 p-3 font-mono text-xs leading-relaxed text-text focus:border-primary focus:outline-none"
              />
              <button
                type="button"
                disabled={labState.status === 'running'}
                onClick={() => executeSql(sql)}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-fg transition-colors hover:bg-primary-hover disabled:opacity-60"
              >
                {labState.status === 'running' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>実行中...</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>EXPLAIN ANALYZE で実行</span>
                  </>
                )}
              </button>
            </div>
          </section>

          <section className="space-y-4 lg:col-span-7">
            {!activeResult ? (
              <div className="flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface/60 p-6 text-center text-xs text-text-muted">
                <Terminal className="h-6 w-6 text-text-muted/60" aria-hidden="true" />
                <p className="mt-2">
                  左のプリセットを選ぶか SQL を入力し、「EXPLAIN ANALYZE で実行」を押すと実行計画と結果がここに表示されます。
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-xl border border-border bg-surface p-3">
                    <div className="flex items-center gap-1 text-[11px] text-text-muted">
                      <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      <span>実行時間</span>
                    </div>
                    <div className="mt-1 font-mono text-base font-bold text-text tabular-nums">
                      {activeResult.executionTimeMs.toFixed(2)} ms
                    </div>
                    {activeResult.planningTimeMs !== undefined && (
                      <div className="font-mono text-[10px] text-text-muted tabular-nums">
                        Plan: {activeResult.planningTimeMs.toFixed(2)} ms
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-border bg-surface p-3">
                    <div className="text-[11px] text-text-muted">
                      ページ / 行数
                    </div>
                    <div className="mt-1 text-xs font-semibold text-text">
                      {activeResult.pagesOrRowsSummary}
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-surface p-3">
                    <div className="text-[11px] text-text-muted">
                      主なボトルネック
                    </div>
                    <div className="mt-1 break-words font-mono text-[11px] font-semibold text-text">
                      {activeResult.primaryBottleneck}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-surface p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted">
                      実行計画ツリー (PGlite 実測)
                    </h2>
                    <span className="rounded-full bg-pg-soft px-2 py-0.5 text-[10px] font-semibold text-pg">
                      PGlite実測
                    </span>
                  </div>
                  <PlanTree
                    nodes={activeResult.nodes}
                    engine="postgres"
                    emptyMessage={activeResult.rawExplain}
                  />
                  {activeResult.nodes.length > 0 && (
                    <details className="mt-3 rounded-lg border border-border bg-surface-2/60">
                      <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-text-muted hover:text-text">
                        生の EXPLAIN JSON を表示
                      </summary>
                      <pre className="max-h-64 overflow-x-auto border-t border-border p-3 font-mono text-[11px] text-text">
                        {activeResult.rawExplain}
                      </pre>
                    </details>
                  )}
                </div>

                {activeResult.columns.length > 0 && (
                  <div className="overflow-hidden rounded-xl border border-border bg-surface">
                    <div className="flex items-center justify-between border-b border-border bg-surface-2 px-4 py-2 text-xs">
                      <span className="font-bold text-text">
                        結果プレビュー
                      </span>
                      <span className="font-mono text-[11px] text-text-muted tabular-nums">
                        {activeResult.sampleRows.length} /{' '}
                        {activeResult.rowCount.toLocaleString()} 行表示
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left font-mono text-xs">
                        <thead>
                          <tr className="border-b border-border bg-surface-2/50">
                            {activeResult.columns.map((col) => (
                              <th
                                key={col}
                                className="whitespace-nowrap px-3 py-2 font-semibold text-text-muted"
                              >
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {activeResult.sampleRows.map((row, idx) => (
                            <tr key={idx}>
                              {activeResult.columns.map((col) => (
                                <td
                                  key={col}
                                  className="max-w-[220px] truncate whitespace-nowrap px-3 py-1.5 text-text"
                                >
                                  {formatCellValue(row[col])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
