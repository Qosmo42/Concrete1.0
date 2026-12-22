import { useMemo } from 'react';
import type { ECOption } from '@/lib/echarts';
import { useECharts } from '@/hooks/useECharts';
import { formatCNY, formatCompact } from '@/utils/money';
import type { Period } from '@/types';

/** 周期收支对比柱状图（周 / 月 / 年） */
export function ReportBarChart({
  series,
  period,
}: {
  series: { key: string; income: number; expense: number }[];
  period: Period;
}) {
  const option = useMemo<ECOption>(
    () => ({
      grid: { top: 34, right: 14, bottom: 26, left: 48 },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter(params: unknown) {
          const list = Array.isArray(params) ? params : [];
          if (!list.length) return '';
          const idx = list[0].dataIndex as number;
          const row = series[idx];
          return `<div style="font-weight:600;margin-bottom:4px">${row.key}</div>
            <div>收入：<strong style="color:#10B981">${formatCNY(row.income)}</strong></div>
            <div>支出：<strong style="color:#F43F5E">${formatCNY(row.expense)}</strong></div>`;
        },
      },
      legend: { top: 0, right: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 6, textStyle: { fontSize: 12 } },
      xAxis: {
        type: 'category',
        data: series.map((s) => (period === 'year' ? `${Number(s.key.slice(5))}月` : s.key.slice(5))),
      },
      yAxis: {
        type: 'value',
        splitNumber: 4,
        axisLabel: { formatter: (v: number) => `¥${formatCompact(v * 100)}` },
      },
      series: [
        {
          name: '收入',
          type: 'bar',
          barMaxWidth: 18,
          itemStyle: { color: '#10B981', borderRadius: [5, 5, 0, 0] },
          data: series.map((s) => s.income / 100),
        },
        {
          name: '支出',
          type: 'bar',
          barMaxWidth: 18,
          itemStyle: { color: '#F43F5E', borderRadius: [5, 5, 0, 0] },
          data: series.map((s) => s.expense / 100),
        },
      ],
    }),
    [series, period],
  );

  const { containerRef } = useECharts(option);
  return <div ref={containerRef} className="h-[250px] w-full" aria-label="周期收支柱状图" role="img" />;
}

const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const SQLITE_DOW_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** 星期消费习惯柱状图 */
export function WeekdayChart({ data }: { data: { weekday: number; amount_cents: number }[] }) {
  const option = useMemo<ECOption>(() => {
    const map = new Map(data.map((d) => [d.weekday, d.amount_cents]));
    const values = SQLITE_DOW_ORDER.map((dow) => (map.get(dow) ?? 0) / 100);
    const max = Math.max(...values, 0);

    return {
      grid: { top: 16, right: 12, bottom: 26, left: 46 },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter(p: unknown) {
          const item = (Array.isArray(p) ? p[0] : p) as { name: string; value: number };
          return `${item.name}累计支出：<strong>${formatCNY(Math.round(item.value * 100))}</strong>`;
        },
      },
      xAxis: { type: 'category', data: WEEKDAYS },
      yAxis: {
        type: 'value',
        splitNumber: 3,
        axisLabel: { formatter: (v: number) => `¥${formatCompact(v * 100)}` },
      },
      series: [
        {
          type: 'bar',
          barWidth: '46%',
          data: values.map((v) => ({
            value: v,
            itemStyle: {
              borderRadius: [6, 6, 0, 0],
              color: v === max && max > 0 ? '#4F46E5' : 'rgba(79,70,229,0.28)',
            },
          })),
        },
      ],
    };
  }, [data]);

  const { containerRef } = useECharts(option);
  return <div ref={containerRef} className="h-[210px] w-full" aria-label="星期消费习惯柱状图" role="img" />;
}
