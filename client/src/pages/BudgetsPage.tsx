import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Pencil, PiggyBank, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  useBudgets,
  useCategories,
  useCategoryColors,
  useDeleteBudget,
  useUpsertBudget,
} from '@/hooks/queries';
import { useUIStore } from '@/stores/uiStore';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { Badge, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { AnimatedNumber } from '@/components/business/AnimatedNumber';
import { centsToYuan, formatCNY, yuanToCents } from '@/utils/money';
import { budgetHealthScore, budgetLevel, budgetRatio, LEVEL_META } from '@/utils/budget';
import { monthLabel } from '@/utils/date';
import { cn } from '@/utils/cn';
import type { Budget } from '@/types';

/** 单个分类预算 Bento 卡片，支持内联编辑限额 */
function BudgetCard({
  budget,
  color,
  onSave,
  onDelete,
}: {
  budget: Budget;
  color: string;
  onSave: (limitCents: number) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(centsToYuan(budget.limit_cents));

  const ratio = budgetRatio(budget.spent_cents, budget.limit_cents);
  const level = budgetLevel(budget.spent_cents, budget.limit_cents);
  const meta = LEVEL_META[level];
  const pct = Math.min(100, Math.round(ratio * 100));
  const remain = budget.limit_cents - budget.spent_cents;

  const commit = () => {
    const cents = yuanToCents(val);
    if (!Number.isFinite(cents) || cents < 0) return toast.error('请输入有效的非负金额');
    if (cents !== budget.limit_cents) onSave(cents);
    setEditing(false);
  };

  return (
    <Card hover className="flex flex-col justify-between">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            className="grid h-9 w-9 place-items-center rounded-inner text-xs font-bold"
            style={{ backgroundColor: `${color}1f`, color }}
            aria-hidden
          >
            {budget.category.slice(0, 1)}
          </span>
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold text-fg">{budget.category}</h3>
              <Badge tone={level === 'over' ? 'expense' : level === 'warning' ? 'warn' : 'income'}>{meta.label}</Badge>
            </div>
            <p className="num mt-0.5 text-xs text-muted">
              {remain >= 0 ? `剩余 ${formatCNY(remain)}` : `已超支 ${formatCNY(-remain)}`}
            </p>
          </div>
        </div>

        <button
          onClick={onDelete}
          aria-label={`删除 ${budget.category} 预算`}
          className="grid h-7 w-7 place-items-center rounded-lg text-muted transition hover:bg-subtle hover:text-expense"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 进度条 */}
      <div className="my-4">
        <div className="mb-1.5 flex items-baseline justify-between">
          <span className="num text-lg font-bold text-fg">{formatCNY(budget.spent_cents)}</span>
          <span className={cn('num text-xs font-semibold', meta.color)}>
            {Number.isFinite(ratio) ? `${Math.round(ratio * 100)}%` : '超额'}
          </span>
        </div>
        <div
          className="h-2.5 overflow-hidden rounded-full bg-subtle"
          role="progressbar"
          aria-label={`${budget.category}预算使用进度`}
          aria-valuenow={Math.round(ratio * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className={cn('h-full rounded-full transition-all duration-500', meta.bar)} style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* 内联编辑限额 */}
      <div className="flex items-center justify-between border-t hairline pt-3 text-xs">
        <span className="text-muted">月度限额</span>
        {editing ? (
          <div className="flex items-center gap-1">
            <Input
              aria-label={`${budget.category}月度限额`}
              value={val}
              onChange={(e) => setVal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commit();
                if (e.key === 'Escape') setEditing(false);
              }}
              className="num h-7 w-24 px-2 text-right text-xs"
              autoFocus
            />
            <button onClick={commit} aria-label="保存限额" className="grid h-7 w-7 place-items-center rounded-lg bg-income/15 text-income">
              <Check className="h-3.5 w-3.5" />
            </button>
            <button onClick={() => setEditing(false)} aria-label="取消编辑" className="grid h-7 w-7 place-items-center rounded-lg bg-subtle text-muted">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => {
              setVal(centsToYuan(budget.limit_cents));
              setEditing(true);
            }}
            className="num inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-fg transition hover:bg-subtle hover:text-primary"
          >
            {formatCNY(budget.limit_cents)}
            <Pencil className="h-3 w-3 text-muted" />
          </button>
        )}
      </div>
    </Card>
  );
}

export default function BudgetsPage() {
  const month = useUIStore((s) => s.month);
  const { data: budgets = [], isLoading } = useBudgets(month);
  const { data: categories = [] } = useCategories();
  const colors = useCategoryColors();
  const upsert = useUpsertBudget();
  const remove = useDeleteBudget();

  const [addOpen, setAddOpen] = useState(false);
  const [newCat, setNewCat] = useState('');
  const [newLimit, setNewLimit] = useState('');

  const availableCats = useMemo(() => {
    const used = new Set(budgets.map((b) => b.category));
    return categories.filter((c) => c.type === 'expense' && !used.has(c.name));
  }, [categories, budgets]);

  const totalLimit = useMemo(() => budgets.reduce((a, b) => a + b.limit_cents, 0), [budgets]);
  const totalSpent = useMemo(() => budgets.reduce((a, b) => a + b.spent_cents, 0), [budgets]);
  const health = useMemo(() => budgetHealthScore(budgets), [budgets]);
  const alertCount = useMemo(
    () => budgets.filter((b) => budgetLevel(b.spent_cents, b.limit_cents) !== 'safe').length,
    [budgets],
  );

  const openAdd = () => {
    setNewCat(availableCats[0]?.name ?? '');
    setNewLimit('500');
    setAddOpen(true);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cents = yuanToCents(newLimit);
    if (!newCat) return toast.error('请选择分类');
    if (!Number.isFinite(cents) || cents <= 0) return toast.error('请输入大于 0 的预算金额');
    upsert.mutate({ month, category: newCat, limit_cents: cents }, { onSuccess: () => setAddOpen(false) });
  };

  return (
    <div className="space-y-4 animate-fade-up">
      {/* 汇总 Bento 顶栏 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 xl:gap-4">
        <Card className="flex flex-col justify-between">
          <span className="text-xs text-muted">{monthLabel(month)}总预算</span>
          <p className="mt-2 text-2xl font-bold text-fg">
            <AnimatedNumber cents={totalLimit} />
          </p>
          <span className="mt-1 text-[11px] text-muted">已覆盖 {budgets.length} 个支出分类</span>
        </Card>

        <Card className="flex flex-col justify-between">
          <span className="text-xs text-muted">预算内已支出</span>
          <p className="mt-2 text-2xl font-bold text-fg">
            <AnimatedNumber cents={totalSpent} />
          </p>
          <span className="num mt-1 text-[11px] text-muted">
            总执行率 {totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0}%
          </span>
        </Card>

        <Card className="flex flex-col justify-between">
          <span className="text-xs text-muted">预算健康评分</span>
          <div className="mt-2 flex items-center gap-2">
            <span className="num text-2xl font-bold text-fg">{health}</span>
            <Badge tone={alertCount === 0 ? 'income' : 'warn'}>
              {alertCount === 0 ? (
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3" /> 全部健康
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" /> {alertCount} 项需关注
                </span>
              )}
            </Badge>
          </div>
          <span className="mt-1 text-[11px] text-muted">超 80% 琥珀预警 · 超 100% 珊瑚红</span>
        </Card>

        <Card className="flex flex-col items-start justify-between bg-primary/5">
          <div>
            <p className="text-sm font-semibold text-fg">新增分类预算</p>
            <p className="mt-1 text-xs text-muted">点击任意卡片下方金额可直接内联修改限额</p>
          </div>
          <Button size="sm" onClick={openAdd} disabled={!availableCats.length} className="mt-3">
            <Plus className="h-4 w-4" /> {availableCats.length ? '添加分类预算' : '全部支出分类已配置'}
          </Button>
        </Card>
      </div>

      {/* 分类预算卡片网格 */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-44 rounded-card" />
          ))}
        </div>
      ) : budgets.length ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
          {budgets.map((b) => (
            <BudgetCard
              key={b.id}
              budget={b}
              color={colors.get(b.category) ?? '#4F46E5'}
              onSave={(limit_cents) => upsert.mutate({ month, category: b.category, limit_cents })}
              onDelete={() => remove.mutate(b.id)}
            />
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<PiggyBank className="h-6 w-6" />}
            title={`${monthLabel(month)}还没有设置预算`}
            desc="为餐饮、购物等常见支出设置月度限额，超出 80% 将自动提醒"
            action={
              <Button size="sm" onClick={openAdd}>
                <Plus className="h-4 w-4" /> 添加第一项预算
              </Button>
            }
          />
        </Card>
      )}

      <Modal open={addOpen} onOpenChange={setAddOpen} title={`添加 ${monthLabel(month)} 分类预算`}>
        <form onSubmit={handleAdd} className="space-y-4">
          <Field label="支出分类" htmlFor="b-cat">
            <Select id="b-cat" value={newCat} onChange={(e) => setNewCat(e.target.value)}>
              {availableCats.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="月度限额（元）" htmlFor="b-limit">
            <Input
              id="b-limit"
              inputMode="decimal"
              value={newLimit}
              onChange={(e) => setNewLimit(e.target.value)}
              placeholder="例如 1000"
              className="num"
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              取消
            </Button>
            <Button type="submit" loading={upsert.isPending}>
              保存预算
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
