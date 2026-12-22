/**
 * ECharts 按需引入：只注册用到的图表与组件，显著减小打包体积
 */
import * as echarts from 'echarts/core';
import { BarChart, HeatmapChart, LineChart, PieChart } from 'echarts/charts';
import {
  CalendarComponent,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  VisualMapComponent,
  MarkLineComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { ComposeOption } from 'echarts/core';
import type { BarSeriesOption, HeatmapSeriesOption, LineSeriesOption, PieSeriesOption } from 'echarts/charts';
import type {
  CalendarComponentOption,
  GridComponentOption,
  LegendComponentOption,
  TooltipComponentOption,
  VisualMapComponentOption,
  MarkLineComponentOption,
} from 'echarts/components';

echarts.use([
  LineChart,
  PieChart,
  BarChart,
  HeatmapChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  CalendarComponent,
  VisualMapComponent,
  MarkLineComponent,
  CanvasRenderer,
]);

export type ECOption = ComposeOption<
  | LineSeriesOption
  | PieSeriesOption
  | BarSeriesOption
  | HeatmapSeriesOption
  | GridComponentOption
  | TooltipComponentOption
  | LegendComponentOption
  | CalendarComponentOption
  | VisualMapComponentOption
  | MarkLineComponentOption
>;

const base = {
  color: ['#4F46E5', '#10B981', '#F43F5E', '#F59E0B', '#0EA5E9', '#EC4899', '#8B5CF6', '#14B8A6'],
  backgroundColor: 'transparent',
  textStyle: { fontFamily: 'Inter, "PingFang SC", "Microsoft YaHei", sans-serif' },
};

/** 浅色 / 深色两套图表主题，随全局主题自动切换 */
export const lightTheme = {
  ...base,
  textStyle: { ...base.textStyle, color: '#64748B' },
  categoryAxis: {
    axisLine: { lineStyle: { color: 'rgba(15,23,42,0.08)' } },
    axisTick: { show: false },
    axisLabel: { color: '#94A3B8' },
    splitLine: { show: false },
  },
  valueAxis: {
    axisLine: { show: false },
    axisLabel: { color: '#94A3B8' },
    splitLine: { lineStyle: { color: 'rgba(15,23,42,0.06)', type: 'dashed' } },
  },
  tooltip: {
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderColor: 'rgba(15,23,42,0.08)',
    textStyle: { color: '#0F172A' },
    extraCssText: 'border-radius:12px;box-shadow:0 8px 24px -8px rgba(15,23,42,.2);',
  },
  legend: { textStyle: { color: '#64748B' } },
};

export const darkTheme = {
  ...base,
  color: ['#8178FF', '#34D399', '#FB7185', '#FBBF24', '#38BDF8', '#F472B6', '#A78BFA', '#2DD4BF'],
  textStyle: { ...base.textStyle, color: '#8B95A8' },
  categoryAxis: {
    axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } },
    axisTick: { show: false },
    axisLabel: { color: '#6B7489' },
    splitLine: { show: false },
  },
  valueAxis: {
    axisLine: { show: false },
    axisLabel: { color: '#6B7489' },
    splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)', type: 'dashed' } },
  },
  tooltip: {
    backgroundColor: 'rgba(28,33,45,0.96)',
    borderColor: 'rgba(255,255,255,0.08)',
    textStyle: { color: '#E2E8F0' },
    extraCssText: 'border-radius:12px;box-shadow:0 8px 24px -8px rgba(0,0,0,.5);',
  },
  legend: { textStyle: { color: '#8B95A8' } },
};

echarts.registerTheme('finflow-light', lightTheme);
echarts.registerTheme('finflow-dark', darkTheme);

export { echarts };
