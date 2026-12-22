import { useMemo } from 'react';
import type { ECOption } from '@/lib/echarts';
import { useECharts } from '@/hooks/useECharts';
import { formatCNY, formatCompact } from '@/utils/money';
import { monthLabel } from '@/utils/date';

interface Props {
  data: { month: string; income: number; expense: number }[];
  height?: number;
}

/** 近 6 月收支趋势折线面积图：随深浅主题自动切换配色 */
export function TrendChart({ data, height = 270 }: Props) {
  const option = useMemo<ECOption>(() => {
    const labels = data.map((d) => monthLabel(d.month, false));
    const income = data.map((d) => d.income / 100);
    const expense = data.map((d) => d.expense / 100);

    return {
      grid: { top: 36, right: 16, bottom: 26, left: 48, containLabel: false },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { type: 'dashed', width: 1 } },
        formatter(params: unknown) {
          const list = Array.isArray(params) ? params : [];
          if (!list.length) return '';
          const idx = list[0].dataIndex as number;
          const row = data[idx];
          const net = row.income - row.expense;
          return [
            `<div style="font-weight:600;margin-bottom:6px">${monthLabel(row.month)}</div>`,
            `<div style="display:flex;justify-content:space-between;gap:16px"><span><i style="display:inline-block;width:8px;height:8px;border-radius:99px;background:#10B981;margin-right:6px"></i>收入</span><strong style="font-variant-numeric:tabular-nums">${formatCNY(row.income)}</strong></div>`,
            `<div style="display:flex;justify-content:space-between;gap:16px;margin-top:2px"><span><i style="display:inline-block;width:8px;height:8px;border-radius:99px;background:#F43F5E;margin-right:6px"></i>支出</span><strong style="font-variant-numeric:tabular-nums">${formatCNY(row.expense)}</strong></div>`,
            `<div style="display:flex;justify-content:space-between;gap:16px;margin-top:6px;padding-top:6px;border-top:1px solid rgba(148,163,184,0.2)"><span>月度结余</span><strong style="font-variant-numeric:tabular-nums;color:${net >= 0 ? '#10B981' : '#F43F5E'}">${formatCNY(net, { sign: true })}</strong></div>`,
          ].join('');
        },
      },
      legend: {
        top: 0,
        right: 0,
        icon: 'circle',
        itemWidth: 8,
        itemHeight: 8,
        itemGap: 16,
        textStyle: { fontSize: 12 },
      },
      xAxis: { type: 'category', boundaryGap: false, data: labels },
      yAxis: {
        type: 'value',
        splitNumber: 4,
        axisLabel: { formatter: (v: number) => `¥${formatCompact(v * 100)}` },
      },
      series: [
        {
          name: '收入',
          type: 'line',
          smooth: 0.35,
          symbol: 'circle',
          symbolSize: 6,
          showSymbol: false,
          itemStyle: { color: '#10B981' },
          lineStyle: { width: 2.5, color: '#10B981' },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(16,185,129,0.22)' },
                { offset: 1, color: 'rgba(16,185,129,0.0)' },
              ],
            },
          },
          data: income,
        },
        {
          name: '支出',
          type: 'line',
          smooth: 0.35,
          symbol: 'circle',
          symbolSize: 6,
          showSymbol: false,
          itemStyle: { color: '#F43F5E' },
          lineStyle: { width: 2.5, color: '#F43F5E' },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(244,63,94,0.18)' },
                { offset: 1, color: 'rgba(244,63,94,0.0)' },
              ],
            },
          },
          data: expense,
        },
      ],
    };
  }, [data]);

  const { containerRef } = useECharts(option);
  return <div ref={containerRef} style={{ height }} className="w-full" aria-label="近六个月收支趋势折线图" role="img" />;
}
