/**
 * CircuitLoft — Phase 41 Lightweight Live SVG Serial Plotter
 *
 * Zero third-party charting dependencies. Strictly chunked inside lazy `'code-editor'`.
 * Parses real-time numeric telemetry from `serialLines`:
 *  - Single values (`42.5` -> `CH1`)
 *  - Comma / tab / space numeric tuples (`12.4, 48.2` -> `CH1`, `CH2`)
 *  - Key/Value pairs (`Temp:25.4 RH:48`, `ADC=512 PWM=128`, `Angle: 90`, `Distance (cm): 27.5`)
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Pause, Play, Trash2 } from 'lucide-react';
import type { StudioLang } from '../../core/types';
import { getTranslations } from '../../i18n/translations';

const MAX_SAMPLES = 80;
const MAX_SERIES = 6;
const SERIES_COLORS = [
  '#38bdf8', // sky
  '#34d399', // emerald
  '#fbbf24', // amber
  '#f472b6', // pink
  '#a78bfa', // violet
  '#fb923c', // orange
];

const TIMESTAMP_PREFIX_RE = /^\[\d{2}:\d{2}\.\d{3}\]\s*/;
const LABELED_PAIR_RE =
  /(?:^|[\s,;|])([A-Za-z][A-Za-z0-9_ ()/%-]{0,20}?)\s*[:=]\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;
const PURE_TUPLE_RE =
  /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?(?:[\s,;\t]+[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)*$/;

export interface ParsedPlotPoint {
  label: string;
  value: number;
}

/**
 * Strips `[MM:SS.mmm] ` prefix and extracts numeric series points from one Serial line.
 */
export function parseSerialTelemetryLine(rawLine: string): ParsedPlotPoint[] {
  const cleaned = rawLine.replace(TIMESTAMP_PREFIX_RE, '').trim();
  if (!cleaned) return [];

  // 1. Key:Value or Key=Value telemetry pairs
  const labeled: ParsedPlotPoint[] = [];
  LABELED_PAIR_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = LABELED_PAIR_RE.exec(cleaned)) !== null) {
    const label = match[1].trim();
    const num = Number(match[2]);
    if (label && Number.isFinite(num)) {
      labeled.push({ label, value: num });
    }
  }
  if (labeled.length > 0) {
    return labeled.slice(0, MAX_SERIES);
  }

  // 2. Single number or comma/space/tab numeric tuple
  if (PURE_TUPLE_RE.test(cleaned)) {
    const parts = cleaned.split(/[\s,;\t]+/).filter(Boolean);
    const out: ParsedPlotPoint[] = [];
    for (let i = 0; i < parts.length && i < MAX_SERIES; i++) {
      const num = Number(parts[i]);
      if (Number.isFinite(num)) {
        out.push({ label: `CH${i + 1}`, value: num });
      }
    }
    return out;
  }

  return [];
}

function formatAxisTick(v: number): string {
  if (!Number.isFinite(v)) return '0';
  const abs = Math.abs(v);
  if (abs === 0) return '0';
  if (abs >= 1000) return v.toFixed(0);
  if (abs >= 10) return v.toFixed(1);
  return v.toFixed(2);
}

export interface SerialPlotterCanvasProps {
  serialLines: string[];
  lang: StudioLang;
  targetKey: string;
}

interface PlotSeries {
  label: string;
  color: string;
  values: Array<number | null>;
  latest: number | null;
}

export const SerialPlotterCanvas: React.FC<SerialPlotterCanvasProps> = ({
  serialLines,
  lang,
  targetKey,
}) => {
  const [paused, setPaused] = useState(false);
  const [frozenLines, setFrozenLines] = useState<string[] | null>(null);
  const [clearedCount, setClearedCount] = useState(0);
  const [hiddenLabels, setHiddenLabels] = useState<Record<string, boolean>>({});

  // Reset plotter baseline when target MCU changes or when serial log was cleared externally
  useEffect(() => {
    setPaused(false);
    setFrozenLines(null);
    setClearedCount(0);
    setHiddenLabels({});
  }, [targetKey]);

  useEffect(() => {
    if (serialLines.length < clearedCount) {
      setClearedCount(0);
    }
  }, [serialLines.length, clearedCount]);

  const activeLines = useMemo(() => {
    const src = paused && frozenLines ? frozenLines : serialLines;
    return clearedCount > 0 ? src.slice(clearedCount) : src;
  }, [paused, frozenLines, serialLines, clearedCount]);

  const { seriesList, sampleCount, minVal, maxVal } = useMemo(() => {
    const parsedRows: ParsedPlotPoint[][] = [];
    const labelOrder: string[] = [];

    for (let i = 0; i < activeLines.length; i++) {
      const pts = parseSerialTelemetryLine(activeLines[i]);
      if (pts.length === 0) continue;
      parsedRows.push(pts);
      for (const p of pts) {
        if (!labelOrder.includes(p.label) && labelOrder.length < MAX_SERIES) {
          labelOrder.push(p.label);
        }
      }
    }

    const windowRows = parsedRows.slice(-MAX_SAMPLES);
    const list: PlotSeries[] = labelOrder.map((label, idx) => {
      const values: Array<number | null> = new Array(windowRows.length).fill(null);
      let latest: number | null = null;
      for (let r = 0; r < windowRows.length; r++) {
        const hit = windowRows[r].find((p) => p.label === label);
        if (hit !== undefined) {
          values[r] = hit.value;
          latest = hit.value;
        }
      }
      return {
        label,
        color: SERIES_COLORS[idx % SERIES_COLORS.length],
        values,
        latest,
      };
    });

    let lo = Infinity;
    let hi = -Infinity;
    for (const s of list) {
      if (hiddenLabels[s.label]) continue;
      for (const v of s.values) {
        if (v !== null) {
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      }
    }

    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = 0;
      hi = 100;
    } else if (Math.abs(hi - lo) < 1e-6) {
      const pad = Math.max(1, Math.abs(lo) * 0.15);
      lo -= pad;
      hi += pad;
    } else {
      const pad = (hi - lo) * 0.1;
      lo -= pad;
      hi += pad;
    }

    return {
      seriesList: list,
      sampleCount: windowRows.length,
      minVal: lo,
      maxVal: hi,
    };
  }, [activeLines, hiddenLabels]);

  const handleTogglePause = () => {
    if (!paused) {
      setFrozenLines([...serialLines]);
      setPaused(true);
    } else {
      setFrozenLines(null);
      setPaused(false);
    }
  };

  const handleClearPlot = () => {
    setClearedCount(serialLines.length);
    if (paused) {
      setFrozenLines([...serialLines]);
    }
  };

  const toggleSeries = (label: string) => {
    setHiddenLabels((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const t = getTranslations(lang);

  // SVG chart geometry
  const W = 460;
  const H = 122;
  const padL = 44;
  const padR = 10;
  const padT = 10;
  const padB = 14;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const midVal = (minVal + maxVal) / 2;

  const yOf = (val: number): number => {
    const ratio = (val - minVal) / Math.max(1e-9, maxVal - minVal);
    return padT + plotH * (1 - Math.max(0, Math.min(1, ratio)));
  };

  const xOf = (idx: number): number => {
    if (sampleCount <= 1) return padL + plotW / 2;
    return padL + (idx / (sampleCount - 1)) * plotW;
  };

  return (
    <div className="vc-plotter-wrap" data-testid="serial-plotter-canvas">
      {/* Legend + Controls Row */}
      <div className="vc-plotter-toolbar">
        <div className="vc-plotter-legend eng-ltr">
          {seriesList.length === 0 ? (
            <span className="vc-plotter-legend-empty">
              <Activity size={11} />
              <span>{t.codePlotterWaiting}</span>
            </span>
          ) : (
            seriesList.map((s) => {
              const isHidden = Boolean(hiddenLabels[s.label]);
              return (
                <button
                  key={s.label}
                  type="button"
                  className={`vc-plotter-series-pill ${isHidden ? 'muted' : ''}`}
                  onClick={() => toggleSeries(s.label)}
                  title={s.label}
                  data-testid={`plotter-series-${s.label}`}
                >
                  <span
                    className="vc-plotter-swatch"
                    style={{ backgroundColor: s.color }}
                    aria-hidden="true"
                  />
                  <span className="vc-plotter-series-name">{s.label}</span>
                  <span className="vc-plotter-series-val">
                    {s.latest !== null ? formatAxisTick(s.latest) : '—'}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="vc-plotter-actions">
          <button
            type="button"
            className={`vc-serial-mini-btn ${paused ? 'active' : ''}`}
            onClick={handleTogglePause}
            title={paused ? t.codePlotterResume : t.codePlotterPause}
            data-testid="plotter-pause-btn"
          >
            {paused ? <Play size={11} /> : <Pause size={11} />}
            <span>{paused ? t.codePlotterResume : t.codePlotterPause}</span>
          </button>
          <button
            type="button"
            className="vc-serial-mini-btn"
            onClick={handleClearPlot}
            title={t.codePlotterClear}
            data-testid="plotter-clear-btn"
          >
            <Trash2 size={11} />
            <span>{t.codePlotterClear}</span>
          </button>
        </div>
      </div>

      {/* SVG Oscilloscope-Style Telemetry Plot */}
      <div className="vc-plotter-stage eng-ltr">
        {sampleCount === 0 ? (
          <div className="vc-plotter-empty">{t.codePlotterEmptyHint}</div>
        ) : (
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="vc-plotter-svg"
            role="img"
            aria-label="Live Arduino Serial Plotter"
          >
            {/* Horizontal dashed gridlines + Y labels */}
            {[
              { y: padT, val: maxVal },
              { y: padT + plotH / 2, val: midVal },
              { y: padT + plotH, val: minVal },
            ].map((tick, idx) => (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={tick.y}
                  x2={W - padR}
                  y2={tick.y}
                  className="vc-plotter-gridline"
                />
                <text x={padL - 5} y={tick.y + 3.5} textAnchor="end" className="vc-plotter-axis-txt">
                  {formatAxisTick(tick.val)}
                </text>
              </g>
            ))}

            {/* Vertical grid dividers */}
            {[0.25, 0.5, 0.75].map((frac) => (
              <line
                key={frac}
                x1={padL + plotW * frac}
                y1={padT}
                x2={padL + plotW * frac}
                y2={padT + plotH}
                className="vc-plotter-gridline-v"
              />
            ))}

            {/* Multi-series polylines + latest sample marker dots */}
            {seriesList.map((s) => {
              if (hiddenLabels[s.label]) return null;
              const segments: string[] = [];
              let currentSeg: string[] = [];
              let lastPt: { x: number; y: number } | null = null;

              for (let i = 0; i < s.values.length; i++) {
                const v = s.values[i];
                if (v === null) {
                  if (currentSeg.length > 0) {
                    segments.push(currentSeg.join(' '));
                    currentSeg = [];
                  }
                  continue;
                }
                const x = xOf(i);
                const y = yOf(v);
                currentSeg.push(`${x.toFixed(1)},${y.toFixed(1)}`);
                lastPt = { x, y };
              }
              if (currentSeg.length > 0) {
                segments.push(currentSeg.join(' '));
              }

              return (
                <g key={s.label}>
                  {segments.map((pts, segIdx) => (
                    <polyline
                      key={segIdx}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="1.9"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={pts}
                    />
                  ))}
                  {lastPt && (
                    <circle
                      cx={lastPt.x}
                      cy={lastPt.y}
                      r="3"
                      fill={s.color}
                      stroke="#070c14"
                      strokeWidth="1"
                    />
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </div>
  );
};
