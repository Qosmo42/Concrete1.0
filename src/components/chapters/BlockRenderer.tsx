import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Database,
  Info,
  Lightbulb,
} from 'lucide-react';
import { DbFigure } from '@/components/figures/DbFigures';
import { RichText } from '@/components/RichText';
import type { CalloutTone, ContentBlock } from '@/types/domain';

export interface BlockRendererProps {
  blocks: ContentBlock[];
}

const CALLOUT_STYLE: Record<
  CalloutTone,
  { container: string; title: string; icon: typeof Info }
> = {
  info: {
    container: 'border-l-primary bg-primary-soft/25',
    title: 'text-primary',
    icon: Info,
  },
  tip: {
    container: 'border-l-[var(--ok)] bg-[var(--ok-soft)]/40',
    title: 'text-[var(--ok)]',
    icon: Lightbulb,
  },
  warn: {
    container: 'border-l-[var(--warn)] bg-[var(--warn-soft)]/50',
    title: 'text-[var(--warn)]',
    icon: AlertTriangle,
  },
  pg: {
    container: 'border-l-pg bg-pg-soft/45',
    title: 'text-pg',
    icon: Database,
  },
  mysql: {
    container: 'border-l-mysql bg-mysql-soft/45',
    title: 'text-mysql',
    icon: Database,
  },
};

function CodeBlock({
  code,
  language,
  label,
}: {
  code: string;
  language: 'sql' | 'text' | 'json';
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-2 px-3 py-1.5 text-xs">
        <div className="flex items-center gap-2">
          <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-text-muted">
            {language}
          </span>
          {label && <span className="font-medium text-text">{label}</span>}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-text-muted transition-colors hover:bg-surface hover:text-text"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[var(--ok)]" aria-hidden="true" />
              <span>コピー済</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>コピー</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-text">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderBlock(block: ContentBlock, index: number) {
  switch (block.type) {
    case 'paragraph':
      return (
        <p key={index} className="text-[15px] leading-7 text-text">
          <RichText text={block.text} />
        </p>
      );

    case 'callout': {
      const style = CALLOUT_STYLE[block.tone];
      const Icon = style.icon;
      return (
        <aside
          key={index}
          className={`rounded-xl border border-border border-l-4 p-4 ${style.container}`}
        >
          <div
            className={`flex items-center gap-1.5 text-sm font-bold ${style.title}`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{block.title}</span>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-text">
            <RichText text={block.body} />
          </p>
        </aside>
      );
    }

    case 'figure':
      return (
        <div key={index} className="my-2">
          <DbFigure figureId={block.figureId} caption={block.caption} />
        </div>
      );

    case 'compareTable':
      return (
        <div
          key={index}
          className="overflow-hidden rounded-xl border border-border bg-surface"
        >
          {block.title && (
            <div className="border-b border-border bg-surface-2 px-4 py-2 text-xs font-bold text-text">
              {block.title}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-border bg-surface-2/70">
                  <th className="px-3.5 py-2.5 font-semibold text-text-muted">
                    観点
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold text-pg">
                    PostgreSQL
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold text-mysql">
                    MySQL (InnoDB)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {block.rows.map((row) => (
                  <tr key={row.aspect} className="align-top">
                    <th className="whitespace-nowrap px-3.5 py-2.5 font-medium text-text">
                      <RichText text={row.aspect} />
                    </th>
                    <td className="px-3.5 py-2.5 leading-relaxed text-text">
                      <RichText text={row.postgres} />
                    </td>
                    <td className="px-3.5 py-2.5 leading-relaxed text-text">
                      <RichText text={row.mysql} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );

    case 'code':
      return (
        <CodeBlock
          key={index}
          code={block.code}
          language={block.language}
          label={block.label}
        />
      );

    case 'scenarioLink':
      return (
        <a
          key={index}
          href={`#/compare/${encodeURIComponent(block.scenarioId)}`}
          className="group flex items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary-soft/20 p-4 text-text no-underline transition-colors hover:border-primary hover:bg-primary-soft/35"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-primary">
              実測 EXPLAIN を比較する
            </div>
            <div className="mt-0.5 text-sm font-bold text-text">
              {block.title}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-text-muted">
              <RichText text={block.description} />
            </p>
          </div>
          <ArrowRight
            className="h-5 w-5 shrink-0 text-primary transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </a>
      );

    default: {
      const _exhaustive: never = block;
      return _exhaustive;
    }
  }
}

export function BlockRenderer({ blocks }: BlockRendererProps) {
  return (
    <div className="space-y-4">
      {blocks.map((block, index) => renderBlock(block, index))}
    </div>
  );
}
