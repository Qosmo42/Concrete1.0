/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState } from "react";
import { ChartTooltip } from "./ChartTooltip";
import styles from "./chart.module.css";
import { DataTable } from "./DataTable";
import { linearScale, niceMax } from "./scale";
import { useElementWidth } from "./useElementWidth";

export interface BarItem {
  label: string;
  value: number;
}

export interface BarChartProps {
  items: readonly BarItem[];
  ariaLabel: string;
  valueLabel: string;
  color?: string;
  formatValue?: (n: number) => string;
}

const ROW = 30;
const BAR = 14;
const TRUNC = 22;

const clip = (s: string): string => (s.length > TRUNC ? `${s.slice(0, TRUNC - 1)}…` : s);

/** Responsive horizontal bar chart in plain SVG. Rows are focusable and show a tooltip on hover/focus. */
export function BarChart({
  items,
  ariaLabel,
  valueLabel,
  color = "var(--accent)",
  formatValue = String,
}: BarChartProps) {
  const { ref, width } = useElementWidth<HTMLDivElement>(400);
  const [active, setActive] = useState<number | null>(null);

  if (items.length === 0)
    return (
      <div
        ref={ref}
        className={styles.empty}
        style={{ height: 120 }}
        role="img"
        aria-label={`${ariaLabel}: no data`}
      >
        Nothing to show yet
      </div>
    );

  const labelW = Math.min(150, Math.max(90, Math.floor(width * 0.34)));
  const valueW = 44;
  const x0 = labelW;
  const x1 = Math.max(x0 + 20, width - valueW);
  const scale = linearScale([0, niceMax(Math.max(...items.map((i) => i.value)))], [0, x1 - x0]);
  const height = items.length * ROW;

  return (
    <div ref={ref} className={styles.wrap} onPointerLeave={() => setActive(null)}>
      <svg
        className={styles.svg}
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        role="img"
        aria-label={ariaLabel}
      >
        {items.map((it, i) => {
          const cy = i * ROW + ROW / 2;
          return (
            <g
              key={`${it.label}-${i}`}
              className={styles.barRow}
              tabIndex={0}
              role="img"
              aria-label={`${it.label}: ${formatValue(it.value)} ${valueLabel}`}
              onPointerEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
            >
              <rect x={0} y={i * ROW} width={width} height={ROW} fill="transparent" />
              <text className={styles.label} x={0} y={cy} dominantBaseline="middle">
                {clip(it.label)}
              </text>
              <rect
                className={styles.barTrack}
                x={x0}
                y={cy - BAR / 2}
                width={x1 - x0}
                height={BAR}
                rx={4}
              />
              <rect
                className={styles.bar}
                x={x0}
                y={cy - BAR / 2}
                width={Math.max(it.value > 0 ? 3 : 0, scale(it.value))}
                height={BAR}
                rx={4}
                fill={color}
              />
              <text
                className={styles.value}
                x={width}
                y={cy}
                textAnchor="end"
                dominantBaseline="middle"
              >
                {formatValue(it.value)}
              </text>
            </g>
          );
        })}
      </svg>
      {active !== null && items[active] && (
        <ChartTooltip
          x={Math.min(Math.max(x0 + 40, 70), width - 70)}
          y={active * ROW - 2}
          title={items[active].label}
          rows={[{ label: valueLabel, value: formatValue(items[active].value), color }]}
        />
      )}
      <DataTable
        caption={`${ariaLabel} (data)`}
        columns={["Name", valueLabel]}
        rows={items.map((i) => [i.label, formatValue(i.value)])}
      />
    </div>
  );
}
