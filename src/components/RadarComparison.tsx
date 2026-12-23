import React, { useState } from 'react';
import { RadarAxisPoint, Team } from '../types/football';

interface RadarComparisonProps {
  data: RadarAxisPoint[];
  teamA: Team;
  teamB: Team;
  adjustedMode: boolean;
}

export const RadarComparison: React.FC<RadarComparisonProps> = ({
  data,
  teamA,
  teamB,
  adjustedMode,
}) => {
  const [activeAxis, setActiveAxis] = useState<string | null>(null);

  const cx = 180;
  const cy = 152;
  const maxRadius = 104;
  const levels = [25, 50, 75, 100];
  const count = data.length;

  const getPoint = (index: number, valuePercent: number) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    const r = (valuePercent / 100) * maxRadius;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  const buildPolygon = (key: 'teamAScore' | 'teamBScore') =>
    data
      .map((item, idx) => {
        const pt = getPoint(idx, item[key]);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(' ');

  const selectedPoint = data.find((d) => d.key === activeAxis) ?? null;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between h-full">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-slate-100">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Profil tactique sur 6 axes
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {adjustedMode && teamA.division !== teamB.division
              ? 'Échelle normalisée P2-B / P4-D (sur 100)'
              : 'Performance brute sur 100 au sein de chaque championnat'}
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-700">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-3 h-0.5 bg-teal-700 inline-block" aria-hidden="true" />
            A · {teamA.shortName}
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-3 h-0.5 bg-blue-700 inline-block" aria-hidden="true" />
            B · {teamB.shortName}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-center py-3">
        <svg
          viewBox="0 0 360 304"
          className="w-full max-w-[360px] h-auto select-none"
          role="img"
          aria-label={`Radar comparatif entre ${teamA.name} et ${teamB.name}`}
        >
          {/* Concentric hexagonal grid */}
          {levels.map((lvl) => {
            const pts = data
              .map((_, i) => {
                const p = getPoint(i, lvl);
                return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <polygon
                key={lvl}
                points={pts}
                fill={lvl === 100 ? '#F8FAFC' : 'none'}
                stroke="#E2E8F0"
                strokeWidth="1"
              />
            );
          })}

          {/* Axis spokes */}
          {data.map((axis, i) => {
            const outer = getPoint(i, 100);
            const isActive = activeAxis === axis.key;
            return (
              <line
                key={axis.key}
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke={isActive ? '#94A3B8' : '#E2E8F0'}
                strokeWidth={isActive ? '1.5' : '1'}
              />
            );
          })}

          {/* Level scale labels along top spoke */}
          {[50, 100].map((lvl) => (
            <text
              key={lvl}
              x={cx + 4}
              y={cy - (lvl / 100) * maxRadius + 10}
              fontSize="9"
              fill="#94A3B8"
              fontFamily="IBM Plex Mono, monospace"
            >
              {lvl}
            </text>
          ))}

          {/* Team B Polygon */}
          <polygon
            points={buildPolygon('teamBScore')}
            fill="#1D4ED8"
            fillOpacity="0.16"
            stroke="#1D4ED8"
            strokeWidth="2"
            strokeLinejoin="round"
          />

          {/* Team A Polygon */}
          <polygon
            points={buildPolygon('teamAScore')}
            fill="#0F766E"
            fillOpacity="0.2"
            stroke="#0F766E"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />

          {/* Interactive Vertex Points & Labels */}
          {data.map((axis, i) => {
            const ptA = getPoint(i, axis.teamAScore);
            const ptB = getPoint(i, axis.teamBScore);
            const labelPt = getPoint(i, 122);
            const isActive = activeAxis === axis.key;

            return (
              <g
                key={axis.key}
                className="cursor-pointer"
                onMouseEnter={() => setActiveAxis(axis.key)}
                onMouseLeave={() => setActiveAxis(null)}
                onClick={() => setActiveAxis(isActive ? null : axis.key)}
              >
                <circle
                  cx={ptB.x}
                  cy={ptB.y}
                  r={isActive ? 5 : 3.5}
                  fill="#1D4ED8"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
                <circle
                  cx={ptA.x}
                  cy={ptA.y}
                  r={isActive ? 5 : 3.5}
                  fill="#0F766E"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
                <text
                  x={labelPt.x}
                  y={labelPt.y}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize="11.5"
                  fontWeight={isActive ? '700' : '600'}
                  fill={isActive ? '#0F172A' : '#475569'}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  {axis.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Compact Axis Readout Bar */}
      <div className="pt-3 border-t border-slate-100">
        {selectedPoint ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-900">{selectedPoint.label}</span>
            <div className="flex items-center gap-4 font-mono tabular-nums">
              <span className="text-teal-800">
                A: {selectedPoint.teamADisplay} ({selectedPoint.teamAScore}/100)
              </span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="text-blue-800">
                B: {selectedPoint.teamBDisplay} ({selectedPoint.teamBScore}/100)
              </span>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
            {data.map((axis) => (
              <button
                key={axis.key}
                type="button"
                onClick={() => setActiveAxis(axis.key)}
                className="py-1 px-1 rounded hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <div className="text-[11px] text-slate-500 truncate">{axis.label}</div>
                <div className="text-xs font-mono tabular-nums mt-0.5">
                  <span className="text-teal-700 font-semibold">{axis.teamAScore}</span>
                  <span className="text-slate-300 mx-0.5">/</span>
                  <span className="text-blue-700 font-semibold">{axis.teamBScore}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
