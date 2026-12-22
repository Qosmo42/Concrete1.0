import { useMemo } from 'react';
import type { ECOption } from '@/lib/echarts';
import { useECharts } from '@/hooks/useECharts';
import { useResolvedTheme } from '@/hooks/useTheme';
import { formatCNY } from '@/utils/money';

interface Props {
  year: number;
  data: { date: string; amount_cents: number }[];
  onSelectDate?: (date: string) => void;
}

/** 年度消费热力图（GitHub 贡献图风格） */
export function HeatmapChart({ year, data, onSelectDate }: Props) {
  const theme = useResolvedTheme();

  const option = useMemo<ECOption>(() => {
    const maxYuan = Math.max(200, ...data.map((d) => d.amount_cents / 100));
    const dark = theme === 'dark';
    const pieces = dark
      ? ['#1c212d', '#2e2b6b', '#4742a8', '#6b63e6', '#9a94ff']
      : ['#eef0f5', '#c7d2fe', '#818cf8', '#4f46e5', '#312e81'];

    return {
      tooltip: {
        formatter(p: unknown) {
          const item = p as { value: [string, number] };
          const [date, yuan] = item.value;
          return `<div style="font-weight:600">${date}</div><div style="font-variant-numeric:tabular-nums">当日支出：${formatCNY(Math.round(yuan * 100))}</div>`;
        },
      },
      visualMap: {
        min: 0,
        max: Math.ceil(maxYuan),
        type: 'piecewise',
        orient: 'horizontal',
        right: 8,
        bottom: 0,
        itemWidth: 11,
        itemHeight: 11,
        textStyle: { fontSize: 11 },
        pieces: [
          { min: 0, max: 0.001, label: '¥0', color: pieces[0] },
          { gt: 0.001, lte: 50, label: '≤50', color: pieces[1] },
          { gt: 50, lte: 150, label: '≤150', color: pieces[2] },
          { gt: 150, lte: 500, label: '≤500', color: pieces[3] },
          { gt: 500, label: '>500', color: pieces[4] },
        ],
      },
      calendar: {
        top: 26,
        left: 34,
        right: 14,
        bottom: 34,
        range: String(year),
        cellSize: ['auto', 14],
        splitLine: { show: false },
        itemStyle: {
          borderWidth: 3,
          borderColor: dark ? '#141821' : '#ffffff',
          color: pieces[0],
        },
        yearLabel: { show: false },
        monthLabel: { nameMap: 'ZH', fontSize: 11, color: dark ? '#8B95A8' : '#64748B' },
        dayLabel: { firstDay: 1, nameMap: 'ZH', fontSize: 10, color: dark ? '#6B7489' : '#94A3B8' },
      },
      series: [
        {
          type: 'heatmap',
          coordinateSystem: 'calendar',
          data: data.map((d) => [d.date, d.amount_cents / 100]),
        },
      ],
    };
  }, [year, data, theme]);

  const { containerRef } = useECharts(option, {
    onClick: (p) => {
      const val = p.value as [string, number] | undefined;
      if (val?.[0] && onSelectDate) onSelectDate(val[0]);
    },
  });

  return <div ref={containerRef} className="h-[190px] w-full min-w-[640px]" aria-label={`${year}年度每日消费热力图`} role="img" />;
}
