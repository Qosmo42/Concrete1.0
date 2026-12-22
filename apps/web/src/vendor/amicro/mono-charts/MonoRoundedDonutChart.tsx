// @ts-nocheck — código de terceros (MIT), sin modificar su estilo.
import { motion } from 'motion/react';
import React, { useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useIsMobile } from '../../hooks/useIsMobile';
import { DitherChartTooltipContent } from '../dither-charts/lib/recharts-tooltip';

interface DonutSegment {
  name: string;
  value: number;
  amount: string;
}

const MONO_DONUT_DATA: DonutSegment[] = [
  { name: 'Core Stake', value: 45, amount: '$64.2M' },
  { name: 'Liquidity Pool', value: 30, amount: '$42.8M' },
  { name: 'Insurance Fund', value: 15, amount: '$21.4M' },
  { name: 'Ecosystem', value: 10, amount: '$14.4M' },
];

interface MonoRoundedDonutChartProps {
  theme?: 'dark' | 'light';
  compact?: boolean;
  datos?: DonutSegment[];
  unidad?: string;
  total?: string;
  rellena?: boolean;
  etiqueta?: string;
}

export function MonoRoundedDonutChart({
  theme = 'dark',
  compact = false,
  datos,
  unidad,
  total,
  rellena,
  etiqueta,
}: MonoRoundedDonutChartProps) {
  const isDark = theme === 'dark';
  const isMobile = useIsMobile();
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const filas = datos ?? MONO_DONUT_DATA;
  const activeItem = hoverIndex !== null ? filas[hoverIndex] : null;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98, y: 6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      whileHover={{ y: -3 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className={`relative w-full rounded-3xl transition-all duration-250 group flex flex-col justify-between overflow-hidden p-3.5 sm:p-4 ${
        compact ? 'aspect-[16/10] min-h-[220px] w-full' : 'min-h-[290px]'
      } ${
        isDark
          ? 'bg-[#141414] border border-white/[0.08] shadow-[0_4px_20px_rgba(0,0,0,0.3)] hover:border-white/20'
          : 'bg-white shadow-[0_4px_20px_rgba(0,0,0,0.04)] border border-neutral-200 text-black hover:border-neutral-300'
      }`}
    >
      {/* Header: Clean stat and allocation pill */}
      <div className="flex items-center justify-between mb-1.5 px-0.5">
        <div className="flex items-baseline gap-2">
          <span className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums font-sans">
            {activeItem ? `${activeItem.name} (${activeItem.value}${datos ? '' : '%'})` : (total ?? '$142.8M')}
          </span>
          <span className="text-xs font-mono opacity-70">{unidad ?? 'TVL'}</span>
        </div>

        <div
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-mono ${
            isDark
              ? 'bg-white/5 text-neutral-300 border border-white/10'
              : 'bg-neutral-100 text-neutral-700 border border-neutral-200'
          }`}
        >
          <span>{datos ? `${filas.length}` : '4 Pools'}</span>
        </div>
      </div>

      {/* Main Recharts Stage */}
      <div
        className={`relative w-full flex-1 rounded-[14px] overflow-hidden p-2 transition-colors min-h-0 duration-250 flex items-center justify-center touch-pan-y ${
          isDark ? 'bg-[#131313]' : 'bg-[#f4f4f6]'
        }`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip content={<DitherChartTooltipContent theme={theme} indicator="dot" />} />
            <Pie
              data={filas}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={rellena ? 0 : compact ? 44 : 54}
              outerRadius={compact ? 66 : 78}
              paddingAngle={5}
              cornerRadius={7}
              strokeLinecap="round"
              onMouseEnter={(_, idx) => setHoverIndex(idx)}
              onMouseLeave={() => setHoverIndex(null)}
              isAnimationActive={!isMobile}
              animationDuration={isMobile ? 0 : 280}
            >
              {filas.map((entry, index) => {
                const isHovered = hoverIndex === index;
                const fillColor = [
                  'var(--color-principal)',
                  'color-mix(in srgb, var(--color-principal) 70%, transparent)',
                  'color-mix(in srgb, var(--color-principal) 45%, transparent)',
                  'color-mix(in srgb, var(--color-principal) 25%, transparent)',
                ][Math.min(index, 3)] as string;

                return (
                  <Cell
                    key={`cell-${index}`}
                    fill={fillColor}
                    stroke={isHovered ? (isDark ? '#FFFFFF' : '#000000') : 'transparent'}
                    strokeWidth={isHovered ? 2 : 0}
                    className="transition-all duration-200"
                  />
                );
              })}
            </Pie>
          </PieChart>
        </ResponsiveContainer>

        {/* Center Readout */}
        <div className={`absolute inset-0 flex-col items-center justify-center pointer-events-none ${rellena ? "hidden" : "flex"}`}>
          <span className="text-base sm:text-lg font-bold font-mono tracking-tight tabular-nums">
            {activeItem ? (activeItem.amount ?? activeItem.value) : (total ?? '100%')}
          </span>
          <span
            className={`text-[9px] font-mono tracking-wider uppercase ${isDark ? 'text-neutral-400' : 'text-neutral-500'}`}
          >
            {activeItem ? activeItem.name.split(' ')[0] : (etiqueta ?? 'ALLOCATED')}
          </span>
        </div>
      </div>
    </motion.div>
  );
}
