import { useMemo } from 'react';
import type { ECOption } from '@/lib/echarts';
import { useECharts } from '@/hooks/useECharts';
import { formatCNY } from '@/utils/money';

interface Props {
  data: { category: string; amount_cents: number; count: number }[];
  colors: Map<string, string>;
  onSelectCategory?: (category: string) => void;
  height?: number;
}

const FALLBACK = ['#4F46E5', '#F97316', '#0EA5E9', '#EC4899', '#8B5CF6', '#14B8A6', '#F43F5E', '#64748B'];

/** 支出分类环形图：点击扇区跳转到带筛选条件的流水页 */
export function CategoryDonut({ data, colors, onSelectCategory, height = 220 }: Props) {
  const total = useMemo(() => data.reduce((a, b) => a + b.amount_cents, 0), [data]);

  const option = useMemo<ECOption>(
    () => ({
      tooltip: {
        trigger: 'item',
        formatter(p: unknown) {
          const item = p as { name: string; value: number; percent: number; data: { count: number } };
          return `<div style="font-weight:600;margin-bottom:4px">${item.name}</div>
            <div style="font-variant-numeric:tabular-nums">${formatCNY(Math.round(item.value * 100))}（${item.percent}%）</div>
            <div style="font-size:11px;opacity:.7;margin-top:2px">共 ${item.data.count} 笔 · 点击查看明细</div>`;
        },
      },
      series: [
        {
          name: '支出分类',
          type: 'pie',
          radius: ['58%', '84%'],
          center: ['50%', '50%'],
          padAngle: 2,
          itemStyle: { borderRadius: 6 },
          label: { show: false },
          emphasis: { scale: true, scaleSize: 6 },
          data: data.map((d, i) => ({
            name: d.category,
            value: d.amount_cents / 100,
            count: d.count,
            itemStyle: { color: colors.get(d.category) ?? FALLBACK[i % FALLBACK.length] },
          })),
        },
      ],
    }),
    [data, colors],
  );

  const { containerRef } = useECharts(option, {
    onClick: (p) => {
      if (p.name && onSelectCategory) onSelectCategory(String(p.name));
    },
  });

  return (
    <div className="relative" style={{ height }}>
      <div
        ref={containerRef}
        className="h-full w-full cursor-pointer"
        aria-label="本月支出分类环形图，点击扇区可筛选对应分类流水"
        role="img"
      />
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[11px] text-muted">本月总支出</span>
        <span className="num mt-0.5 text-base font-bold text-fg">{formatCNY(total)}</span>
      </div>
    </div>
  );
}
