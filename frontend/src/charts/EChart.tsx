import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart, HeatmapChart, LineChart, ScatterChart } from "echarts/charts";
import {
  GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, TooltipComponent, VisualMapComponent,
} from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import type { EChartsCoreOption } from "echarts/core";

echarts.use([LineChart, BarChart, ScatterChart, HeatmapChart, GridComponent, TooltipComponent, LegendComponent,
  VisualMapComponent, MarkLineComponent, MarkAreaComponent, SVGRenderer]);

interface Props {
  option: EChartsCoreOption;
  height?: number;
  /** Plain-language description for screen readers. */
  label: string;
}

export function EChart({ option, height = 300, label }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const inst = echarts.init(node, null, { renderer: "svg", width: node.clientWidth || 640, height });
    chart.current = inst;
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => inst.resize({ width: node.clientWidth || 640, height }));
      ro.observe(node);
    }
    return () => {
      ro?.disconnect();
      inst.dispose();
      chart.current = null;
    };
  }, [height]);

  useEffect(() => {
    chart.current?.setOption(option, true);
  }, [option]);

  return <div ref={el} role="img" aria-label={label} style={{ width: "100%", height }} data-testid="echart" />;
}
