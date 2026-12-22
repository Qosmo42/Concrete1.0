import type { EngineId, PlanNode } from '@/types/domain';

export interface PlanTreeProps {
  nodes: PlanNode[];
  engine?: EngineId;
  emptyMessage?: string;
}

function isWarningBadge(badge: string): boolean {
  const lower = badge.toLowerCase();
  return (
    lower.includes('seq scan') ||
    lower.includes('full table') ||
    lower.includes('disk') ||
    lower.includes('spill') ||
    lower.includes('misestimate') ||
    lower.includes('filesort') ||
    lower.includes('temporary')
  );
}

function hasRowMisestimate(estimated: number, actual: number): boolean {
  const maxVal = Math.max(estimated, actual);
  const minVal = Math.max(1, Math.min(estimated, actual));
  return maxVal >= 100 && maxVal / minVal >= 10;
}

interface PlanNodeRowProps {
  node: PlanNode;
  depth: number;
  engine?: EngineId;
}

function PlanNodeRow({ node, depth, engine }: PlanNodeRowProps) {
  const barWidth = Math.max(2, Math.min(100, node.pctOfTotal));
  const barColorClass = node.isBottleneck
    ? 'bg-[var(--danger)]'
    : engine === 'postgres'
      ? 'bg-pg'
      : engine === 'mysql'
        ? 'bg-mysql'
        : 'bg-primary';

  const misestimate = hasRowMisestimate(node.estimatedRows, node.actualRows);
  const hasBuffers =
    node.buffersHit !== undefined || node.buffersRead !== undefined;

  const indentPx = Math.min(depth, 4) * 12;

  return (
    <div style={depth > 0 ? { marginLeft: `${indentPx}px` } : undefined}>
      <div
        className={`rounded-lg border border-border p-2.5 transition-colors ${
          node.isBottleneck
            ? 'border-l-4 border-l-[var(--danger)] bg-[var(--danger-soft)]/35'
            : 'border-l-2 border-l-border-strong bg-surface'
        }`}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {depth > 0 && (
              <span
                className="font-mono text-xs text-text-muted"
                aria-hidden="true"
              >
                ↳
              </span>
            )}
            <span className="break-words font-mono text-xs font-semibold text-text sm:text-[13px]">
              {node.operation}
            </span>
            {node.relation && (
              <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-text-muted">
                {node.relation}
              </span>
            )}
            {node.indexName && (
              <span className="rounded bg-primary-soft/60 px-1.5 py-0.5 font-mono text-[11px] text-primary">
                idx: {node.indexName}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                node.isBottleneck
                  ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                  : 'bg-surface-2 text-text'
              }`}
            >
              {node.selfTimeMs.toFixed(2)} ms ({node.pctOfTotal}%)
            </span>
            {node.actualTimeMs > node.selfTimeMs && (
              <span className="font-mono text-[10px] text-text-muted">
                計 {node.actualTimeMs.toFixed(2)} ms
              </span>
            )}
          </div>
        </div>

        <div
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
          aria-hidden="true"
        >
          <div
            className={`h-full rounded-full ${barColorClass}`}
            style={{ width: `${barWidth}%` }}
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-text-muted tabular-nums">
          <span className={misestimate ? 'font-semibold text-[var(--warn)]' : ''}>
            Est: {node.estimatedRows.toLocaleString()} → Actual:{' '}
            {node.actualRows.toLocaleString()} rows
          </span>

          {hasBuffers && (
            <span className="inline-flex items-center gap-1 rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-text">
              Shared Hit: {(node.buffersHit ?? 0).toLocaleString()} / Read:{' '}
              {(node.buffersRead ?? 0).toLocaleString()}
            </span>
          )}
        </div>

        {node.badges.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {node.badges.map((badge) => (
              <span
                key={badge}
                className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                  isWarningBadge(badge)
                    ? 'bg-[var(--warn-soft)] text-[var(--warn)]'
                    : 'bg-surface-2 text-text-muted'
                }`}
              >
                {badge}
              </span>
            ))}
          </div>
        )}
      </div>

      {node.children.length > 0 && (
        <div className="mt-1.5 space-y-1.5 border-l border-dashed border-border-strong/70 pl-2">
          {node.children.map((child) => (
            <PlanNodeRow
              key={child.id}
              node={child}
              depth={depth + 1}
              engine={engine}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function PlanTree({
  nodes,
  engine,
  emptyMessage = '実行計画ノードがありません。',
}: PlanTreeProps) {
  if (nodes.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border bg-surface-2/50 p-3 text-xs text-text-muted">
        {emptyMessage}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {nodes.map((node) => (
        <PlanNodeRow key={node.id} node={node} depth={0} engine={engine} />
      ))}
    </div>
  );
}
