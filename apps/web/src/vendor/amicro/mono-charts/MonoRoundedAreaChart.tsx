// @ts-nocheck — código de terceros (MIT), sin modificar su estilo.
import { motion } from 'motion/react';
import React, { useId, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useIsMobile } from '../../hooks/useIsMobile';
import { DitherChartTooltipContent } from '../dither-charts/lib/recharts-tooltip';

interface AreaPoint {
  time: string;
  volume: number;
}

const MONO_AREA_DATA: AreaPoint[] = [
  { time: '00:00', volume: 8.4 },
  { time: '04:00', volume: 11.2 },
  { time: '08:00', volume: 16.5 },
  { time: '12:00', volume: 19.8 },
  { time: '16:00', volume: 18.4 },
  { time: '20:00', volume: 14.6 },
  { time: '24:00', volume: 12.1 },
];

interface MonoRoundedAreaChartProps {
  theme?: 'dark' | 'light';
  compact?: boolean;
  datos?: AreaPoint[];
  nombre?: string;
  unidad?: string;
}

export function MonoRoundedAreaChart({
  theme = 'dark',
  compact = false,
  datos,
  nombre,
  unidad,
}: MonoRoundedAreaChartProps) {
  const isDark = theme === 'dark';
  const isMobile = useIsMobile();
  const idPrefix = useId().replace(/:/g, '');
  const [curve, setCurve] = useState<'monotone' | 'linear'>('monotone');

  const serie = datos ?? MONO_AREA_DATA;
  const latestVal = serie[datos ? serie.length - 1 : serie.length - 3]?.volume ?? 0;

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
      {/* Header: Clean readout + curve mode pill */}
      <div className="flex items-center justify-between mb-1.5 px-0.5">
        <div className="flex items-baseline gap-2">
          <span className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums font-sans">
            {latestVal}
          </span>
          <span className="text-xs font-mono opacity-70">{unidad ?? 'Gbps'}</span>
{!datos ? (
          <span
            className={`text-[10px] font-mono font-medium ${
              isDark ? 'text-neutral-400' : 'text-neutral-500'
            }`}
          >
            Peak 92%
          </span>
) : null}

              </div>

        {/* Curve Mode Pill */}
        <div
          className={`inline-flex items-center p-0.5 rounded-lg border text-[10px] font-mono font-medium ${
            isDark ? 'bg-white/5 border-white/10' : 'bg-neutral-100 border-neutral-200'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setCurve('monotone');
            }}
            className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer border-0 ${
              curve === 'monotone'
                ? isDark
                  ? 'bg-white text-black font-semibold'
                  : 'bg-black text-white font-semibold'
                : isDark
                  ? 'text-neutral-400 hover:text-white bg-transparent'
                  : 'text-neutral-600 hover:text-black bg-transparent'
            }`}
          >
            Spline
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setCurve('linear');
            }}
            className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer border-0 ${
              curve === 'linear'
                ? isDark
                  ? 'bg-white text-black font-semibold'
                  : 'bg-black text-white font-semibold'
                : isDark
                  ? 'text-neutral-400 hover:text-white bg-transparent'
                  : 'text-neutral-600 hover:text-black bg-transparent'
            }`}
          >
            Linear
          </button>
        </div>
      </div>

      {/* Main Recharts Stage */}
      <div
        className={`relative w-full flex-1 rounded-[14px] overflow-hidden p-2 transition-colors min-h-0 duration-250 touch-pan-y ${
          isDark ? 'bg-[#131313]' : 'bg-[#f4f4f6]'
        }`}
      >
        <svg className="absolute w-0 h-0 pointer-events-none">
          <defs>
            <linearGradient id={`${idPrefix}mono-area-gradient`} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor="var(--color-principal)"
                stopOpacity={isDark ? '0.35' : '0.22'}
              />
              <stop offset="100%" stopColor="var(--color-principal)" stopOpacity="0.0" />
            </linearGradient>
          </defs>
        </svg>

        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={serie} margin={{ top: 10, right: 12, left: -22, bottom: 0 }}>
            <CartesianGrid
              strokeDasharray="2 2"
              vertical={false}
              stroke={isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'}
            />
            <XAxis
              dataKey="time"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: 'var(--tinta-suave)' }}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: 'var(--tinta-suave)' }}
            />
            <Tooltip content={<DitherChartTooltipContent theme={theme} indicator="dot" />} />

            <Area
              type={curve}
              dataKey="volume"
              name={nombre ?? 'Bandwidth (Gbps)'}
              stroke="var(--color-principal)"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill={`url(#${idPrefix}mono-area-gradient)`}
              isAnimationActive={!isMobile}
              animationDuration={isMobile ? 0 : 280}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </motion.div>
  );
}
