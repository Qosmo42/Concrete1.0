import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

export interface TipRow {
  label: string;
  value: string;
  color?: string;
}

export interface TipPayload {
  title: string;
  subtitle?: string;
  color?: string;
  rows: TipRow[];
}

interface TipState {
  visible: boolean;
  x: number;
  y: number;
  payload: TipPayload | null;
}

interface TipContextValue {
  showTip: (e: React.MouseEvent, payload: TipPayload) => void;
  moveTip: (e: React.MouseEvent, payload?: TipPayload) => void;
  hideTip: () => void;
}

const ChartTipContext = createContext<TipContextValue>({
  showTip: () => {},
  moveTip: () => {},
  hideTip: () => {},
});

export function useChartTip() {
  return useContext(ChartTipContext);
}

export function ChartTooltipProvider({ children }: { children: React.ReactNode }) {
  const [tip, setTip] = useState<TipState>({ visible: false, x: 0, y: 0, payload: null });

  const clampPos = (clientX: number, clientY: number) => {
    const pad = 16;
    const estW = 228;
    const estH = 136;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const x = clientX + estW + pad > vw ? Math.max(pad, clientX - estW - 14) : clientX + 14;
    const y = clientY + estH + pad > vh ? Math.max(pad, clientY - estH - 12) : clientY + 14;
    return { x, y };
  };

  const showTip = useCallback((e: React.MouseEvent, payload: TipPayload) => {
    const pos = clampPos(e.clientX, e.clientY);
    setTip({ visible: true, x: pos.x, y: pos.y, payload });
  }, []);

  const moveTip = useCallback((e: React.MouseEvent, payload?: TipPayload) => {
    const pos = clampPos(e.clientX, e.clientY);
    setTip((prev) => ({
      visible: true,
      x: pos.x,
      y: pos.y,
      payload: payload ?? prev.payload,
    }));
  }, []);

  const hideTip = useCallback(() => {
    setTip((prev) => (prev.visible ? { ...prev, visible: false } : prev));
  }, []);

  const ctxValue = useMemo(() => ({ showTip, moveTip, hideTip }), [showTip, moveTip, hideTip]);

  return (
    <ChartTipContext.Provider value={ctxValue}>
      {children}
      {tip.visible && tip.payload && (
        <div
          className="od-viz-tip"
          role="tooltip"
          style={{ transform: `translate3d(${tip.x}px, ${tip.y}px, 0)` }}
        >
          <div className="od-viz-tip-head">
            {tip.payload.color && (
              <span className="od-viz-tip-dot" style={{ background: tip.payload.color }} />
            )}
            <span className="od-viz-tip-title">{tip.payload.title}</span>
          </div>
          {tip.payload.subtitle && (
            <div className="od-viz-tip-sub">{tip.payload.subtitle}</div>
          )}
          <div className="od-viz-tip-rows">
            {tip.payload.rows.map((r, idx) => (
              <div key={`${r.label}-${idx}`} className="od-viz-tip-row">
                <span className="od-viz-tip-k">
                  {r.color && <i className="od-viz-tip-mini-dot" style={{ background: r.color }} />}
                  {r.label}
                </span>
                <strong className="od-viz-tip-v num">{r.value}</strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </ChartTipContext.Provider>
  );
}

/* ============================================================================
 * 1. HealthGaugeSvg — 270° Arc Gauge (Liekan Hero Style)
 * ============================================================================ */
export function HealthGaugeSvg({
  score,
  grade,
  subScores,
}: {
  score: number | null;
  grade: 'S' | 'A' | 'B' | 'C' | null;
  subScores: {
    resolution: number | null;
    quality: number | null;
    knowledge: number | null;
    responsiveness: number | null;
  };
}) {
  const { showTip, moveTip, hideTip } = useChartTip();
  const hasScore = score !== null && Number.isFinite(score);
  const clamped = hasScore ? Math.max(0, Math.min(100, score)) : 0;
  const cx = 110;
  const cy = 110;
  const r = 82;
  const startDeg = 135;
  const sweepDeg = 270;

  const polar = (deg: number, radius = r) => {
    const rad = (deg * Math.PI) / 180;
    return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
  };

  const arcPath = (fromDeg: number, toDeg: number) => {
    const start = polar(fromDeg);
    const end = polar(toDeg);
    const largeArc = toDeg - fromDeg > 180 ? 1 : 0;
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  };

  const fullTrack = arcPath(startDeg, startDeg + sweepDeg);
  const valDeg = startDeg + (clamped / 100) * sweepDeg;
  const valArc = hasScore && clamped > 0 ? arcPath(startDeg, Math.max(startDeg + 0.5, valDeg)) : '';
  const endPt = polar(valDeg);

  const color = !hasScore
    ? '#9AA3B2'
    : clamped >= 85
      ? '#0F62FE'
      : clamped >= 70
        ? '#0E9F6E'
        : clamped >= 55
          ? '#D97706'
          : '#F04452';
  const gradeBg = !hasScore
    ? '#F1F5F9'
    : clamped >= 85
      ? '#EDF2FF'
      : clamped >= 70
        ? 'rgba(14,159,110,0.1)'
        : clamped >= 55
          ? 'rgba(217,119,6,0.12)'
          : 'rgba(240,68,82,0.1)';

  const fmtSub = (v: number | null) => (v !== null ? `${v} 分` : '待采集');
  const ticks = [20, 40, 60, 80];
  const tipPayload: TipPayload = {
    title: hasScore
      ? `智能服务综合指数 ${clamped} 分（${grade} 级）`
      : '智能服务综合指数 · 待采集',
    subtitle: '仅对有真实样本的维度动态归一化加权',
    color,
    rows: [
      { label: 'AI 解决力 (35%)', value: fmtSub(subScores.resolution), color: '#0F62FE' },
      { label: '质检合规力 (30%)', value: fmtSub(subScores.quality), color: '#F97316' },
      { label: '知识覆盖力 (20%)', value: fmtSub(subScores.knowledge), color: '#0E9F6E' },
      { label: '服务响应力 (15%)', value: fmtSub(subScores.responsiveness), color: '#7C5CFC' },
    ],
  };

  return (
    <svg
      viewBox="0 0 220 206"
      role="img"
      aria-label={hasScore ? `综合健康仪表盘 ${clamped} 分` : '综合健康仪表盘 待采集'}
      className="od-viz-svg od-gauge-svg"
      onMouseEnter={(e) => showTip(e, tipPayload)}
      onMouseMove={(e) => moveTip(e, tipPayload)}
      onMouseLeave={hideTip}
    >
      <defs>
        <linearGradient id="odHeroGaugeGrad" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor={color} />
          <stop offset="100%" stopColor={clamped >= 85 ? '#3B82F6' : color} />
        </linearGradient>
      </defs>

      {ticks.map((t) => {
        const d = startDeg + (t / 100) * sweepDeg;
        const p1 = polar(d, r + 9);
        const p2 = polar(d, r + 14);
        const pt = polar(d, r + 23);
        return (
          <g key={t}>
            <line
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke="#CBD5E1"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            <text
              x={pt.x}
              y={pt.y + 3.5}
              textAnchor="middle"
              fontSize="10"
              fill="#9AA3B2"
              className="num"
            >
              {t}
            </text>
          </g>
        );
      })}

      <path
        d={fullTrack}
        fill="none"
        stroke="#EEF1F5"
        strokeWidth="12"
        strokeLinecap="round"
      />
      {valArc && (
        <path
          d={valArc}
          fill="none"
          stroke="url(#odHeroGaugeGrad)"
          strokeWidth="12"
          strokeLinecap="round"
          pathLength={1}
          className="od-anim-draw"
        />
      )}
      {hasScore && clamped > 0 && (
        <circle
          cx={endPt.x}
          cy={endPt.y}
          r="5"
          fill="#FFFFFF"
          stroke={color}
          strokeWidth="2.8"
          className="od-anim-fade"
        />
      )}

      <text
        x={cx}
        y={cy + 8}
        textAnchor="middle"
        fontSize="48"
        fontWeight="700"
        fill="#16181D"
        letterSpacing="-0.03em"
        className="num"
      >
        {hasScore ? clamped : '--'}
      </text>
      <text x={cx} y={cy + 30} textAnchor="middle" fontSize="11.5" fill="#697386">
        综合服务指数
      </text>
      <g className="od-anim-up">
        <rect x={cx - 24} y={cy + 41} width="48" height="22" rx="11" fill={gradeBg} />
        <text
          x={cx}
          y={cy + 56}
          textAnchor="middle"
          fontSize="12"
          fontWeight="700"
          fill={color}
        >
          {grade ? `${grade} 级` : '待采集'}
        </text>
      </g>
    </svg>
  );
}

/* ============================================================================
 * 2. ActivityRingsSvg — Concentric 3-Pillar Activity Rings
 * ============================================================================ */
export function ActivityRingsSvg({
  rings,
}: {
  rings: Array<{ key: string; label: string; score: number | null; color: string; detail: string }>;
}) {
  const { showTip, moveTip, hideTip } = useChartTip();
  const [hovered, setHovered] = useState<string | null>(null);
  const cx = 100;
  const cy = 100;
  const radii = [76, 56, 36];

  return (
    <div className="od-rings-wrap">
      <div className="od-inline-legend">
        {rings.map((ring) => (
          <span
            key={ring.key}
            className={`od-legend-item ${hovered && hovered !== ring.key ? 'dim' : ''}`}
            onMouseEnter={(e) => {
              setHovered(ring.key);
              showTip(e, {
                title: ring.label,
                color: ring.color,
                rows: [
                  { label: '当前得分', value: ring.score !== null ? `${ring.score} / 100` : '待采集' },
                  { label: '构成依据', value: ring.detail },
                ],
              });
            }}
            onMouseMove={(e) => moveTip(e)}
            onMouseLeave={() => {
              setHovered(null);
              hideTip();
            }}
          >
            <i className="od-legend-dot" style={{ background: ring.color }} />
            <span>{ring.label}</span>
            <strong className="num">{ring.score !== null ? ring.score : '--'}</strong>
          </span>
        ))}
      </div>

      <svg
        viewBox="0 0 200 200"
        role="img"
        aria-label="三力同心活动环图"
        className="od-viz-svg"
        style={{ maxWidth: 196, margin: '6px auto 0', display: 'block' }}
      >
        {rings.slice(0, 3).map((ring, idx) => {
          const radius = radii[idx];
          const c = 2 * Math.PI * radius;
          const hasVal = ring.score !== null;
          const pct = hasVal ? Math.max(0.02, Math.min(1, ring.score! / 100)) : 0;
          const dashOffset = c * (1 - pct);
          const isDim = hovered !== null && hovered !== ring.key;
          const payload: TipPayload = {
            title: ring.label,
            color: ring.color,
            rows: [
              { label: '当前得分', value: hasVal ? `${ring.score} 分` : '待采集' },
              { label: '统计口径', value: ring.detail },
            ],
          };
          return (
            <g
              key={ring.key}
              style={{
                opacity: isDim ? 0.28 : 1,
                transition: 'opacity 160ms ease',
                cursor: 'pointer',
              }}
              onMouseEnter={(e) => {
                setHovered(ring.key);
                showTip(e, payload);
              }}
              onMouseMove={(e) => moveTip(e, payload)}
              onMouseLeave={() => {
                setHovered(null);
                hideTip();
              }}
            >
              <circle
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke={ring.color}
                strokeOpacity={0.14}
                strokeWidth="12"
              />
              {hasVal && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke={ring.color}
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={c}
                  strokeDashoffset={dashOffset}
                  transform={`rotate(-90 ${cx} ${cy})`}
                  className="od-ring-arc"
                  style={{
                    animationDelay: `${idx * 120}ms`,
                    ['--ring-c' as string]: c,
                    ['--ring-offset' as string]: dashOffset,
                  }}
                />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ============================================================================
 * 3. StatusDonutSvg — Interactive Multi-Segment Donut
 * ============================================================================ */
export interface DonutSegment {
  key: string;
  label: string;
  value: number;
  color: string;
}

export function StatusDonutSvg({
  segments,
  centerValue,
  centerLabel,
}: {
  segments: DonutSegment[];
  centerValue: string | number;
  centerLabel: string;
}) {
  const { showTip, moveTip, hideTip } = useChartTip();
  const [hovered, setHovered] = useState<string | null>(null);
  const total = segments.reduce((s, d) => s + d.value, 0);
  const cx = 100;
  const cy = 100;
  const r = 68;
  const circ = 2 * Math.PI * r;

  let acc = 0;
  const arcs = segments.map((seg) => {
    const ratio = total > 0 ? seg.value / total : 0;
    const len = ratio * circ;
    const offset = acc;
    acc += len;
    return { ...seg, ratio, len, offset };
  });

  return (
    <div className="od-donut-wrap">
      <div className="od-inline-legend">
        {segments.map((seg) => (
          <span
            key={seg.key}
            className={`od-legend-item ${hovered && hovered !== seg.key ? 'dim' : ''}`}
            onMouseEnter={(e) => {
              setHovered(seg.key);
              const pct = total > 0 ? ((seg.value / total) * 100).toFixed(1) : '0.0';
              showTip(e, {
                title: seg.label,
                color: seg.color,
                rows: [
                  { label: '数量', value: `${seg.value} 条` },
                  { label: '占比', value: `${pct}%` },
                ],
              });
            }}
            onMouseMove={(e) => moveTip(e)}
            onMouseLeave={() => {
              setHovered(null);
              hideTip();
            }}
          >
            <i className="od-legend-dot" style={{ background: seg.color }} />
            <span>{seg.label}</span>
            <strong className="num">{seg.value}</strong>
          </span>
        ))}
      </div>

      <svg
        viewBox="0 0 200 200"
        role="img"
        aria-label="会话状态环形分布图"
        className="od-viz-svg"
        style={{ maxWidth: 196, margin: '6px auto 0', display: 'block' }}
      >
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="#EEF1F5" strokeWidth="18" />
        {total > 0 &&
          arcs.map((arc) => {
            if (arc.value <= 0) return null;
            const isHover = hovered === arc.key;
            const isDim = hovered !== null && !isHover;
            const pct = ((arc.value / total) * 100).toFixed(1);
            const payload: TipPayload = {
              title: arc.label,
              color: arc.color,
              rows: [
                { label: '会话数', value: `${arc.value} 条` },
                { label: '占比', value: `${pct}%` },
              ],
            };
            const gap = arcs.filter((a) => a.value > 0).length > 1 ? 3 : 0;
            const segLen = Math.max(2, arc.len - gap);
            return (
              <circle
                key={arc.key}
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={arc.color}
                strokeWidth={isHover ? 22 : 18}
                strokeDasharray={`${segLen} ${circ - segLen}`}
                strokeDashoffset={-arc.offset}
                transform={`rotate(-90 ${cx} ${cy})`}
                style={{
                  opacity: isDim ? 0.32 : 1,
                  transition: 'stroke-width 150ms ease, opacity 150ms ease',
                  cursor: 'pointer',
                }}
                onMouseEnter={(e) => {
                  setHovered(arc.key);
                  showTip(e, payload);
                }}
                onMouseMove={(e) => moveTip(e, payload)}
                onMouseLeave={() => {
                  setHovered(null);
                  hideTip();
                }}
              />
            );
          })}
        <text
          x={cx}
          y={cy + 6}
          textAnchor="middle"
          fontSize="30"
          fontWeight="700"
          fill="#16181D"
          className="num"
        >
          {centerValue}
        </text>
        <text x={cx} y={cy + 25} textAnchor="middle" fontSize="11.5" fill="#9AA3B2">
          {centerLabel}
        </text>
      </svg>
    </div>
  );
}

/* ============================================================================
 * 4. TrendComboSvg — Dual-Series Area/Line + Lead Bars + Crosshair Tooltip
 * ============================================================================ */
export function TrendComboSvg({
  labels,
  aiSolved,
  humanHandoff,
  leadsCaptured,
  unconvertedChats,
  showUnconverted = true,
}: {
  labels: string[];
  aiSolved: number[];
  humanHandoff: number[];
  leadsCaptured: number[];
  unconvertedChats?: number[];
  showUnconverted?: boolean;
}) {
  const { showTip, moveTip, hideTip } = useChartTip();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!labels.length) {
    return <div className="od-viz-empty">暂无趋势数据</div>;
  }

  const unconvSeries = unconvertedChats && unconvertedChats.length === labels.length
    ? unconvertedChats
    : labels.map(() => 0);

  const W = 580;
  const H = 224;
  const padL = 38;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const rawMax = Math.max(
    ...aiSolved,
    ...humanHandoff,
    ...leadsCaptured,
    ...(showUnconverted ? unconvSeries : [0]),
    4,
  );
  const maxVal = Math.ceil((rawMax * 1.2) / 4) * 4;

  const xAt = (i: number) =>
    labels.length === 1 ? padL + chartW / 2 : padL + (i / (labels.length - 1)) * chartW;
  const yAt = (v: number) => padT + chartH - (v / maxVal) * chartH;

  const aiPts = aiSolved.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');
  const huPts = humanHandoff.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');
  const ucPts = unconvSeries.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');
  const aiArea = `${xAt(0).toFixed(1)},${padT + chartH} ${aiPts} ${xAt(labels.length - 1).toFixed(1)},${padT + chartH}`;
  const barW = Math.min(18, Math.max(8, (chartW / labels.length) * 0.28));

  const handlePointHover = (e: React.MouseEvent, i: number) => {
    setHoverIdx(i);
    const ai = aiSolved[i] ?? 0;
    const hu = humanHandoff[i] ?? 0;
    const ld = leadsCaptured[i] ?? 0;
    const uc = unconvSeries[i] ?? 0;
    const tot = ai + hu;
    const rate = tot > 0 ? `${Math.round((ai / tot) * 100)}%` : '--';
    const engagedWindow = ld + uc;
    const unconvRate = engagedWindow > 0 ? `${Math.round((uc / engagedWindow) * 100)}%` : '--';
    const payload: TipPayload = {
      title: `统计窗口 · ${labels[i]}`,
      color: '#0F62FE',
      rows: [
        { label: 'AI 独立解决', value: `${ai} 条`, color: '#0F62FE' },
        { label: '人工接管协同', value: `${hu} 条`, color: '#F97316' },
        { label: '新增留资线索', value: `${ld} 条`, color: '#0E9F6E' },
        { label: '聊完未留资', value: `${uc} 条 (${unconvRate})`, color: '#E11D48' },
        { label: 'AI 解决率', value: rate },
      ],
    };
    showTip(e, payload);
  };

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="会话解决与留资趋势图"
      className="od-viz-svg"
      style={{ width: '100%', height: 224, overflow: 'visible' }}
      onMouseLeave={() => {
        setHoverIdx(null);
        hideTip();
      }}
    >
      <defs>
        <linearGradient id="odTrendAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0F62FE" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#0F62FE" stopOpacity="0.01" />
        </linearGradient>
      </defs>

      {[0, 0.25, 0.5, 0.75, 1].map((r) => {
        const y = padT + chartH * (1 - r);
        return (
          <g key={r}>
            <line
              x1={padL}
              y1={y}
              x2={W - padR}
              y2={y}
              stroke={r === 0 ? '#DCE2EC' : '#EEF1F5'}
              strokeWidth="1"
            />
            <text x={padL - 8} y={y + 3.5} textAnchor="end" fontSize="10.5" fill="#9AA3B2" className="num">
              {Math.round(maxVal * r)}
            </text>
          </g>
        );
      })}

      {/* Lead capture subtle bars */}
      {leadsCaptured.map((v, i) => {
        const h = Math.max(0, (v / maxVal) * chartH);
        const y = padT + chartH - h;
        return (
          <rect
            key={`lead-bar-${i}`}
            x={xAt(i) - barW / 2}
            y={y}
            width={barW}
            height={h}
            rx="3"
            fill="#0E9F6E"
            fillOpacity={hoverIdx === i ? 0.55 : 0.26}
            style={{ transition: 'fill-opacity 140ms ease' }}
          />
        );
      })}

      <polygon points={aiArea} fill="url(#odTrendAreaGrad)" />
      <polyline
        points={aiPts}
        fill="none"
        stroke="#0F62FE"
        strokeWidth="2.4"
        strokeLinejoin="round"
        strokeLinecap="round"
        pathLength={1}
        className="od-anim-draw"
      />
      <polyline
        points={huPts}
        fill="none"
        stroke="#F97316"
        strokeWidth="2"
        strokeDasharray="4 3"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {showUnconverted && (
        <polyline
          points={ucPts}
          fill="none"
          stroke="#E11D48"
          strokeWidth="2"
          strokeDasharray="2.5 2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}

      {/* Hover crosshair */}
      {hoverIdx !== null && (
        <line
          x1={xAt(hoverIdx)}
          y1={padT}
          x2={xAt(hoverIdx)}
          y2={padT + chartH}
          stroke="#94A3B8"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
      )}

      {/* Data markers */}
      {aiSolved.map((v, i) => (
        <circle
          key={`a-${i}`}
          cx={xAt(i)}
          cy={yAt(v)}
          r={hoverIdx === i ? 5 : 3.5}
          fill="#FFFFFF"
          stroke="#0F62FE"
          strokeWidth={hoverIdx === i ? 2.6 : 2}
          style={{ transition: 'r 120ms ease' }}
        />
      ))}
      {humanHandoff.map((v, i) => (
        <circle
          key={`h-${i}`}
          cx={xAt(i)}
          cy={yAt(v)}
          r={hoverIdx === i ? 4.5 : 3}
          fill="#FFFFFF"
          stroke="#F97316"
          strokeWidth={hoverIdx === i ? 2.4 : 1.8}
        />
      ))}
      {showUnconverted &&
        unconvSeries.map((v, i) => (
          <circle
            key={`u-${i}`}
            cx={xAt(i)}
            cy={yAt(v)}
            r={hoverIdx === i ? 4.5 : 3}
            fill="#FFFFFF"
            stroke="#E11D48"
            strokeWidth={hoverIdx === i ? 2.4 : 1.8}
          />
        ))}

      {/* X labels */}
      {labels.map((lb, i) => (
        <text
          key={`${lb}-${i}`}
          x={xAt(i)}
          y={H - 7}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight={hoverIdx === i ? 600 : 400}
          fill={hoverIdx === i ? '#16181D' : '#9AA3B2'}
        >
          {lb}
        </text>
      ))}

      {/* Invisible wide hit zones for effortless hover */}
      {labels.map((_, i) => {
        const stepW = labels.length > 1 ? chartW / (labels.length - 1) : chartW;
        const left = Math.max(padL, xAt(i) - stepW / 2);
        const right = Math.min(W - padR, xAt(i) + stepW / 2);
        return (
          <rect
            key={`hit-${i}`}
            x={left}
            y={padT}
            width={Math.max(14, right - left)}
            height={chartH}
            fill="transparent"
            style={{ cursor: 'crosshair' }}
            onMouseEnter={(e) => handlePointHover(e, i)}
            onMouseMove={(e) => moveTip(e)}
          />
        );
      })}
    </svg>
  );
}

/* ============================================================================
 * 5. LeadFunnelViz — Conversion Funnel with Stage Rates
 * ============================================================================ */
export interface FunnelStage {
  key: string;
  label: string;
  value: number;
  color: string;
  extraNote?: string;
}

export function LeadFunnelViz({ stages }: { stages: FunnelStage[] }) {
  const { showTip, moveTip, hideTip } = useChartTip();
  const topVal = Math.max(1, ...stages.map((s) => s.value));

  return (
    <div className="od-funnel-list" role="img" aria-label="线索转化漏斗图">
      {stages.map((stage, idx) => {
        const prev = idx > 0 ? stages[idx - 1].value : null;
        const stepRate =
          prev !== null && prev > 0
            ? `${Math.min(100, Math.round((stage.value / prev) * 100))}%`
            : idx === 0
              ? '100%'
              : '--';
        const widthPct = stage.value > 0 ? Math.max(14, Math.min(100, Math.round((stage.value / topVal) * 100))) : 8;
        const payload: TipPayload = {
          title: `漏斗阶段 · ${stage.label}`,
          color: stage.color,
          rows: [
            { label: '当前量级', value: `${stage.value}` },
            { label: '较上阶转化', value: stepRate },
            { label: '占顶层比例', value: `${Math.min(100, Math.round((stage.value / topVal) * 100))}%` },
            ...(stage.extraNote ? [{ label: '补充说明', value: stage.extraNote }] : []),
          ],
        };
        return (
          <div
            key={stage.key}
            className="od-funnel-row"
            onMouseEnter={(e) => showTip(e, payload)}
            onMouseMove={(e) => moveTip(e, payload)}
            onMouseLeave={hideTip}
          >
            <div className="od-funnel-meta">
              <span className="od-funnel-label">{stage.label}</span>
              <span className="od-funnel-val num">
                <strong>{stage.value}</strong>
                {idx > 0 && <em className="od-funnel-rate">{stepRate}</em>}
              </span>
            </div>
            <div className="od-funnel-track">
              <div
                className="od-funnel-bar"
                style={{
                  width: `${widthPct}%`,
                  background: stage.color,
                  opacity: stage.value > 0 ? 1 : 0.25,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ============================================================================
 * 6. Stacked100Bar — Crisp 100% Segmented Composition Bar
 * ============================================================================ */
export interface StackedSegment {
  key: string;
  label: string;
  value: number;
  color: string;
  extra?: string;
}

export function Stacked100Bar({
  title,
  segments,
  unit = '条',
}: {
  title?: string;
  segments: StackedSegment[];
  unit?: string;
}) {
  const { showTip, moveTip, hideTip } = useChartTip();
  const total = segments.reduce((s, d) => s + d.value, 0);

  return (
    <div className="od-stacked-wrap">
      {title && (
        <div className="od-stacked-head">
          <span>{title}</span>
          <span className="num" style={{ color: 'var(--color-faint)' }}>
            共 {total} {unit}
          </span>
        </div>
      )}
      <div className="od-stacked-track" role="img" aria-label={title || '百分比堆叠条'}>
        {total > 0 ? (
          segments
            .filter((s) => s.value > 0)
            .map((seg) => {
              const pct = (seg.value / total) * 100;
              const payload: TipPayload = {
                title: seg.label,
                color: seg.color,
                rows: [
                  { label: '数量', value: `${seg.value} ${unit}` },
                  { label: '占比', value: `${pct.toFixed(1)}%` },
                  ...(seg.extra ? [{ label: '补充', value: seg.extra }] : []),
                ],
              };
              return (
                <div
                  key={seg.key}
                  className="od-stacked-seg"
                  style={{ width: `${Math.max(pct, 4)}%`, background: seg.color }}
                  onMouseEnter={(e) => showTip(e, payload)}
                  onMouseMove={(e) => moveTip(e, payload)}
                  onMouseLeave={hideTip}
                />
              );
            })
        ) : (
          <div className="od-stacked-empty" />
        )}
      </div>
      <div className="od-inline-legend compact">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <span key={seg.key} className="od-legend-item">
              <i className="od-legend-dot" style={{ background: seg.color }} />
              <span>{seg.label}</span>
              <strong className="num">
                {seg.value}
                <small style={{ color: 'var(--color-faint)', fontWeight: 500, marginLeft: 3 }}>
                  ({pct}%)
                </small>
              </strong>
            </span>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
 * 7. QaRadarSvg — 5-Axis Capability Radar with Benchmark Polygon
 * ============================================================================ */
export function QaRadarSvg({
  dimensions,
  benchmark = 80,
}: {
  dimensions: Array<{ key: string; label: string; value: number | null }>;
  benchmark?: number;
}) {
  const { showTip, moveTip, hideTip } = useChartTip();
  const [hovered, setHovered] = useState<string | null>(null);
  const cx = 160;
  const cy = 128;
  const maxR = 70;
  const n = Math.max(3, dimensions.length);

  const pt = (idx: number, val: number) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / n;
    const r = (Math.max(0, Math.min(100, val)) / 100) * maxR;
    return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
  };

  const labelPt = (idx: number) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / n;
    const r = maxR + 24;
    const x = cx + r * Math.cos(angle);
    const rawY = cy + r * Math.sin(angle);
    const y = rawY > cy + 30 ? rawY + 6 : rawY < cy - 30 ? rawY - 4 : rawY + 3;
    return { x, y };
  };

  const polyStr = (vals: number[]) =>
    vals
      .map((v, i) => {
        const p = pt(i, v);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ');

  const levels = [25, 50, 75, 100];
  const benchPoly = polyStr(dimensions.map(() => benchmark));
  const hasAnyData = dimensions.some((d) => d.value !== null);
  const dataPoly = polyStr(dimensions.map((d) => d.value ?? 0));

  return (
    <svg
      viewBox="0 0 320 252"
      role="img"
      aria-label="AI 质检五维雷达图"
      className="od-viz-svg"
      style={{ width: '100%', maxWidth: 320, height: 232, margin: '0 auto', display: 'block' }}
    >
      {levels.map((lv) => (
        <polygon
          key={lv}
          points={polyStr(dimensions.map(() => lv))}
          fill="none"
          stroke="#E9ECF1"
          strokeWidth="1"
        />
      ))}
      {dimensions.map((d, i) => {
        const outer = pt(i, 100);
        return (
          <line
            key={`axis-${d.key}`}
            x1={cx}
            y1={cy}
            x2={outer.x}
            y2={outer.y}
            stroke="#E9ECF1"
            strokeWidth="1"
          />
        );
      })}

      {/* Benchmark dashed polygon */}
      <polygon
        points={benchPoly}
        fill="none"
        stroke="#F97316"
        strokeWidth="1.5"
        strokeDasharray="4 3"
        strokeOpacity="0.8"
      />

      {/* Data polygon */}
      {hasAnyData && (
        <polygon
          points={dataPoly}
          fill="#0F62FE"
          fillOpacity="0.14"
          stroke="#0F62FE"
          strokeWidth="2.2"
          strokeLinejoin="round"
          className="od-anim-fade"
        />
      )}

      {/* Vertices & labels */}
      {dimensions.map((d, i) => {
        const hasVal = d.value !== null;
        const p = pt(i, d.value ?? 0);
        const lp = labelPt(i);
        const diff = hasVal ? d.value! - benchmark : null;
        const isHover = hovered === d.key;
        const payload: TipPayload = {
          title: d.label,
          color: hasVal ? '#0F62FE' : '#9AA3B2',
          rows: [
            { label: '当前得分', value: hasVal ? `${d.value} 分` : '待质检评估', color: '#0F62FE' },
            { label: '目标基线', value: `${benchmark} 分`, color: '#F97316' },
            {
              label: '较基线差值',
              value: diff !== null ? `${diff >= 0 ? '+' : ''}${diff} 分` : '--',
            },
          ],
        };
        return (
          <g
            key={d.key}
            style={{ cursor: 'pointer' }}
            onMouseEnter={(e) => {
              setHovered(d.key);
              showTip(e, payload);
            }}
            onMouseMove={(e) => moveTip(e, payload)}
            onMouseLeave={() => {
              setHovered(null);
              hideTip();
            }}
          >
            {hasVal && (
              <circle
                cx={p.x}
                cy={p.y}
                r={isHover ? 6 : 4}
                fill="#FFFFFF"
                stroke="#0F62FE"
                strokeWidth={isHover ? 2.8 : 2.2}
              />
            )}
            <circle cx={p.x} cy={p.y} r="14" fill="transparent" />
            <text
              x={lp.x}
              y={lp.y}
              textAnchor={lp.x < cx - 12 ? 'end' : lp.x > cx + 12 ? 'start' : 'middle'}
              fontSize="11.5"
              fontWeight={isHover ? 700 : 500}
              fill={isHover ? '#0F62FE' : '#4B5563'}
            >
              {d.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/* ============================================================================
 * 8. WaffleGridSvg — 10x10 100-Cell Readiness Matrix (Liekan Style)
 * ============================================================================ */
export function WaffleGridSvg({
  pct,
  primaryColor = '#0F62FE',
  label,
  subLabel,
}: {
  pct: number;
  primaryColor?: string;
  label: string;
  subLabel: string;
}) {
  const { showTip, moveTip, hideTip } = useChartTip();
  const filled = Math.max(0, Math.min(100, Math.round(pct)));
  const cells = Array.from({ length: 100 }, (_, i) => i < filled);

  const payload: TipPayload = {
    title: label,
    color: primaryColor,
    rows: [
      { label: '已就绪占比', value: `${filled}%（${filled} / 100 格）`, color: primaryColor },
      { label: '待补齐占比', value: `${100 - filled}%`, color: '#E2E8F0' },
      { label: '指标说明', value: subLabel },
    ],
  };

  return (
    <div
      className="od-waffle-card"
      onMouseEnter={(e) => showTip(e, payload)}
      onMouseMove={(e) => moveTip(e, payload)}
      onMouseLeave={hideTip}
    >
      <div className="od-waffle-grid" role="img" aria-label={`100格华夫图 ${filled}%`}>
        {cells.map((isOn, idx) => (
          <span
            key={idx}
            className={`od-waffle-cell ${isOn ? 'is-on' : ''}`}
            style={{
              background: isOn ? primaryColor : '#EDF1F7',
              opacity: isOn ? (idx < filled * 0.7 ? 0.95 : 0.72) : 1,
            }}
          />
        ))}
      </div>
      <div className="od-waffle-meta">
        <div className="od-waffle-pct num" style={{ color: primaryColor }}>
          {filled}%
        </div>
        <div className="od-waffle-label">{label}</div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 9. ActivityHeatmapSvg — 7-Day x 6 Time-Slot Activity Heatmap Matrix
 * ============================================================================ */
export function ActivityHeatmapSvg({
  slotLabels,
  maxValue,
  rows,
}: {
  slotLabels: string[];
  maxValue: number;
  rows: Array<{
    dayLabel: string;
    cells: Array<{ slot: string; messages: number; conversations: number; total: number }>;
  }>;
}) {
  const { showTip, moveTip, hideTip } = useChartTip();
  const denom = Math.max(1, maxValue);

  const cellBg = (val: number) => {
    if (val <= 0) return '#F2F5FA';
    const ratio = val / denom;
    if (ratio >= 0.8) return '#0F62FE';
    if (ratio >= 0.55) return '#3B82F6';
    if (ratio >= 0.3) return '#7AA7FF';
    return '#C7D8FF';
  };

  const cellText = (val: number) => {
    if (val <= 0) return '#B5BECE';
    const ratio = val / denom;
    return ratio >= 0.55 ? '#FFFFFF' : '#1E3A8A';
  };

  return (
    <div className="od-heatmap-wrap" role="img" aria-label="近7日时段活跃热力矩阵">
      <div className="od-heatmap-header">
        <span className="od-heatmap-corner">日期 / 时段</span>
        {slotLabels.map((s) => (
          <span key={s} className="od-heatmap-col-label num">
            {s}
          </span>
        ))}
      </div>
      <div className="od-heatmap-body">
        {rows.map((row) => (
          <div key={row.dayLabel} className="od-heatmap-row">
            <span className="od-heatmap-day num">{row.dayLabel}</span>
            {row.cells.map((cell) => {
              const payload: TipPayload = {
                title: `${row.dayLabel} · ${cell.slot} 时段`,
                color: '#0F62FE',
                rows: [
                  { label: '活跃指数', value: `${cell.total}` },
                  { label: '消息交互', value: `${cell.messages} 条`, color: '#0F62FE' },
                  { label: '新建会话', value: `${cell.conversations} 条`, color: '#0E9F6E' },
                ],
              };
              return (
                <div
                  key={`${row.dayLabel}-${cell.slot}`}
                  className="od-heatmap-cell num"
                  style={{ background: cellBg(cell.total), color: cellText(cell.total) }}
                  onMouseEnter={(e) => showTip(e, payload)}
                  onMouseMove={(e) => moveTip(e, payload)}
                  onMouseLeave={hideTip}
                >
                  {cell.total > 0 ? cell.total : '·'}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="od-heatmap-scale">
        <span>低</span>
        <i style={{ background: '#F2F5FA' }} />
        <i style={{ background: '#C7D8FF' }} />
        <i style={{ background: '#7AA7FF' }} />
        <i style={{ background: '#3B82F6' }} />
        <i style={{ background: '#0F62FE' }} />
        <span>高（峰值 {maxValue}）</span>
      </div>
    </div>
  );
}

/* ============================================================================
 * 10. SiteGroupedBarSvg — Multi-Site Grouped Bar with Benchmark Reference Line
 * ============================================================================ */
export interface SiteMetricBar {
  id: string;
  name: string;
  aiRate: number | null;
  avgConfidencePct: number | null;
  qaAccuracy: number | null;
  liveConversations: number;
  leadsCount: number;
}

export function SiteGroupedBarSvg({
  sites,
  benchmark = 75,
}: {
  sites: SiteMetricBar[];
  benchmark?: number;
}) {
  const { showTip, moveTip, hideTip } = useChartTip();
  const [hoverSite, setHoverSite] = useState<string | null>(null);

  if (!sites.length) {
    return <div className="od-viz-empty">暂无接入站点数据</div>;
  }

  const shown = sites.slice(0, 6);
  const W = 310;
  const H = 196;
  const padL = 30;
  const padR = 10;
  const padT = 14;
  const padB = 30;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const yAt = (v: number) => padT + chartH - (Math.max(0, Math.min(100, v)) / 100) * chartH;
  const groupW = chartW / shown.length;
  const barW = shown.length === 1 ? 26 : shown.length === 2 ? 20 : Math.min(16, Math.max(9, groupW * 0.22));
  const gap = shown.length <= 2 ? 8 : 4;

  const seriesMeta = [
    { key: 'aiRate', label: 'AI 解决率', color: '#0F62FE' },
    { key: 'avgConfidencePct', label: '平均置信度', color: '#F97316' },
    { key: 'qaAccuracy', label: '质检准确度', color: '#0E9F6E' },
  ] as const;

  return (
    <div>
      <div className="od-inline-legend" style={{ marginBottom: 8 }}>
        {seriesMeta.map((s) => (
          <span key={s.key} className="od-legend-item">
            <i className="od-legend-dot" style={{ background: s.color }} />
            <span>{s.label}</span>
          </span>
        ))}
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="各站点多维效能分组柱状图"
        className="od-viz-svg"
        style={{ width: '100%', height: 196, overflow: 'visible' }}
      >
        {[0, 25, 50, 75, 100].map((v) => {
          const y = yAt(v);
          return (
            <g key={v}>
              <line
                x1={padL}
                y1={y}
                x2={W - padR}
                y2={y}
                stroke={v === 0 ? '#DCE2EC' : '#EEF1F5'}
                strokeWidth="1"
              />
              <text x={padL - 7} y={y + 3.5} textAnchor="end" fontSize="10.5" fill="#9AA3B2" className="num">
                {v}
              </text>
            </g>
          );
        })}

        {/* Benchmark line */}
        <line
          x1={padL}
          y1={yAt(benchmark)}
          x2={W - padR}
          y2={yAt(benchmark)}
          stroke="#64748B"
          strokeWidth="1"
          strokeDasharray="4 3"
        />
        <text x={W - padR} y={yAt(benchmark) - 5} textAnchor="end" fontSize="10" fill="#64748B">
          良好线 {benchmark}
        </text>

        {shown.map((site, idx) => {
          const centerX = padL + groupW * idx + groupW / 2;
          const totalBarsW = barW * 3 + gap * 2;
          const startX = centerX - totalBarsW / 2;
          const isDim = hoverSite !== null && hoverSite !== site.id;
          const vals = [site.aiRate, site.avgConfidencePct, site.qaAccuracy];
          const payload: TipPayload = {
            title: site.name,
            subtitle: `累计 ${site.liveConversations} 条会话 · ${site.leadsCount} 条有效线索`,
            color: '#0F62FE',
            rows: [
              {
                label: 'AI 解决率',
                value: site.aiRate !== null ? `${site.aiRate}%` : '暂无会话',
                color: '#0F62FE',
              },
              {
                label: '平均置信度',
                value: site.avgConfidencePct !== null ? `${site.avgConfidencePct}%` : '待采集',
                color: '#F97316',
              },
              {
                label: '质检准确度',
                value: site.qaAccuracy !== null ? `${site.qaAccuracy} 分` : '待质检',
                color: '#0E9F6E',
              },
            ],
          };
          return (
            <g
              key={site.id}
              style={{ opacity: isDim ? 0.35 : 1, transition: 'opacity 140ms ease', cursor: 'pointer' }}
              onMouseEnter={(e) => {
                setHoverSite(site.id);
                showTip(e, payload);
              }}
              onMouseMove={(e) => moveTip(e, payload)}
              onMouseLeave={() => {
                setHoverSite(null);
                hideTip();
              }}
            >
              {vals.map((val, si) => {
                const numeric = val ?? 0;
                const h = val !== null ? Math.max(3, (Math.min(100, numeric) / 100) * chartH) : 3;
                const x = startX + si * (barW + gap);
                const y = padT + chartH - h;
                return (
                  <rect
                    key={`${site.id}-${si}`}
                    x={x}
                    y={y}
                    width={barW}
                    height={h}
                    rx="3.5"
                    fill={seriesMeta[si].color}
                    fillOpacity={val !== null && numeric > 0 ? 0.92 : 0.16}
                    className="od-anim-bar"
                  />
                );
              })}
              <text
                x={centerX}
                y={H - 10}
                textAnchor="middle"
                fontSize="11"
                fill="#4B5563"
                fontWeight={hoverSite === site.id ? 600 : 500}
              >
                {site.name.length > 8 ? `${site.name.slice(0, 7)}…` : site.name}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
