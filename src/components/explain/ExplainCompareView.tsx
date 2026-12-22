import { AlertTriangle, Clock, Layers, Sparkles } from 'lucide-react';
import { PlanTree } from '@/components/explain/PlanTree';
import type {
  EnginePlanSnapshot,
  Provenance,
  QueryVariantSnapshot,
} from '@/types/domain';

export interface ExplainCompareViewProps {
  variant: QueryVariantSnapshot;
  variantKey: 'before' | 'after';
}

const PROVENANCE_META: Record<
  Provenance,
  { label: string; className: string }
> = {
  'docker-measured': {
    label: 'Docker実測',
    className: 'bg-[var(--ok-soft)] text-[var(--ok)]',
  },
  'pglite-measured': {
    label: 'PGlite実測',
    className: 'bg-pg-soft text-pg',
  },
  'pending-docker-ci': {
    label: 'CI計測待ち',
    className: 'bg-[var(--warn-soft)] text-[var(--warn)]',
  },
};

function ProvenanceBadge({ provenance }: { provenance: Provenance }) {
  const meta = PROVENANCE_META[provenance];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

function formatMs(ms: number): string {
  if (ms === 0) return '0.00 ms';
  if (ms < 10) return `${ms.toFixed(2)} ms`;
  return `${ms.toFixed(1)} ms`;
}

function EnginePlanPanel({
  snapshot,
  variantKey,
}: {
  snapshot: EnginePlanSnapshot;
  variantKey: 'before' | 'after';
}) {
  const isPg = snapshot.engine === 'postgres';
  const engineTitle = isPg ? 'PostgreSQL' : 'MySQL (InnoDB)';
  const accentBorder = isPg ? 'border-t-pg' : 'border-t-mysql';
  const badgeColor = isPg
    ? 'bg-pg-soft text-pg'
    : 'bg-mysql-soft text-mysql';

  const metricEntries = snapshot.metrics
    ? Object.entries(snapshot.metrics)
    : [];

  return (
    <section
      className={`flex flex-col gap-3 rounded-xl border border-border border-t-4 ${accentBorder} bg-surface p-4 shadow-xs`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-md px-2 py-0.5 text-xs font-bold ${badgeColor}`}
          >
            {engineTitle}
          </span>
          <span className="font-mono text-xs text-text-muted">
            {snapshot.version}
          </span>
        </div>
        <ProvenanceBadge provenance={snapshot.provenance} />
      </div>

      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-border pb-2.5 text-xs tabular-nums">
        <div>
          <span className="text-text-muted">実行時間: </span>
          <span className="font-mono text-sm font-bold text-text">
            {formatMs(snapshot.executionTimeMs)}
          </span>
        </div>
        {snapshot.planningTimeMs !== undefined && (
          <div>
            <span className="text-text-muted">Plan: </span>
            <span className="font-mono text-text">
              {formatMs(snapshot.planningTimeMs)}
            </span>
          </div>
        )}
      </div>

      {metricEntries.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {metricEntries.map(([key, val]) => (
            <span
              key={key}
              className="rounded bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-text-muted"
            >
              {key}: <strong className="text-text">{String(val)}</strong>
            </span>
          ))}
        </div>
      )}

      <div key={`${snapshot.engine}-${variantKey}`} className="min-h-[120px]">
        <PlanTree nodes={snapshot.nodes} engine={snapshot.engine} />
      </div>

      <details
        key={`raw-${snapshot.engine}-${variantKey}`}
        className="rounded-lg border border-border bg-surface-2/60"
      >
        <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-text-muted hover:text-text">
          生の EXPLAIN 出力を表示
        </summary>
        <pre className="max-h-72 overflow-x-auto border-t border-border p-3 font-mono text-[11px] leading-relaxed text-text">
          {snapshot.rawExplain}
        </pre>
      </details>
    </section>
  );
}

export function ExplainCompareView({
  variant,
  variantKey,
}: ExplainCompareViewProps) {
  const { postgres, mysql } = variant;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border border-l-4 border-l-primary bg-primary-soft/25 p-4">
        <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-primary">
          <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>なぜこの差が出るか（{variant.label}）</span>
        </div>
        <p className="mt-1.5 text-sm leading-relaxed text-text">
          {variant.causalSummary}
        </p>
        <details className="mt-2.5">
          <summary className="cursor-pointer select-none text-xs font-medium text-primary hover:underline">
            実行クエリ SQL を確認
          </summary>
          <pre className="mt-2 overflow-x-auto rounded-lg border border-border bg-surface p-3 font-mono text-xs leading-relaxed text-text">
            {variant.sql}
          </pre>
        </details>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
            <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>実行時間</span>
          </div>
          <div className="mt-2 space-y-1.5 text-xs tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-pg">PostgreSQL</span>
              <span className="font-mono text-sm font-bold text-text">
                {formatMs(postgres.executionTimeMs)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-mysql">MySQL</span>
              <span className="font-mono text-sm font-bold text-text">
                {formatMs(mysql.executionTimeMs)}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
            <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>ページ / 行数</span>
          </div>
          <div className="mt-2 space-y-1.5 text-xs">
            <div>
              <span className="font-semibold text-pg">PG: </span>
              <span className="text-text">{postgres.pagesOrRowsSummary}</span>
            </div>
            <div>
              <span className="font-semibold text-mysql">MySQL: </span>
              <span className="text-text">{mysql.pagesOrRowsSummary}</span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
            <AlertTriangle
              className="h-3.5 w-3.5 text-[var(--danger)]"
              aria-hidden="true"
            />
            <span>主なボトルネック</span>
          </div>
          <div className="mt-2 space-y-1.5 text-xs">
            <div className="break-words">
              <span className="font-semibold text-pg">PG: </span>
              <span className="font-mono text-[11px] text-text">
                {postgres.primaryBottleneck}
              </span>
            </div>
            <div className="break-words">
              <span className="font-semibold text-mysql">MySQL: </span>
              <span className="font-mono text-[11px] text-text">
                {mysql.primaryBottleneck}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <EnginePlanPanel snapshot={postgres} variantKey={variantKey} />
        <EnginePlanPanel snapshot={mysql} variantKey={variantKey} />
      </div>
    </div>
  );
}
