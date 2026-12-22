import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  FileText,
  Search,
  Terminal,
} from 'lucide-react';
import { RichText } from '@/components/RichText';
import { GLOSSARY } from '@/content/glossary';
import { SOURCES } from '@/content/sources';
import type { EngineId } from '@/types/domain';

export type SearchTab = 'glossary' | 'sources' | 'cheatsheet';
type EngineFilter = 'all' | EngineId | 'both';

export interface SearchPageProps {
  initialTab?: SearchTab;
}

interface CheatCommand {
  purpose: string;
  postgres: string;
  mysql: string;
  note: string;
}

const CHEAT_COMMANDS: CheatCommand[] = [
  {
    purpose: '実行計画 + 実測時間 + I/O 確認',
    postgres: 'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)\nSELECT ...;',
    mysql: 'EXPLAIN ANALYZE\nSELECT ...;',
    note: 'PG は Shared Hit/Read ページ数まで表示。MySQL 8.0.18+ の EXPLAIN ANALYZE はツリー形式で実測時間と行数を表示。',
  },
  {
    purpose: 'テーブル統計・デッドタプル / 断片化確認',
    postgres:
      "SELECT relname, n_live_tup, n_dead_tup, last_autovacuum\nFROM pg_stat_user_tables\nORDER BY n_dead_tup DESC;",
    mysql:
      "SELECT table_name, table_rows, data_length, index_length, data_free\nFROM information_schema.tables\nWHERE table_schema = DATABASE();",
    note: 'PG は MVCC デッドタプル数を直接監視。MySQL は data_free と InnoDB ステータスでパージ遅延や断片化を確認。',
  },
  {
    purpose: '実行中クエリとロック待機確認',
    postgres:
      "SELECT pid, state, wait_event_type, wait_event, query\nFROM pg_stat_activity\nWHERE state <> 'idle';",
    mysql:
      "SELECT * FROM performance_schema.data_lock_waits;\nSHOW FULL PROCESSLIST;",
    note: 'ロック詰まり時は PG の pg_blocking_pids(pid) や MySQL の data_locks / data_lock_waits が一次情報。',
  },
  {
    purpose: 'インデックス利用状況と未使用インデックス',
    postgres:
      'SELECT relname, indexrelname, idx_scan, idx_tup_read\nFROM pg_stat_user_indexes\nORDER BY idx_scan ASC;',
    mysql:
      'SELECT object_name, index_name, count_star\nFROM performance_schema.table_io_waits_summary_by_index_usage\nWHERE index_name IS NOT NULL;',
    note: '書き込み負荷を減らすため、使われていないセカンダリインデックスを定量的に特定する。',
  },
  {
    purpose: '統計情報の手動更新',
    postgres: 'ANALYZE events;',
    mysql: 'ANALYZE TABLE events;',
    note: '大量 INSERT / DELETE 直後に推定行数が大きく外れる場合、統計情報を最新化して計画を正す。',
  },
];

const ENGINE_FILTER_OPTIONS: Array<{ value: EngineFilter; label: string }> = [
  { value: 'all', label: 'すべて' },
  { value: 'postgres', label: 'PostgreSQL' },
  { value: 'mysql', label: 'MySQL' },
  { value: 'both', label: '共通' },
];

function EngineBadge({ engine }: { engine: EngineId | 'both' }) {
  if (engine === 'postgres') {
    return (
      <span className="rounded-full bg-pg-soft px-2 py-0.5 text-[10px] font-bold text-pg">
        PostgreSQL
      </span>
    );
  }
  if (engine === 'mysql') {
    return (
      <span className="rounded-full bg-mysql-soft px-2 py-0.5 text-[10px] font-bold text-mysql">
        MySQL
      </span>
    );
  }
  return (
    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-text-muted">
      共通
    </span>
  );
}

export function SearchPage({ initialTab = 'glossary' }: SearchPageProps) {
  const [tab, setTab] = useState<SearchTab>(initialTab);
  const [query, setQuery] = useState('');
  const [engineFilter, setEngineFilter] = useState<EngineFilter>('all');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const filteredGlossary = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GLOSSARY.filter((item) => {
      if (engineFilter !== 'all' && item.engine !== engineFilter) return false;
      if (!q) return true;
      return (
        item.term.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        (item.contrast?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [query, engineFilter]);

  const filteredSources = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SOURCES.filter((item) => {
      if (engineFilter !== 'all' && item.engine !== engineFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q)
      );
    });
  }, [query, engineFilter]);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <header>
        <h1 className="text-xl font-bold tracking-tight text-text sm:text-2xl">
          調べる・リファレンス
        </h1>
        <p className="mt-0.5 text-xs text-text-muted sm:text-sm">
          内部構造の用語集、MySQL 8.4 / PostgreSQL 17 公式一次資料、現場の調査コマンド早見表。
        </p>
      </header>

      <div
        role="tablist"
        aria-label="リファレンスカテゴリ"
        className="grid grid-cols-3 rounded-xl border border-border bg-surface-2 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'glossary'}
          onClick={() => setTab('glossary')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
            tab === 'glossary'
              ? 'bg-surface text-primary shadow-xs'
              : 'text-text-muted hover:text-text'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          <span>用語集 ({GLOSSARY.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'sources'}
          onClick={() => setTab('sources')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
            tab === 'sources'
              ? 'bg-surface text-primary shadow-xs'
              : 'text-text-muted hover:text-text'
          }`}
        >
          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
          <span>公式資料 ({SOURCES.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'cheatsheet'}
          onClick={() => setTab('cheatsheet')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
            tab === 'cheatsheet'
              ? 'bg-surface text-primary shadow-xs'
              : 'text-text-muted hover:text-text'
          }`}
        >
          <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
          <span>コマンド早見表</span>
        </button>
      </div>

      {tab !== 'cheatsheet' && (
        <div className="space-y-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="キーワードで絞り込み（例: MVCC, B-Tree, VACUUM, Buffer Pool）"
              className="w-full rounded-xl border border-border bg-surface py-2.5 pr-4 pl-9 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {ENGINE_FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={engineFilter === opt.value}
                onClick={() => setEngineFilter(opt.value)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  engineFilter === opt.value
                    ? 'border-primary bg-primary text-primary-fg'
                    : 'border-border bg-surface text-text-muted hover:border-primary hover:text-text'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'glossary' && (
        <div className="space-y-3">
          {filteredGlossary.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-surface p-6 text-center text-xs text-text-muted">
              条件に一致する用語が見つかりませんでした。
            </p>
          ) : (
            filteredGlossary.map((item) => (
              <article
                key={item.id}
                className="rounded-xl border border-border bg-surface p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-text sm:text-base">
                    {item.term}
                  </h2>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-text-muted">
                      {item.category}
                    </span>
                    <EngineBadge engine={item.engine} />
                  </div>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-text">
                  <RichText text={item.summary} />
                </p>
                {item.contrast && (
                  <p className="mt-2 rounded-lg bg-surface-2/70 px-3 py-2 text-xs leading-relaxed text-text-muted">
                    <strong className="text-text">対比ポイント: </strong>
                    <RichText text={item.contrast} />
                  </p>
                )}
                {item.relatedChapterId && (
                  <div className="mt-2.5">
                    <a
                      href={`#/chapters/${encodeURIComponent(item.relatedChapterId)}`}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      関連チャプターを読む →
                    </a>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {tab === 'sources' && (
        <div className="space-y-3">
          {filteredSources.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-surface p-6 text-center text-xs text-text-muted">
              条件に一致する資料が見つかりませんでした。
            </p>
          ) : (
            filteredSources.map((src) => (
              <a
                key={src.id}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group block rounded-xl border border-border bg-surface p-4 no-underline transition-colors hover:border-primary"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <EngineBadge engine={src.engine} />
                      {src.version && (
                        <span className="font-mono text-[11px] text-text-muted">
                          {src.version}
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1.5 text-sm font-bold text-text group-hover:text-primary">
                      {src.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-text-muted">
                      <RichText text={src.note} />
                    </p>
                  </div>
                  <ExternalLink
                    className="mt-1 h-4 w-4 shrink-0 text-text-muted group-hover:text-primary"
                    aria-hidden="true"
                  />
                </div>
              </a>
            ))
          )}
        </div>
      )}

      {tab === 'cheatsheet' && (
        <div className="space-y-4">
          {CHEAT_COMMANDS.map((cmd) => (
            <section
              key={cmd.purpose}
              className="rounded-xl border border-border bg-surface p-4"
            >
              <h2 className="text-sm font-bold text-text">{cmd.purpose}</h2>
              <p className="mt-1 text-xs leading-relaxed text-text-muted">
                {cmd.note}
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-surface-2/60 p-3">
                  <div className="text-[11px] font-bold text-pg">
                    PostgreSQL 17
                  </div>
                  <pre className="mt-1.5 overflow-x-auto font-mono text-[11px] leading-relaxed text-text">
                    {cmd.postgres}
                  </pre>
                </div>
                <div className="rounded-lg border border-border bg-surface-2/60 p-3">
                  <div className="text-[11px] font-bold text-mysql">
                    MySQL 8.4 (InnoDB)
                  </div>
                  <pre className="mt-1.5 overflow-x-auto font-mono text-[11px] leading-relaxed text-text">
                    {cmd.mysql}
                  </pre>
                </div>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
