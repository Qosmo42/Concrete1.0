import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Database,
  RefreshCw,
  Terminal,
} from 'lucide-react';
import { ExplainCompareView } from '@/components/explain/ExplainCompareView';
import { navigate } from '@/lib/router';
import type { BenchmarkIndex, BenchmarkScenario } from '@/types/domain';

export interface ComparePageProps {
  scenarioId?: string;
}

type VariantMode = 'before' | 'after';

export function ComparePage({ scenarioId }: ComparePageProps) {
  const [indexData, setIndexData] = useState<BenchmarkIndex | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [indexLoading, setIndexLoading] = useState(true);

  const [scenario, setScenario] = useState<BenchmarkScenario | null>(null);
  const [scenarioError, setScenarioError] = useState<string | null>(null);
  const [scenarioLoading, setScenarioLoading] = useState(false);

  const [mode, setMode] = useState<VariantMode>('before');
  const [reloadToken, setReloadToken] = useState(0);

  const baseUrl = import.meta.env.BASE_URL;

  useEffect(() => {
    let cancelled = false;
    setIndexLoading(true);
    setIndexError(null);

    fetch(`${baseUrl}data/benchmarks/index.json`)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ベンチマーク一覧の取得に失敗しました`);
        }
        return res.json() as Promise<BenchmarkIndex>;
      })
      .then((data) => {
        if (!cancelled) {
          setIndexData(data);
          setIndexLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setIndexError(
            err instanceof Error ? err.message : 'データの読み込みに失敗しました',
          );
          setIndexLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [baseUrl, reloadToken]);

  const activeScenarioId = (() => {
    if (!indexData || indexData.scenarios.length === 0) return undefined;
    if (
      scenarioId &&
      indexData.scenarios.some((entry) => entry.id === scenarioId)
    ) {
      return scenarioId;
    }
    return indexData.scenarios[0]?.id;
  })();

  useEffect(() => {
    if (!activeScenarioId) return;
    let cancelled = false;
    setMode('before');
    setScenarioLoading(true);
    setScenarioError(null);

    fetch(
      `${baseUrl}data/benchmarks/${encodeURIComponent(activeScenarioId)}.json`,
    )
      .then((res) => {
        if (!res.ok) {
          throw new Error(
            `HTTP ${res.status}: シナリオ (${activeScenarioId}) の取得に失敗しました`,
          );
        }
        return res.json() as Promise<BenchmarkScenario>;
      })
      .then((data) => {
        if (!cancelled) {
          setScenario(data);
          setScenarioLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setScenarioError(
            err instanceof Error ? err.message : 'シナリオの読み込みに失敗しました',
          );
          setScenarioLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeScenarioId, baseUrl, reloadToken]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-text sm:text-2xl">
              EXPLAIN 実測比較
            </h1>
            <p className="mt-0.5 text-xs text-text-muted sm:text-sm">
              PostgreSQL 17 と MySQL 8.4 (InnoDB) の実行計画・I/O・ボトルネックを並べて比較します。
            </p>
          </div>
          {indexData && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-text-muted tabular-nums">
              <Database className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>
                データ規模:{' '}
                <strong className="font-mono text-text">
                  {indexData.datasetRows.toLocaleString()}
                </strong>{' '}
                行
              </span>
            </div>
          )}
        </div>
      </header>

      {indexLoading && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-8 w-32 animate-pulse rounded-full bg-surface-2"
              />
            ))}
          </div>
          <div className="h-64 animate-pulse rounded-xl border border-border bg-surface" />
        </div>
      )}

      {indexError && (
        <div className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)]/30 p-4 text-sm text-text">
          <div className="flex items-center gap-2 font-bold text-[var(--danger)]">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>ベンチマークデータを読み込めませんでした</span>
          </div>
          <p className="mt-1 text-xs text-text-muted">{indexError}</p>
          <button
            type="button"
            onClick={() => setReloadToken((t) => t + 1)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-surface px-3 py-1.5 text-xs font-semibold text-text shadow-xs hover:bg-surface-2"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>再試行</span>
          </button>
        </div>
      )}

      {indexData && indexData.scenarios.length > 0 && (
        <section aria-label="シナリオ選択" className="flex flex-wrap gap-2">
          {indexData.scenarios.map((entry) => {
            const active = entry.id === activeScenarioId;
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => {
                  navigate({ page: 'compare', scenarioId: entry.id });
                }}
                aria-pressed={active}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-primary bg-primary text-primary-fg'
                    : 'border-border bg-surface text-text hover:border-primary hover:text-primary'
                }`}
              >
                {entry.title}
              </button>
            );
          })}
        </section>
      )}

      {scenarioError && (
        <div className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)]/30 p-4 text-sm text-text">
          <div className="flex items-center gap-2 font-bold text-[var(--danger)]">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>シナリオの読み込みエラー</span>
          </div>
          <p className="mt-1 text-xs text-text-muted">{scenarioError}</p>
        </div>
      )}

      {scenarioLoading && !scenario && (
        <div className="h-80 animate-pulse rounded-xl border border-border bg-surface" />
      )}

      {scenario && (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <span className="rounded bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-primary">
                {scenario.category}
              </span>
              <h2 className="mt-1 text-base font-bold text-text sm:text-lg">
                {scenario.title}
              </h2>
            </div>

            <div
              role="group"
              aria-label="改善前・改善後の切替"
              className="inline-grid shrink-0 grid-cols-2 rounded-lg border border-border bg-surface-2 p-1"
            >
              <button
                type="button"
                aria-pressed={mode === 'before'}
                onClick={() => setMode('before')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mode === 'before'
                    ? 'bg-surface text-[var(--danger)] shadow-xs'
                    : 'text-text-muted hover:text-text'
                }`}
              >
                改善前 (Before)
              </button>
              <button
                type="button"
                aria-pressed={mode === 'after'}
                onClick={() => setMode('after')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  mode === 'after'
                    ? 'bg-surface text-[var(--ok)] shadow-xs'
                    : 'text-text-muted hover:text-text'
                }`}
              >
                改善後 (After)
              </button>
            </div>
          </div>

          <ExplainCompareView
            variant={mode === 'before' ? scenario.before : scenario.after}
            variantKey={mode}
          />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="rounded-xl border border-border bg-surface p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted">
                データセット条件
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-text">
                {scenario.datasetSummary}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={`#/chapters/${encodeURIComponent(scenario.chapterId)}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text no-underline hover:border-primary hover:text-primary"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>解説チャプターを読む</span>
                </a>
                <a
                  href={`#/lab/${encodeURIComponent(scenario.id)}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text no-underline hover:border-primary hover:text-primary"
                >
                  <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>PGlite で試す</span>
                </a>
              </div>
            </section>

            <section className="rounded-xl border border-border bg-surface p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted">
                実務でのポイント
              </h3>
              <ul className="mt-2 space-y-2 text-sm text-text">
                {scenario.takeaways.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ok)]"
                      aria-hidden="true"
                    />
                    <span className="leading-relaxed">{point}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
