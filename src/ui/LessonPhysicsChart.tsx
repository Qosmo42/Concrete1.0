/**
 * CircuitLoft — Live Mini Physics Chart SVG (Phase 4 Learning Studio)
 *
 * Renders crisp real-time vector engineering plots (`iv`, `rc`, `wave`, `bar`)
 * driven by `LessonPhysicsOutput` with strict LTR isolation (`direction="ltr"`,
 * `.eng-ltr`) and a live glowing operating-point marker.
 */

import React from 'react';
import type { LessonPhysicsOutput } from '../core/learning';
import { MathText } from './MathText';

const SVG_AXIS_SUB_RE =
  /([VIRCLPQZXYGHABEFTf])_(?:\{([A-Za-z0-9()+\-]{1,8})\}|([A-Za-z0-9]{1,4}))/g;

function formatSvgAxisLabel(text: string): React.ReactNode {
  if (!text || !text.includes('_')) return text;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let k = 0;
  SVG_AXIS_SUB_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = SVG_AXIS_SUB_RE.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    const prev = start > 0 ? text[start - 1] : '';
    const next = end < text.length ? text[end] : '';
    if (/[A-Za-z0-9_]/.test(prev) || /[A-Za-z0-9_]/.test(next)) continue;
    const base = m[1];
    const sub = m[2] ?? m[3];
    if (!base || !sub) continue;
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(
      <React.Fragment key={`ax-${k++}`}>
        {base}
        <tspan baselineShift="sub" fontSize="0.74em">
          {sub}
        </tspan>
      </React.Fragment>
    );
    cursor = end;
  }
  if (parts.length === 0) return text;
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

export interface LessonPhysicsChartProps {
  physics: LessonPhysicsOutput;
  accentHex?: string;
}

const PAD_L = 34;
const PAD_R = 12;
const PAD_T = 12;
const PAD_B = 22;
const W = 300;
const H = 122;
const PLOT_W = W - PAD_L - PAD_R;
const PLOT_H = H - PAD_T - PAD_B;

function formatTick(v: number): string {
  const abs = Math.abs(v);
  if (abs === 0) return '0';
  if (abs >= 100) return v.toFixed(0);
  if (abs >= 10) return v.toFixed(1).replace(/\.0$/, '');
  if (abs >= 1) return v.toFixed(1).replace(/\.0$/, '');
  return v.toFixed(2);
}

export const LessonPhysicsChart: React.FC<LessonPhysicsChartProps> = ({
  physics,
  accentHex = '#38bdf8',
}) => {
  const pts1 = physics.chartPoints;
  const pts2 = physics.chartPoints2 ?? [];
  const allPts = [...pts1, ...pts2];

  if (allPts.length === 0) {
    return null;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const p of allPts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  if (typeof physics.highlightX === 'number' && Number.isFinite(physics.highlightX)) {
    minX = Math.min(minX, physics.highlightX);
    maxX = Math.max(maxX, physics.highlightX);
  }
  if (typeof physics.highlightY === 'number' && Number.isFinite(physics.highlightY)) {
    minY = Math.min(minY, physics.highlightY);
    maxY = Math.max(maxY, physics.highlightY);
  }

  if (physics.chartKind === 'bar') {
    minY = Math.min(0, minY);
  }

  if (Math.abs(maxX - minX) < 1e-6) {
    minX -= 1;
    maxX += 1;
  }
  if (Math.abs(maxY - minY) < 1e-6) {
    minY -= 1;
    maxY += 1;
  } else {
    const padY = (maxY - minY) * 0.1;
    if (physics.chartKind !== 'bar') minY -= padY;
    maxY += padY;
  }

  const mapX = (x: number) => PAD_L + ((x - minX) / (maxX - minX)) * PLOT_W;
  const mapY = (y: number) => PAD_T + PLOT_H - ((y - minY) / (maxY - minY)) * PLOT_H;

  const toPolyline = (pts: Array<{ x: number; y: number }>) =>
    pts.map((p) => `${mapX(p.x).toFixed(1)},${mapY(p.y).toFixed(1)}`).join(' ');

  const zeroX = minX < 0 && maxX > 0 ? mapX(0) : null;
  const zeroY = minY < 0 && maxY > 0 ? mapY(0) : null;

  const hlX =
    typeof physics.highlightX === 'number' && Number.isFinite(physics.highlightX)
      ? mapX(physics.highlightX)
      : null;
  const hlY =
    typeof physics.highlightY === 'number' && Number.isFinite(physics.highlightY)
      ? mapY(physics.highlightY)
      : null;

  const strokePrimary = physics.burnedOut ? '#f87171' : accentHex;
  const strokeSecondary = '#fbbf24';

  return (
    <div className="vc-learn-chart-box" data-testid="learn-physics-chart">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
        }}
      >
        <span className="eng-ltr" style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-primary)' }}>
          <MathText text={physics.chartTitleLtr} />
        </span>
        {pts2.length > 0 && (
          <span className="eng-ltr" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 9.5 }}>
            <span style={{ color: strokePrimary }}>● #1</span>
            <span style={{ color: strokeSecondary }}>● #2</span>
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="vc-learn-chart-svg eng-ltr"
        direction="ltr"
        style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
        role="img"
        aria-label={physics.chartTitleLtr}
      >
        {/* Subtle Engineering Grid */}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const y = PAD_T + f * PLOT_H;
          return (
            <line
              key={`gy-${f}`}
              x1={PAD_L}
              y1={y}
              x2={PAD_L + PLOT_W}
              y2={y}
              stroke="var(--border-subtle)"
              strokeWidth={0.8}
              strokeDasharray={f === 0 || f === 1 ? undefined : '2 3'}
            />
          );
        })}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const x = PAD_L + f * PLOT_W;
          return (
            <line
              key={`gx-${f}`}
              x1={x}
              y1={PAD_T}
              x2={x}
              y2={PAD_T + PLOT_H}
              stroke="var(--border-subtle)"
              strokeWidth={0.8}
              strokeDasharray={f === 0 || f === 1 ? undefined : '2 3'}
            />
          );
        })}

        {/* Zero Axes */}
        {zeroY !== null && (
          <line
            x1={PAD_L}
            y1={zeroY}
            x2={PAD_L + PLOT_W}
            y2={zeroY}
            stroke="var(--border-strong)"
            strokeWidth={1.1}
          />
        )}
        {zeroX !== null && (
          <line
            x1={zeroX}
            y1={PAD_T}
            x2={zeroX}
            y2={PAD_T + PLOT_H}
            stroke="var(--border-strong)"
            strokeWidth={1.1}
          />
        )}

        {/* Plot Frame */}
        <rect
          x={PAD_L}
          y={PAD_T}
          width={PLOT_W}
          height={PLOT_H}
          fill="none"
          stroke="var(--border-strong)"
          strokeWidth={1}
        />

        {/* Bar or Line Traces */}
        {physics.chartKind === 'bar' ? (
          <g>
            {pts1.map((p, idx) => {
              const barW = Math.max(12, Math.min(44, PLOT_W / Math.max(2, pts1.length * 1.8)));
              const cx = mapX(p.x);
              const baseY = mapY(0);
              const topY = mapY(p.y);
              const barH = Math.max(2, Math.abs(baseY - topY));
              const fill =
                idx === 0
                  ? physics.burnedOut
                    ? '#ef4444'
                    : accentHex
                  : '#f59e0b';
              return (
                <rect
                  key={`bar-${idx}`}
                  x={cx - barW / 2}
                  y={Math.min(topY, baseY)}
                  width={barW}
                  height={barH}
                  rx={3}
                  fill={fill}
                  opacity={0.85}
                />
              );
            })}
          </g>
        ) : (
          <>
            {pts2.length > 1 && (
              <polyline
                points={toPolyline(pts2)}
                fill="none"
                stroke={strokeSecondary}
                strokeWidth={1.6}
                strokeDasharray="4 2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {pts1.length > 1 && (
              <polyline
                points={toPolyline(pts1)}
                fill="none"
                stroke={strokePrimary}
                strokeWidth={2.1}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </>
        )}

        {/* Live Glowing Operating Point */}
        {hlX !== null && hlY !== null && (
          <g>
            <line
              x1={hlX}
              y1={PAD_T}
              x2={hlX}
              y2={PAD_T + PLOT_H}
              stroke={physics.burnedOut ? '#f87171' : '#34d399'}
              strokeWidth={1}
              strokeDasharray="2 2"
              opacity={0.7}
            />
            <circle
              cx={hlX}
              cy={hlY}
              r={6.5}
              fill={physics.burnedOut ? '#ef4444' : '#34d399'}
              opacity={0.28}
            />
            <circle
              cx={hlX}
              cy={hlY}
              r={3.5}
              fill={physics.burnedOut ? '#ef4444' : '#34d399'}
              stroke="#090f18"
              strokeWidth={1.2}
            />
          </g>
        )}

        {/* Axis Ticks & Labels */}
        <text x={PAD_L - 4} y={PAD_T + 7} textAnchor="end" fontSize="8.5" fill="var(--text-muted)">
          {formatTick(maxY)}
        </text>
        <text x={PAD_L - 4} y={PAD_T + PLOT_H} textAnchor="end" fontSize="8.5" fill="var(--text-muted)">
          {formatTick(minY)}
        </text>
        <text x={PAD_L} y={H - 5} textAnchor="start" fontSize="8.5" fill="var(--text-muted)">
          {formatTick(minX)}
        </text>
        <text x={PAD_L + PLOT_W} y={H - 5} textAnchor="end" fontSize="8.5" fill="var(--text-muted)">
          {formatTick(maxX)}
        </text>
        <text
          x={PAD_L + PLOT_W / 2}
          y={H - 5}
          textAnchor="middle"
          fontSize="8.5"
          fontWeight="700"
          fill="var(--text-secondary)"
        >
          {formatSvgAxisLabel(physics.chartXLabelLtr)}
        </text>
        <text
          x={PAD_L + 4}
          y={PAD_T + 8}
          textAnchor="start"
          fontSize="8.2"
          fontWeight="700"
          fill="var(--text-secondary)"
        >
          {formatSvgAxisLabel(physics.chartYLabelLtr)}
        </text>
      </svg>
    </div>
  );
};
