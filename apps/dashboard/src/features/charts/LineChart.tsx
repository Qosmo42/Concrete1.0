/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChartTooltip } from "./ChartTooltip";
import styles from "./chart.module.css";
import { DataTable } from "./DataTable";
import { areaPath, linePath, linearScale, nearestIndex, niceMax, ticks } from "./scale";
import { useElementWidth } from "./useElementWidth";

export interface LineSeries {
  name: string;
  /** One value per label; null = no data for that day (breaks the line). */
  values: ReadonlyArray<number | null>;
  /** A CSS colour, normally a design token: "var(--accent)". */
  color: string;
  /** Fill under the line (AreaChart look). */
  area?: boolean;
}

export interface LineChartProps {
  labels: readonly string[];
  series: readonly LineSeries[];
  ariaLabel: string;
  formatValue?: (n: number) => string;
  height?: number;
}

const M = { top: 12, right: 12, bottom: 26, left: 48 };

/** Responsive multi-series line/area chart in plain SVG. Hover, touch or arrow keys inspect points. */
export function LineChart({
  labels,
  series,
  ariaLabel,
  formatValue = String,
  height = 240,
}: LineChartProps) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const count = labels.length;
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  if (count === 0 || all.length === 0)
    return (
      <div
        ref={ref}
        className={styles.empty}
        style={{ height }}
        role="img"
        aria-label={`${ariaLabel}: no data`}
      >
        No data for this period
      </div>
    );

  const top = niceMax(Math.max(...all));
  const left = M.left;
  const right = width - M.right;
  const bottom = height - M.bottom;
  const y = linearScale([0, top], [bottom, M.top]);
  const x = (i: number) =>
    count === 1 ? (left + right) / 2 : left + (i / (count - 1)) * (right - left);
  const labelStep = Math.max(1, Math.ceil(count / Math.max(2, Math.floor((right - left) / 70))));

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setActive(nearestIndex(e.clientX - box.left, left, right, count));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") setActive((a) => Math.min(count - 1, (a ?? -1) + 1));
    else if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? count) - 1));
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(count - 1);
    else if (e.key === "Escape") setActive(null);
    else return;
    e.preventDefault();
  };

  const activeLabel = active !== null ? labels[active] : undefined;
  return (
    <div>
      <ul className={styles.legend} aria-label="Legend" style={{ listStyle: "none", padding: 0 }}>
        {series.map((s) => (
          <li key={s.name} className={styles.legendItem}>
            <span className={styles.swatch} style={{ background: s.color }} />
            {s.name}
          </li>
        ))}
      </ul>
      <div
        ref={ref}
        className={styles.wrap}
        tabIndex={0}
        role="group"
        aria-label={`${ariaLabel}. Use the left and right arrow keys to inspect values.`}
        onKeyDown={key}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
      >
        <svg
          className={styles.svg}
          viewBox={`0 0 ${width} ${height}`}
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          onPointerMove={move}
          onPointerDown={move}
        >
          {ticks(top, 4).map((t) => (
            <g key={t}>
              <line className={styles.grid} x1={left} x2={right} y1={y(t)} y2={y(t)} />
              <text
                className={styles.axisText}
                x={left - 8}
                y={y(t)}
                textAnchor="end"
                dominantBaseline="middle"
              >
                {formatValue(t)}
              </text>
            </g>
          ))}
          {labels.map((l, i) =>
            i % labelStep === 0 ? (
              <text
                key={`${l}-${i}`}
                className={styles.axisText}
                x={x(i)}
                y={height - 6}
                textAnchor="middle"
              >
                {l}
              </text>
            ) : null,
          )}
          {series.map((s) => {
            const pts = s.values.map((v, i) => ({ x: x(i), y: v === null ? null : y(v) }));
            const solid = pts.filter((p): p is { x: number; y: number } => p.y !== null);
            return (
              <g key={s.name}>
                {s.area && solid.length > 1 && (
                  <path className={styles.area} d={areaPath(solid, bottom)} fill={s.color} />
                )}
                <path className={styles.line} d={linePath(pts)} stroke={s.color} />
                {solid.length === 1 && solid[0] && (
                  <circle
                    className={styles.dot}
                    cx={solid[0].x}
                    cy={solid[0].y}
                    r={4}
                    fill={s.color}
                  />
                )}
              </g>
            );
          })}
          {active !== null && (
            <g>
              <line
                className={styles.cursor}
                x1={x(active)}
                x2={x(active)}
                y1={M.top}
                y2={bottom}
              />
              {series.map((s) => {
                const v = s.values[active];
                return v === null || v === undefined ? null : (
                  <circle
                    key={s.name}
                    className={styles.dot}
                    cx={x(active)}
                    cy={y(v)}
                    r={4}
                    fill={s.color}
                  />
                );
              })}
            </g>
          )}
        </svg>
        {active !== null && activeLabel !== undefined && (
          <ChartTooltip
            x={Math.min(Math.max(x(active), 70), width - 70)}
            y={M.top + 4}
            title={activeLabel}
            rows={series.map((s) => {
              const v = s.values[active];
              return {
                label: s.name,
                value: v === null || v === undefined ? "no data" : formatValue(v),
                color: s.color,
              };
            })}
          />
        )}
        <DataTable
          caption={`${ariaLabel} (data)`}
          columns={["Day", ...series.map((s) => s.name)]}
          rows={labels.map((l, i) => [
            l,
            ...series.map((s) => {
              const v = s.values[i];
              return v === null || v === undefined ? "no data" : formatValue(v);
            }),
          ])}
        />
      </div>
    </div>
  );
}
