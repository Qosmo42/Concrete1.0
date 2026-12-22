import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Award, BarChart3, Calendar, Flame, Receipt, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { useCategoryColors, useReport } from '@/hooks/queries';
import { Card, CardHeader } from '@/components/ui/Card';
import { EmptyState, Segmented, Skeleton } from '@/components/ui/Primitives';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AnimatedNumber } from '@/components/business/AnimatedNumber';
import { HeatmapChart } from '@/components/business/HeatmapChart';
import { ReportBarChart, WeekdayChart } from '@/components/business/ReportCharts';
import { formatCNY } from '@/utils/money';
import { friendlyDate, today } from '@/utils/date';
import type { Period } from '@/types';

export default function AnalyticsPage() {
  const [period, setPeriod] = useState<Period>('month');
  const [anchor, setAnchor] = useState(today());
  const { data: report, isLoading } = useReport(period, anchor);
  const colors = useCategoryColors();
  const navigate = useNavigate();

  const handleSelectDate = (date: string) => {
    navigate(`/transactions?from=${date}&to=${date}&type=expense`);
  };

  if (isLoading || !report) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 rounded-card" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-card" />
          ))}
        </div>
        <Skeleton className="h-72 rounded-card" />
        <Skeleton className="h-56 rounded-card" />
      </div>
    );
  }

  const net = report.totals.income - report.totals.expense;
  const maxTop = report.top5[0]?.amount_cents || 1;

  return (
    <div className="space-y-4 animate-fade-up">
      {/* 维度切换栏 */}
      <Card className="flex flex-wrap items-center justify-between gap-3 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented<Period>
            ariaLabel="统计周期"
            value={period}
            onChange={setPeriod}
            options={[
              { value: 'week', label: '按周' },
              { value: 'month', label: '按月' },
              { value: 'year', label: '按年' },
            ]}
          />
          <span className="num text-xs text-muted">
            区间：{report.range.from} 至 {report.range.to}（有效 {report.days} 天）
          </span>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="report-anchor" className="text-xs text-muted">
            基准日期
          </label>
          <input
            id="report-anchor"
            type="date"
            value={anchor}
            max={today()}
            onChange={(e) => e.target.value && setAnchor(e.target.value)}
            className="field h-8 w-auto px-2.5 text-xs"
          />
        </div>
      </Card>

      {/* 4 个核心指标 Bento 卡 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 xl:gap-4">
        <Card hover>
          <div className="flex items-center justify-between text-xs text-muted">
            <span>周期总收入</span>
            <TrendingUp className="h-4 w-4 text-income" />
          </div>
          <p className="mt-2 text-2xl font-bold text-income">
            <AnimatedNumber cents={report.totals.income} />
          </p>
        </Card>
        <Card hover>
          <div className="flex items-center justify-between text-xs text-muted">
            <span>周期总支出</span>
            <TrendingDown className="h-4 w-4 text-expense" />
          </div>
          <p className="mt-2 text-2xl font-bold text-expense">
            <AnimatedNumber cents={report.totals.expense} />
          </p>
        </Card>
        <Card hover>
          <div className="flex items-center justify-between text-xs text-muted">
            <span>周期净结余</span>
            <Wallet className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-2 text-2xl font-bold text-fg">
            <AnimatedNumber cents={net} format={(v) => formatCNY(v, { sign: true })} />
          </p>
        </Card>
        <Card hover>
          <div className="flex items-center justify-between text-xs text-muted">
            <span>日均支出</span>
            <Flame className="h-4 w-4 text-warn" />
          </div>
          <p className="mt-2 text-2xl font-bold text-fg">
            <AnimatedNumber cents={report.dailyAvgExpense} />
          </p>
        </Card>
      </div>

      {/* 图表双列：周期柱状对比 + 星期消费习惯 */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <CardHeader icon={<BarChart3 className="h-4 w-4" />} title="收支对比趋势" subtitle="按选定周期统计" />
          <ErrorBoundary compact fallbackTitle="柱状图渲染失败">
            {report.series.length ? (
              <ReportBarChart series={report.series} period={period} />
            ) : (
              <EmptyState title="该周期暂无收支记录" />
            )}
          </ErrorBoundary>
        </Card>

        <Card className="xl:col-span-4">
          <CardHeader icon={<Calendar className="h-4 w-4" />} title="星期消费分布" subtitle="高亮柱为支出峰值日" />
          <ErrorBoundary compact fallbackTitle="星期分布图渲染失败">
            <WeekdayChart data={report.weekday} />
          </ErrorBoundary>
        </Card>
      </div>

      {/* Top 5 排行双列：分类排行 + 单笔大额排行 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader icon={<Award className="h-4 w-4" />} title="消费分类 Top 5" subtitle="点击可查看该分类对应流水" />
          {report.top5.length ? (
            <div className="space-y-3.5">
              {report.top5.map((c, idx) => {
                const pct = Math.round((c.amount_cents / maxTop) * 100);
                const share = report.totals.expense > 0 ? ((c.amount_cents / report.totals.expense) * 100).toFixed(1) : '0';
                const color = colors.get(c.category) ?? '#4F46E5';
                return (
                  <button
                    key={c.category}
                    onClick={() =>
                      navigate(
                        `/transactions?type=expense&category=${encodeURIComponent(c.category)}&from=${report.range.from}&to=${report.range.to}`,
                      )
                    }
                    className="block w-full space-y-1.5 text-left transition hover:opacity-85"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2">
                        <span className="num inline-grid h-5 w-5 place-items-center rounded-md bg-subtle text-[11px] font-bold text-muted">
                          {idx + 1}
                        </span>
                        <span className="font-medium text-fg">{c.category}</span>
                        <span className="text-muted">{c.count} 笔</span>
                      </span>
                      <span className="num font-semibold text-fg">
                        {formatCNY(c.amount_cents)} <span className="font-normal text-muted">({share}%)</span>
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-subtle">
                      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, backgroundColor: color }} />
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <EmptyState title="暂无支出分类排行" />
          )}
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader icon={<Receipt className="h-4 w-4" />} title="单笔支出 Top 5" subtitle="本周期金额最高的 5 笔消费" />
          {report.topTransactions.length ? (
            <div className="divide-y hairline">
              {report.topTransactions.map((tx, idx) => (
                <div key={tx.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="num inline-grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-subtle text-xs font-bold text-muted">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-fg">{tx.note || tx.category}</p>
                      <p className="text-xs text-muted">
                        {tx.category} · {friendlyDate(tx.occurred_at)}
                      </p>
                    </div>
                  </div>
                  <span className="num shrink-0 font-semibold text-expense">-{formatCNY(tx.amount_cents)}</span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="本周期暂无消费记录" />
          )}
        </Card>
      </div>

      {/* 年度消费热力图 */}
      <Card>
        <CardHeader
          icon={<Flame className="h-4 w-4" />}
          title={`${report.heatmap.year} 年度消费热力图`}
          subtitle="颜色越深表示当日支出越高，点击任意日期可查看当日账单"
        />
        <div className="scrollbar-thin overflow-x-auto pb-1">
          <ErrorBoundary compact fallbackTitle="热力图渲染失败">
            <HeatmapChart year={report.heatmap.year} data={report.heatmap.data} onSelectDate={handleSelectDate} />
          </ErrorBoundary>
        </div>
      </Card>
    </div>
  );
}
