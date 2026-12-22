import { memo } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import type { Transaction } from '@/types';
import { formatCNY } from '@/utils/money';
import { friendlyDate } from '@/utils/date';
import { cn } from '@/utils/cn';

interface Props {
  tx: Transaction;
  color?: string;
  onEdit?: (tx: Transaction) => void;
  onDelete?: (tx: Transaction) => void;
  compact?: boolean;
  style?: React.CSSProperties;
}

/**
 * 流水行组件：React.memo 阻断无关重渲染。
 * 备注字段通过 JSX 文本节点渲染，React 自动转义，杜绝 XSS。
 */
export const TransactionRow = memo(function TransactionRow({ tx, color = '#94A3B8', onEdit, onDelete, compact, style }: Props) {
  const income = tx.type === 'income';
  return (
    <div
      style={style}
      className={cn('group flex items-center gap-3 rounded-inner px-2 transition-colors hover:bg-subtle', compact ? 'py-2' : 'py-2.5')}
    >
      <span
        className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-xs font-semibold"
        style={{ backgroundColor: `${color}1f`, color }}
        aria-hidden
      >
        {tx.category.slice(0, 1)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-fg" title={tx.note || tx.category}>
          {tx.note || tx.category}
        </p>
        <p className="truncate text-xs text-muted">
          {tx.category} · <time dateTime={tx.occurred_at}>{friendlyDate(tx.occurred_at)}</time>
        </p>
      </div>
      <span className={cn('num shrink-0 text-sm font-semibold', income ? 'text-income' : 'text-fg')}>
        {income ? '+' : '-'}
        {formatCNY(tx.amount_cents)}
      </span>
      {(onEdit || onDelete) && (
        <div className="flex shrink-0 gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
          {onEdit && (
            <button
              onClick={() => onEdit(tx)}
              className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-card hover:text-primary"
              aria-label={`编辑 ${tx.note || tx.category}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
          {onDelete && (
            <button
              onClick={() => onDelete(tx)}
              className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-card hover:text-expense"
              aria-label={`删除 ${tx.note || tx.category}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
});
