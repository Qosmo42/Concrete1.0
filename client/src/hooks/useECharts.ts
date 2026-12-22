import { useEffect, useRef } from 'react';
import type { ECharts, ECElementEvent } from 'echarts/core';
import { echarts, type ECOption } from '@/lib/echarts';
import { useResolvedTheme } from './useTheme';

interface Options {
  onClick?: (params: ECElementEvent) => void;
}

/**
 * ECharts 生命周期管理：
 * - 主题变化时销毁并以新主题重建实例；
 * - ResizeObserver 监听容器尺寸，图表随 Bento 卡片丝滑重绘；
 * - 卸载时 disconnect + dispose，防止内存泄漏。
 */
export function useECharts(option: ECOption, { onClick }: Options = {}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ECharts | null>(null);
  const clickRef = useRef(onClick);
  const optionRef = useRef(option);
  const theme = useResolvedTheme();

  clickRef.current = onClick;
  optionRef.current = option;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = echarts.init(el, theme === 'dark' ? 'finflow-dark' : 'finflow-light', { renderer: 'canvas' });
    chartRef.current = chart;
    chart.setOption(optionRef.current);
    chart.on('click', (p) => clickRef.current?.(p as ECElementEvent));

    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => chart.resize());
    });
    ro.observe(el);

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, [theme]);

  useEffect(() => {
    chartRef.current?.setOption(option, { notMerge: true });
  }, [option]);

  return { containerRef, chartRef, theme };
}
