import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Flame,
  PieChart as PieIcon,
  PiggyBank,
  Plus,
  Receipt,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useBudgets, useCategoryColors, useSummary } from '@/hooks/queries';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore } from '@/stores/authStore';
import { Card, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AnimatedNumber } from '@/components/business/AnimatedNumber';
import { TrendChart } from '@/components/business/TrendChart';
import { CategoryDonut } from '@/components/business/CategoryDonut';
import { TransactionRow } from '@/components/business/TransactionRow';
import { formatCNY, percentChange } from '@/utils/money';
import { budgetHealthScore, budgetLevel, budgetRatio, LEVEL_META } from '@/utils/budget';
import { greeting, monthLabel, monthRange } from '@/utils/date';
import { cn } from '@/utils/cn';

function DeltaBadge({ pct, invert = false }: { pct: number | null; invert?: boolean }) {
  if (pct == null) return <span className="text-[11px] text-muted">较上月暂无对比</span>;
  const good = invert ? pct <= 0 : pct >= 0;
  return (
    <span className={cn('num inline-flex items-center text-[11px] font-medium', good ? 'text-income' : 'text-expense')}>
      {pct >= 0 ? '↑' : '↓'} {Math.abs(pct).toFixed(1)}% 较上月
    </span>
  );
}

/**
 * Bento Grid 12 列响应式财务总览页：
 * 桌面端 ≥1280px：12列；平板 768~1279px：6列；移动端 <768px：1列。
 */
export default function DashboardPage() {
  const month = useUIStore((s) => s.month);
  const setQuickAddOpen = useUIStore((s) => s.setQuickAddOpen);
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();

  const { data: summary, isLoading: loadingSummary } = useSummary(month);
  const { data: budgets = [], isLoading: loadingBudgets } = useBudgets(month);
  const colors = useCategoryColors();

  const health = useMemo(() => budgetHealthScore(budgets), [budgets]);
  const warnCount = useMemo(
    () => budgets.filter((b) => budgetLevel(b.spent_cents, b.limit_cents) !== 'safe').length,
    [budgets],
  );

  // 点击环形图扇区 -> 跳转到带日期区间与分类筛选条件的流水页
  const handleSelectCategory = (category: string) => {
    const { from, to } = monthRange(month);
    const params = new URLSearchParams({ type: 'expense', category, from, to });
    navigate(`/transactions?${params.toString()}`);
  };

  if (loadingSummary || !summary) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-6 xl:grid-cols-12">
        <Skeleton className="h-[156px] rounded-card md:col-span-6 xl:col-span-4" />
        <Skeleton className="h-[156px] rounded-card md:col-span-2 xl:col-span-3" />
        <Skeleton className="h-[156px] rounded-card md:col-span-2 xl:col-span-3" />
        <Skeleton className="h-[156px] rounded-card md:col-span-2 xl:col-span-2" />
        <Skeleton className="h-[340px] rounded-card md:col-span-6 xl:col-span-8" />
        <Skeleton className="h-[340px] rounded-card md:col-span-6 xl:col-span-4" />
        <Skeleton className="h-[260px] rounded-card md:col-span-3 xl:col-span-5" />
        <Skeleton className="h-[260px] rounded-card md:col-span-3 xl:col-span-7" />
      </div>
    );
  }

  const net = summary.current.income - summary.current.expense;
  const prevNet = summary.previous.income - summary.previous.expense;
  const saveRate = summary.current.income > 0 ? Math.round((net / summary.current.income) * 100) : 0;

  return (
    <div className="space-y-4 animate-fade-up">
      {/* 欢迎语 */}
      <div className="flex flex-wrap items-end justify-between gap-2 px-0.5">
        <div>
          <p className="text-xs text-muted">
            {greeting()}，{user?.nickname || user?.username} · {monthLabel(month)}财务概览
          </p>
        </div>
        <span className="text-xs text-muted">本月共记账 {summary.current.count} 笔</span>
      </div>

      {/* 12 列 Bento Grid 主体 */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-6 md:gap-4 xl:grid-cols-12">
        {/* 1. 本月结余撞色主卡片（4列） */}
        <section className="bento bento-hover relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 text-white md:col-span-6 xl:col-span-4">
          <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10 blur-2xl" aria-hidden />
          <div className="relative flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-indigo-100">本月净结余</p>
              <p className="mt-2 text-3xl font-bold tracking-tight">
                <AnimatedNumber cents={net} format={(v) => formatCNY(v, { sign: true })} />
              </p>
            </div>
            <button
              onClick={() => setQuickAddOpen(true)}
              className="inline-flex items-center gap-1 rounded-ctl bg-white/15 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm transition hover:bg-white/25"
            >
              <Plus className="h-3.5 w-3.5" /> 快捷记账
            </button>
          </div>
          <div className="relative mt-5 flex items-center justify-between text-xs text-indigo-100/90">
            <span>储蓄率 {saveRate}%</span>
            <span className="num">上月结余 {formatCNY(prevNet, { sign: true })}</span>
          </div>
        </section>

        {/* 2. 本月收入卡片（3列） */}
        <Card hover className="flex flex-col justify-between md:col-span-2 xl:col-span-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted">本月收入</span>
            <span className="grid h-8 w-8 place-items-center rounded-ctl bg-income/10 text-income">
              <ArrowDownLeft className="h-4 w-4" aria-hidden />
            </span>
          </div>
          <div className="my-2 text-2xl font-bold text-fg">
            <AnimatedNumber cents={summary.current.income} />
          </div>
          <DeltaBadge pct={percentChange(summary.current.income, summary.previous.income)} />
        </Card>

        {/* 3. 本月支出卡片（3列） */}
        <Card hover className="flex flex-col justify-between md:col-span-2 xl:col-span-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted">本月支出</span>
            <span className="grid h-8 w-8 place-items-center rounded-ctl bg-expense/10 text-expense">
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </span>
          </div>
          <div className="my-2 text-2xl font-bold text-fg">
            <AnimatedNumber cents={summary.current.expense} />
          </div>
          <DeltaBadge pct={percentChange(summary.current.expense, summary.previous.expense)} invert />
        </Card>

        {/* 4. 预算健康度卡片（2列） */}
        <Card hover className="flex flex-col justify-between md:col-span-2 xl:col-span-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted">预算健康度</span>
            <span
              className={cn(
                'grid h-8 w-8 place-items-center rounded-ctl',
                health >= 80 ? 'bg-income/10 text-income' : health >= 60 ? 'bg-warn/15 text-warn' : 'bg-expense/10 text-expense',
              )}
            >
              {health >= 80 ? <ShieldCheck className="h-4 w-4" /> : <Flame className="h-4 w-4" />}
            </span>
          </div>
          <div className="my-2 flex items-baseline gap-1">
            <span className="num text-2xl font-bold text-fg">{health}</span>
            <span className="text-xs text-muted">/ 100</span>
          </div>
          <span className="text-[11px] text-muted">
            {warnCount > 0 ? `${warnCount} 项预算预警/超支` : '各项预算控制良好'}
          </span>
        </Card>

        {/* 5. 近 6 月收支趋势折线图（8列 × 2行） */}
        <Card className="md:col-span-6 xl:col-span-8">
          <CardHeader
            icon={<TrendingUp className="h-4 w-4" />}
            title="近 6 个月收支趋势"
            subtitle="悬停查看当月收入、支出与净结余"
            action={
              <Link to="/analytics" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                深度报表 <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <ErrorBoundary compact fallbackTitle="趋势图渲染失败">
            <TrendChart data={summary.trend} height={272} />
          </ErrorBoundary>
        </Card>

        {/* 6. 支出分类环形图（4列 × 2行，点击联动） */}
        <Card className="flex flex-col justify-between md:col-span-6 xl:col-span-4">
          <CardHeader
            icon={<PieIcon className="h-4 w-4" />}
            title="支出分类占比"
            subtitle="点击扇区直达该分类明细"
          />
          {summary.byCategory.length ? (
            <>
              <ErrorBoundary compact fallbackTitle="分类图渲染失败">
                <CategoryDonut
                  data={summary.byCategory}
                  colors={colors}
                  onSelectCategory={handleSelectCategory}
                  height={196}
                />
              </ErrorBoundary>
              <div className="mt-3 grid grid-cols-2 gap-1.5">
                {summary.byCategory.slice(0, 4).map((c) => (
                  <button
                    key={c.category}
                    onClick={() => handleSelectCategory(c.category)}
                    className="inner flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs transition hover:bg-line/5"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: colors.get(c.category) ?? '#4F46E5' }}
                      />
                      <span className="truncate text-fg">{c.category}</span>
                    </span>
                    <span className="num shrink-0 font-medium text-muted">{formatCNY(c.amount_cents)}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <EmptyState title="本月暂无支出" desc="点击右上角「记一笔」记录首笔支出" />
          )}
        </Card>

        {/* 7. 月度预算进度胶囊组（5列） */}
        <Card className="md:col-span-3 xl:col-span-5">
          <CardHeader
            icon={<PiggyBank className="h-4 w-4" />}
            title="月度预算进度"
            subtitle="超 80% 琥珀预警 · 超 100% 珊瑚警示"
            action={
              <Link to="/budgets" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                管理 <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          {loadingBudgets ? (
            <div className="space-y-3">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : budgets.length ? (
            <div className="space-y-3.5">
              {budgets.slice(0, 5).map((b) => {
                const ratio = budgetRatio(b.spent_cents, b.limit_cents);
                const level = budgetLevel(b.spent_cents, b.limit_cents);
                const meta = LEVEL_META[level];
                const pct = Math.min(100, Math.round(ratio * 100));
                return (
                  <div key={b.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-fg">{b.category}</span>
                        {level !== 'safe' && <Badge tone={level === 'over' ? 'expense' : 'warn'}>{meta.label}</Badge>}
                      </div>
                      <span className="num text-muted">
                        <strong className="font-semibold text-fg">{formatCNY(b.spent_cents)}</strong> / {formatCNY(b.limit_cents)}
                      </span>
                    </div>
                    <div
                      className="h-2 overflow-hidden rounded-full bg-subtle"
                      role="progressbar"
                      aria-label={`${b.category}预算使用进度`}
                      aria-valuenow={Math.round(ratio * 100)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className={cn('h-full rounded-full transition-all duration-500', meta.bar)}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title="本月尚未设置预算"
              action={
                <Link to="/budgets">
                  <Button size="sm" variant="secondary">
                    前往设置
                  </Button>
                </Link>
              }
            />
          )}
        </Card>

        {/* 8. 最近 5 笔流水动态列表（7列） */}
        <Card className="md:col-span-3 xl:col-span-7">
          <CardHeader
            icon={<Receipt className="h-4 w-4" />}
            title="最近流水动态"
            subtitle="最新 5 笔收支记录"
            action={
              <Link to="/transactions" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                全部流水 <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          {summary.recent.length ? (
            <div className="divide-y hairline">
              {summary.recent.map((tx) => (
                <TransactionRow key={tx.id} tx={tx} color={colors.get(tx.category)} compact />
              ))}
            </div>
          ) : (
            <EmptyState
              title="暂无流水记录"
              action={
                <Button size="sm" onClick={() => setQuickAddOpen(true)}>
                  记下第一笔
                </Button>
              }
            />
          )}
        </Card>
      </div>
    </div>
  );
}
