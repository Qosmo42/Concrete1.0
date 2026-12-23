import React, { useMemo, useRef, useState } from 'react';
import { Download, FileCode2, Moon, Sun, Smartphone, Monitor } from 'lucide-react';
import {
  DerivedTeamMetrics,
  SimulationConfig,
  Team,
} from '../types/football';
import {
  buildRadarData,
  computePoissonPrediction,
} from '../utils/analytics';

interface InfographicViewProps {
  teamA: Team;
  teamB: Team;
  metricsA: DerivedTeamMetrics;
  metricsB: DerivedTeamMetrics;
  allTeams: Team[];
  adjustedMode: boolean;
  onToggleAdjustedMode: (adjusted: boolean) => void;
  simConfig: SimulationConfig;
  onNotify: (msg: string) => void;
}

type PosterFormat = 'portrait' | 'landscape';
type PosterTheme = 'light' | 'dark';

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.68;
}

function truncateLabel(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

export const InfographicView: React.FC<InfographicViewProps> = ({
  teamA,
  teamB,
  metricsA,
  metricsB,
  allTeams,
  adjustedMode,
  onToggleAdjustedMode,
  simConfig,
  onNotify,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [format, setFormat] = useState<PosterFormat>('portrait');
  const [theme, setTheme] = useState<PosterTheme>('light');
  const [customKicker, setCustomKicker] = useState<string>(
    'Championnat West-Vlaanderen · Saison 2025–2026'
  );
  const [isExporting, setIsExporting] = useState(false);

  const isCrossDivision = teamA.division !== teamB.division;

  const radarData = useMemo(
    () => buildRadarData(teamA, metricsA, teamB, metricsB, adjustedMode, simConfig.tierGapPercent),
    [teamA, metricsA, teamB, metricsB, adjustedMode, simConfig.tierGapPercent]
  );

  const prediction = useMemo(
    () =>
      computePoissonPrediction(teamA, teamB, allTeams, {
        ...simConfig,
        tierGapPercent: adjustedMode ? simConfig.tierGapPercent : 0,
      }),
    [teamA, teamB, allTeams, simConfig, adjustedMode]
  );

  const palette =
    theme === 'dark'
      ? {
          bg: '#0B1220',
          panel: '#131D31',
          panelSubtle: '#19263F',
          border: '#243451',
          textPrimary: '#F8FAFC',
          textSecondary: '#CBD5E1',
          textMuted: '#94A3B8',
          track: '#1E2D47',
          accentA: '#14B8A6',
          accentAFill: 'rgba(20, 184, 166, 0.24)',
          accentAText: '#5EEAD4',
          accentB: '#3B82F6',
          accentBFill: 'rgba(59, 130, 246, 0.24)',
          accentBText: '#93C5FD',
          drawBar: '#475569',
          drawText: '#E2E8F0',
        }
      : {
          bg: '#F8FAFC',
          panel: '#FFFFFF',
          panelSubtle: '#F1F5F9',
          border: '#E2E8F0',
          textPrimary: '#0F172A',
          textSecondary: '#334155',
          textMuted: '#64748B',
          track: '#E2E8F0',
          accentA: '#0F766E',
          accentAFill: 'rgba(15, 118, 110, 0.20)',
          accentAText: '#0F766E',
          accentB: '#1D4ED8',
          accentBFill: 'rgba(29, 78, 216, 0.18)',
          accentBText: '#1D4ED8',
          drawBar: '#CBD5E1',
          drawText: '#1E293B',
        };

  const powerA =
    adjustedMode && isCrossDivision ? metricsA.adjustedPowerIndex : metricsA.rawPowerIndex;
  const powerB =
    adjustedMode && isCrossDivision ? metricsB.adjustedPowerIndex : metricsB.rawPowerIndex;

  const bars = [
    {
      label: 'Victoires (%)',
      valA: metricsA.winRate,
      valB: metricsB.winRate,
      dispA: `${metricsA.winRate.toFixed(0)}%`,
      dispB: `${metricsB.winRate.toFixed(0)}%`,
      max: 100,
      lowerBetter: false,
    },
    {
      label: 'Buts marqués / match',
      valA: metricsA.goalsForPerGame,
      valB: metricsB.goalsForPerGame,
      dispA: metricsA.goalsForPerGame.toFixed(2),
      dispB: metricsB.goalsForPerGame.toFixed(2),
      max: Math.max(4.5, metricsA.goalsForPerGame, metricsB.goalsForPerGame),
      lowerBetter: false,
    },
    {
      label: 'Buts encaissés / match',
      valA: metricsA.goalsAgainstPerGame,
      valB: metricsB.goalsAgainstPerGame,
      dispA: metricsA.goalsAgainstPerGame.toFixed(2),
      dispB: metricsB.goalsAgainstPerGame.toFixed(2),
      max: Math.max(4.5, metricsA.goalsAgainstPerGame, metricsB.goalsAgainstPerGame),
      lowerBetter: true,
    },
    {
      label: 'Clean sheets (%)',
      valA: metricsA.cleanSheetRate,
      valB: metricsB.cleanSheetRate,
      dispA: `${metricsA.cleanSheetRate.toFixed(0)}%`,
      dispB: `${metricsB.cleanSheetRate.toFixed(0)}%`,
      max: 70,
      lowerBetter: false,
    },
    {
      label: 'Rendement domicile (PPM)',
      valA: metricsA.homePpg,
      valB: metricsB.homePpg,
      dispA: metricsA.homePpg.toFixed(2),
      dispB: metricsB.homePpg.toFixed(2),
      max: 3,
      lowerBetter: false,
    },
    {
      label: 'Rendement extérieur (PPM)',
      valA: metricsA.awayPpg,
      valB: metricsB.awayPpg,
      dispA: metricsA.awayPpg.toFixed(2),
      dispB: metricsB.awayPpg.toFixed(2),
      max: 3,
      lowerBetter: false,
    },
  ];

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    let source = serializer.serializeToString(svgRef.current);
    if (!source.includes('xmlns="http://www.w3.org/2000/svg"')) {
      source = source.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `infographie-${teamA.code.toLowerCase()}-vs-${teamB.code.toLowerCase()}-${format}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify('Infographie SVG téléchargée.');
  };

  const handleDownloadPng = () => {
    if (!svgRef.current) return;
    setIsExporting(true);
    const serializer = new XMLSerializer();
    let source = serializer.serializeToString(svgRef.current);
    if (!source.includes('xmlns="http://www.w3.org/2000/svg"')) {
      source = source.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const width = format === 'portrait' ? 900 : 1280;
    const height = format === 'portrait' ? 1125 : 720;
    const scale = 2;

    const svgBlob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.fillStyle = palette.bg;
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => {
          if (blob) {
            const pngUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = pngUrl;
            link.download = `infographie-${teamA.code.toLowerCase()}-vs-${teamB.code.toLowerCase()}-${format}.png`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(pngUrl);
            onNotify('Infographie PNG haute résolution téléchargée.');
          }
          setIsExporting(false);
        }, 'image/png');
      } else {
        setIsExporting(false);
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setIsExporting(false);
      onNotify("Impossible de générer l'image PNG. Utilisez l'export SVG.");
    };
    img.src = url;
  };

  // Shared SVG sub-renderer: Club Shield
  const renderShield = (team: Team, x: number, y: number, scale = 1, clipSuffix: string) => {
    if (team.logoDataUrl) {
      return (
        <g transform={`translate(${x}, ${y}) scale(${scale})`}>
          <image
            href={team.logoDataUrl}
            x="0"
            y="2"
            width="48"
            height="50"
            preserveAspectRatio="xMidYMid meet"
          />
        </g>
      );
    }
    const clipId = `info-shield-${team.id}-${clipSuffix}`;
    const textColor = isLightHex(team.primaryColor) ? '#0F172A' : '#FFFFFF';
    return (
      <g transform={`translate(${x}, ${y}) scale(${scale})`}>
        <defs>
          <clipPath id={clipId}>
            <path d="M24 3 L43 9 V26 C43 38.5 34.8 46.8 24 51 C13.2 46.8 5 38.5 5 26 V9 Z" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="0" width="48" height="54" fill={team.primaryColor} />
          <polygon points="0,0 48,0 48,18 0,28" fill={team.secondaryColor} opacity="0.24" />
          <rect x="0" y="13" width="48" height="4" fill={team.secondaryColor} opacity="0.92" />
        </g>
        <path
          d="M24 3 L43 9 V26 C43 38.5 34.8 46.8 24 51 C13.2 46.8 5 38.5 5 26 V9 Z"
          fill="none"
          stroke={theme === 'dark' ? '#FFFFFF' : '#0F172A'}
          strokeOpacity="0.24"
          strokeWidth="2"
        />
        <text
          x="24"
          y="34"
          textAnchor="middle"
          fill={textColor}
          fontFamily="Barlow Condensed, Arial Narrow, sans-serif"
          fontWeight="700"
          fontSize="14"
        >
          {team.code.slice(0, 3)}
        </text>
      </g>
    );
  };

  // Shared SVG sub-renderer: 6-axis Radar
  const renderMiniRadar = (cx: number, cy: number, radius: number) => {
    const count = radarData.length;
    const pt = (idx: number, pct: number) => {
      const ang = (Math.PI * 2 * idx) / count - Math.PI / 2;
      const r = (pct / 100) * radius;
      return { x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) };
    };
    const poly = (key: 'teamAScore' | 'teamBScore') =>
      radarData
        .map((d, i) => {
          const p = pt(i, d[key]);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(' ');

    return (
      <g>
        {[33, 66, 100].map((lvl) => (
          <polygon
            key={lvl}
            points={radarData
              .map((_, i) => {
                const p = pt(i, lvl);
                return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
              })
              .join(' ')}
            fill={lvl === 100 ? palette.panelSubtle : 'none'}
            stroke={palette.border}
            strokeWidth="1"
          />
        ))}
        {radarData.map((d, i) => {
          const outer = pt(i, 100);
          const lbl = pt(i, 124);
          return (
            <g key={d.key}>
              <line x1={cx} y1={cy} x2={outer.x} y2={outer.y} stroke={palette.border} strokeWidth="1" />
              <text
                x={lbl.x}
                y={lbl.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize="11"
                fontWeight="600"
                fill={palette.textSecondary}
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {d.label}
              </text>
            </g>
          );
        })}
        <polygon
          points={poly('teamBScore')}
          fill={palette.accentBFill}
          stroke={palette.accentB}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <polygon
          points={poly('teamAScore')}
          fill={palette.accentAFill}
          stroke={palette.accentA}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      </g>
    );
  };

  // Shared SVG sub-renderer: Form squares
  const renderFormRow = (form: Team['form'], startX: number, y: number) => (
    <g>
      {form.map((res, idx) => {
        const fill =
          res === 'V'
            ? theme === 'dark'
              ? '#065F46'
              : '#DCFCE7'
            : res === 'N'
            ? theme === 'dark'
              ? '#78350F'
              : '#FEF3C7'
            : theme === 'dark'
            ? '#7F1D1D'
            : '#FEE2E2';
        const txt =
          res === 'V'
            ? theme === 'dark'
              ? '#A7F3D0'
              : '#166534'
            : res === 'N'
            ? theme === 'dark'
              ? '#FDE68A'
              : '#92400E'
            : theme === 'dark'
            ? '#FECACA'
            : '#991B1B';
        return (
          <g key={idx} transform={`translate(${startX + idx * 28}, ${y})`}>
            <rect width="23" height="23" rx="4" fill={fill} />
            <text
              x="11.5"
              y="15.5"
              textAnchor="middle"
              fill={txt}
              fontSize="11"
              fontWeight="700"
              fontFamily="IBM Plex Mono, monospace"
            >
              {res}
            </text>
          </g>
        );
      })}
    </g>
  );

  // Shared SVG sub-renderer: Mirrored Comparison Bars
  const renderMirroredBars = (x: number, y: number, width: number, rowHeight: number) => {
    const center = x + width / 2;
    const halfBarWidth = width / 2 - 76;

    return (
      <g>
        {bars.map((bar, idx) => {
          const rowY = y + idx * rowHeight;
          const pctA = Math.min(1, Math.max(0.05, bar.valA / bar.max));
          const pctB = Math.min(1, Math.max(0.05, bar.valB / bar.max));
          const aWins = bar.lowerBetter ? bar.valA < bar.valB : bar.valA > bar.valB;
          const bWins = bar.lowerBetter ? bar.valB < bar.valA : bar.valB > bar.valA;
          const tied = Math.abs(bar.valA - bar.valB) < 0.01;

          const wA = halfBarWidth * pctA;
          const wB = halfBarWidth * pctB;

          return (
            <g key={bar.label} transform={`translate(0, ${rowY})`}>
              <text
                x={center}
                y={13}
                textAnchor="middle"
                fill={palette.textSecondary}
                fontSize="12"
                fontWeight="600"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {bar.label}
              </text>

              {/* Left Value */}
              <text
                x={x + 62}
                y={33}
                textAnchor="end"
                fill={!tied && aWins ? palette.accentAText : palette.textMuted}
                fontSize="13"
                fontWeight={!tied && aWins ? '700' : '500'}
                fontFamily="IBM Plex Mono, monospace"
              >
                {bar.dispA}
              </text>

              {/* Left Track + Fill */}
              <rect
                x={center - 6 - halfBarWidth}
                y={23}
                width={halfBarWidth}
                height="11"
                rx="3"
                fill={palette.track}
              />
              <rect
                x={center - 6 - wA}
                y={23}
                width={wA}
                height="11"
                rx="3"
                fill={palette.accentA}
                opacity={!tied && aWins ? 1 : 0.45}
              />

              {/* Right Track + Fill */}
              <rect
                x={center + 6}
                y={23}
                width={halfBarWidth}
                height="11"
                rx="3"
                fill={palette.track}
              />
              <rect
                x={center + 6}
                y={23}
                width={wB}
                height="11"
                rx="3"
                fill={palette.accentB}
                opacity={!tied && bWins ? 1 : 0.45}
              />

              {/* Right Value */}
              <text
                x={x + width - 62}
                y={33}
                textAnchor="start"
                fill={!tied && bWins ? palette.accentBText : palette.textMuted}
                fontSize="13"
                fontWeight={!tied && bWins ? '700' : '500'}
                fontFamily="IBM Plex Mono, monospace"
              >
                {bar.dispB}
              </text>
            </g>
          );
        })}
      </g>
    );
  };

  return (
    <div className="space-y-6">
      {/* Studio Controls Toolbar */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Infographie comparative prête à partager
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Personnalisez le format, le thème et le sous-titre puis exportez en PNG haute définition ou SVG vectoriel.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Télécharger SVG</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isExporting ? 'Exportation…' : 'Télécharger PNG (HD)'}</span>
            </button>
          </div>
        </div>

        {/* Customization Controls */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-4 items-end">
          {/* Format Toggle */}
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Format de l&apos;affiche
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setFormat('portrait')}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  format === 'portrait'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                <span>4:5 Portrait</span>
              </button>
              <button
                type="button"
                onClick={() => setFormat('landscape')}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  format === 'landscape'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                <span>16:9 Large</span>
              </button>
            </div>
          </div>

          {/* Theme Toggle */}
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Style graphique
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  theme === 'light'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clair</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  theme === 'dark'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Soir de match</span>
              </button>
            </div>
          </div>

          {/* Mode Toggle */}
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Calibrage P2-B / P4-D
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => onToggleAdjustedMode(false)}
                className={`py-1.5 px-2 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  !adjustedMode
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Stats brutes
              </button>
              <button
                type="button"
                onClick={() => onToggleAdjustedMode(true)}
                className={`py-1.5 px-2 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  adjustedMode
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pondéré P2/P4
              </button>
            </div>
          </div>

          {/* Editable Subtitle */}
          <div className="md:col-span-3">
            <label
              htmlFor="infographic-kicker"
              className="block text-xs font-medium text-slate-600 mb-1.5"
            >
              Ligne d&apos;en-tête
            </label>
            <input
              id="infographic-kicker"
              type="text"
              value={customKicker}
              onChange={(e) => setCustomKicker(e.target.value)}
              maxLength={64}
              className="w-full h-9 px-3 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
            />
          </div>
        </div>
      </section>

      {/* Infographic Preview Canvas */}
      <section className="flex justify-center">
        <div
          className={`w-full border border-slate-200 rounded-lg overflow-hidden shadow-xs bg-slate-100/70 p-4 sm:p-6 flex justify-center ${
            format === 'portrait' ? 'max-w-[780px]' : 'max-w-[1160px]'
          }`}
        >
          {format === 'portrait' ? (
            /* ========================
               PORTRAIT 4:5 (900 x 1125)
               ======================== */
            <svg
              ref={svgRef}
              viewBox="0 0 900 1125"
              className="w-full h-auto rounded-md shadow-sm"
              role="img"
              aria-label={`Infographie comparative ${teamA.name} contre ${teamB.name}`}
            >
              <rect width="900" height="1125" fill={palette.bg} />

              {/* Top Editorial Masthead */}
              <text
                x="44"
                y="48"
                fill={palette.textMuted}
                fontSize="13"
                fontWeight="600"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {customKicker || 'Championnat West-Vlaanderen · Saison 2025–2026'}
              </text>
              <text
                x="856"
                y="48"
                textAnchor="end"
                fill={palette.textMuted}
                fontSize="12"
                fontWeight="600"
                fontFamily="IBM Plex Mono, monospace"
              >
                {adjustedMode && isCrossDivision ? 'MODE PONDÉRÉ P2 ↔ P4' : 'STATISTIQUES BRUTES'}
              </text>
              <line x1="44" y1="64" x2="856" y2="64" stroke={palette.border} strokeWidth="1" />

              {/* Hero Duel Banner */}
              <rect
                x="44"
                y="84"
                width="812"
                height="168"
                rx="10"
                fill={palette.panel}
                stroke={palette.border}
                strokeWidth="1"
              />

              {/* Team A Hero Block */}
              {renderShield(teamA, 70, 118, 1.55, 'pA')}
              <text
                x="162"
                y="124"
                fill={palette.accentAText}
                fontSize="12"
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
              >
                ÉQUIPE A · {teamA.division} · #{metricsA.rank}/{metricsA.totalInDivision}
              </text>
              <text
                x="162"
                y="162"
                fill={palette.textPrimary}
                fontSize="30"
                fontWeight="700"
                fontFamily="Barlow Condensed, Arial Narrow, sans-serif"
              >
                {truncateLabel(teamA.name, 22)}
              </text>
              <text
                x="162"
                y="188"
                fill={palette.textSecondary}
                fontSize="13"
                fontFamily="IBM Plex Mono, monospace"
              >
                {metricsA.points} pts en {teamA.played} J ({teamA.wins}V {teamA.draws}N {teamA.losses}D)
              </text>
              <text
                x="162"
                y="210"
                fill={palette.textMuted}
                fontSize="12"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {teamA.municipality} · Diff {metricsA.goalDiff > 0 ? `+${metricsA.goalDiff}` : metricsA.goalDiff}
              </text>

              {/* Center VS Divider */}
              <line x1="450" y1="108" x2="450" y2="228" stroke={palette.border} strokeWidth="1" />
              <rect
                x="426"
                y="148"
                width="48"
                height="36"
                rx="6"
                fill={palette.panelSubtle}
                stroke={palette.border}
                strokeWidth="1"
              />
              <text
                x="450"
                y="173"
                textAnchor="middle"
                fill={palette.textPrimary}
                fontSize="18"
                fontWeight="700"
                fontFamily="Barlow Condensed, Arial Narrow, sans-serif"
              >
                VS
              </text>

              {/* Team B Hero Block */}
              {renderShield(teamB, 756, 118, 1.55, 'pB')}
              <text
                x="738"
                y="124"
                textAnchor="end"
                fill={palette.accentBText}
                fontSize="12"
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
              >
                #{metricsB.rank}/{metricsB.totalInDivision} · {teamB.division} · ÉQUIPE B
              </text>
              <text
                x="738"
                y="162"
                textAnchor="end"
                fill={palette.textPrimary}
                fontSize="30"
                fontWeight="700"
                fontFamily="Barlow Condensed, Arial Narrow, sans-serif"
              >
                {truncateLabel(teamB.name, 22)}
              </text>
              <text
                x="738"
                y="188"
                textAnchor="end"
                fill={palette.textSecondary}
                fontSize="13"
                fontFamily="IBM Plex Mono, monospace"
              >
                {metricsB.points} pts en {teamB.played} J ({teamB.wins}V {teamB.draws}N {teamB.losses}D)
              </text>
              <text
                x="738"
                y="210"
                textAnchor="end"
                fill={palette.textMuted}
                fontSize="12"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                Diff {metricsB.goalDiff > 0 ? `+${metricsB.goalDiff}` : metricsB.goalDiff} · {teamB.municipality}
              </text>

              {/* 4 KPI Strip */}
              {[
                {
                  label: 'Points / match',
                  a: metricsA.ppg.toFixed(2),
                  b: metricsB.ppg.toFixed(2),
                },
                {
                  label: 'Attaque (buts/m)',
                  a: metricsA.goalsForPerGame.toFixed(2),
                  b: metricsB.goalsForPerGame.toFixed(2),
                },
                {
                  label: 'Défense (enc/m)',
                  a: metricsA.goalsAgainstPerGame.toFixed(2),
                  b: metricsB.goalsAgainstPerGame.toFixed(2),
                },
                {
                  label: adjustedMode && isCrossDivision ? 'Indice ajusté' : 'Indice rendement',
                  a: powerA.toFixed(1),
                  b: powerB.toFixed(1),
                },
              ].map((kpi, idx) => {
                const kx = 44 + idx * 207;
                return (
                  <g key={kpi.label}>
                    <rect
                      x={kx}
                      y="272"
                      width="191"
                      height="96"
                      rx="8"
                      fill={palette.panel}
                      stroke={palette.border}
                      strokeWidth="1"
                    />
                    <text
                      x={kx + 16}
                      y="298"
                      fill={palette.textMuted}
                      fontSize="11.5"
                      fontWeight="600"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      {kpi.label}
                    </text>
                    <text
                      x={kx + 16}
                      y="338"
                      fill={palette.accentAText}
                      fontSize="26"
                      fontWeight="700"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {kpi.a}
                    </text>
                    <text
                      x={kx + 175}
                      y="338"
                      textAnchor="end"
                      fill={palette.accentBText}
                      fontSize="26"
                      fontWeight="700"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {kpi.b}
                    </text>
                    <text
                      x={kx + 95}
                      y="335"
                      textAnchor="middle"
                      fill={palette.textMuted}
                      fontSize="11"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      /
                    </text>
                  </g>
                );
              })}

              {/* Mirrored Statistical Duel Section */}
              <rect
                x="44"
                y="388"
                width="812"
                height="326"
                rx="10"
                fill={palette.panel}
                stroke={palette.border}
                strokeWidth="1"
              />
              <text
                x="68"
                y="420"
                fill={palette.textPrimary}
                fontSize="17"
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                Face-à-face statistique
              </text>
              <text
                x="832"
                y="420"
                textAnchor="end"
                fill={palette.textMuted}
                fontSize="12"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {teamA.shortName} (gauche) · {teamB.shortName} (droite)
              </text>
              <line x1="68" y1="434" x2="832" y2="434" stroke={palette.border} strokeWidth="1" />
              {renderMirroredBars(68, 450, 764, 42)}

              {/* Bottom 2-Column Split: Left Radar | Right Poisson + Form */}
              <rect
                x="44"
                y="734"
                width="396"
                height="312"
                rx="10"
                fill={palette.panel}
                stroke={palette.border}
                strokeWidth="1"
              />
              <text
                x="68"
                y="766"
                fill={palette.textPrimary}
                fontSize="16"
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                Radar tactique (6 axes)
              </text>
              {renderMiniRadar(242, 906, 92)}

              {/* Right Column: Poisson Projection & Form */}
              <rect
                x="460"
                y="734"
                width="396"
                height="312"
                rx="10"
                fill={palette.panel}
                stroke={palette.border}
                strokeWidth="1"
              />
              <text
                x="484"
                y="766"
                fill={palette.textPrimary}
                fontSize="16"
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                Projection Poisson (1 · N · 2)
              </text>
              <text
                x="484"
                y="788"
                fill={palette.textMuted}
                fontSize="12"
                fontFamily="IBM Plex Mono, monospace"
              >
                Buts attendus : {prediction.expectedGoalsA.toFixed(2)} – {prediction.expectedGoalsB.toFixed(2)} xG
              </text>

              {/* Stacked 1-N-2 Bar */}
              {(() => {
                const bx = 484;
                const by = 806;
                const bw = 348;
                const wA = (prediction.winProbA / 100) * bw;
                const wD = (prediction.drawProb / 100) * bw;
                const wB = bw - wA - wD;
                return (
                  <g>
                    <rect x={bx} y={by} width={wA} height="30" rx="4" fill={palette.accentA} />
                    <rect x={bx + wA} y={by} width={wD} height="30" fill={palette.drawBar} />
                    <rect x={bx + wA + wD} y={by} width={wB} height="30" rx="4" fill={palette.accentB} />
                    <text
                      x={bx}
                      y={by + 50}
                      fill={palette.accentAText}
                      fontSize="13"
                      fontWeight="700"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      1 : {prediction.winProbA.toFixed(1)}%
                    </text>
                    <text
                      x={bx + bw / 2}
                      y={by + 50}
                      textAnchor="middle"
                      fill={palette.textSecondary}
                      fontSize="13"
                      fontWeight="700"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      N : {prediction.drawProb.toFixed(1)}%
                    </text>
                    <text
                      x={bx + bw}
                      y={by + 50}
                      textAnchor="end"
                      fill={palette.accentBText}
                      fontSize="13"
                      fontWeight="700"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      2 : {prediction.winProbB.toFixed(1)}%
                    </text>
                  </g>
                );
              })()}

              {/* Top Score & Over 2.5 */}
              <line x1="484" y1="876" x2="832" y2="876" stroke={palette.border} strokeWidth="1" />
              <text
                x="484"
                y="900"
                fill={palette.textMuted}
                fontSize="11.5"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                Score le + probable
              </text>
              <text
                x="484"
                y="922"
                fill={palette.textPrimary}
                fontSize="16"
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
              >
                {prediction.topScores[0].goalsA} – {prediction.topScores[0].goalsB} ({prediction.topScores[0].probability.toFixed(1)}%)
              </text>
              <text
                x="832"
                y="900"
                textAnchor="end"
                fill={palette.textMuted}
                fontSize="11.5"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                +2,5 buts / BTTS
              </text>
              <text
                x="832"
                y="922"
                textAnchor="end"
                fill={palette.textPrimary}
                fontSize="15"
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
              >
                {prediction.over25Prob.toFixed(0)}% / {prediction.bttsProb.toFixed(0)}%
              </text>

              {/* Recent 5-Match Form */}
              <line x1="484" y1="942" x2="832" y2="942" stroke={palette.border} strokeWidth="1" />
              <text
                x="484"
                y="964"
                fill={palette.textMuted}
                fontSize="11.5"
                fontWeight="600"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                Forme récente (5 derniers matchs)
              </text>
              <text
                x="484"
                y="991"
                fill={palette.accentAText}
                fontSize="12"
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {truncateLabel(teamA.shortName, 14)}
              </text>
              {renderFormRow(teamA.form, 690, 974)}

              <text
                x="484"
                y="1024"
                fill={palette.accentBText}
                fontSize="12"
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {truncateLabel(teamB.shortName, 14)}
              </text>
              {renderFormRow(teamB.form, 690, 1007)}

              {/* Clean Footer */}
              <line x1="44" y1="1070" x2="856" y2="1070" stroke={palette.border} strokeWidth="1" />
              <text
                x="44"
                y="1096"
                fill={palette.textMuted}
                fontSize="11.5"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                WestVlaanderen Scout · {teamA.stadium} / {teamB.stadium}
              </text>
              <text
                x="856"
                y="1096"
                textAnchor="end"
                fill={palette.textMuted}
                fontSize="11.5"
                fontFamily="IBM Plex Mono, monospace"
              >
                Voetbal Vlaanderen P2-B &amp; P4-D
              </text>
            </svg>
          ) : (
            /* ========================
               LANDSCAPE 16:9 (1280 x 720)
               ======================== */
            <svg
              ref={svgRef}
              viewBox="0 0 1280 720"
              className="w-full h-auto rounded-md shadow-sm"
              role="img"
              aria-label={`Infographie comparative large ${teamA.name} contre ${teamB.name}`}
            >
              <rect width="1280" height="720" fill={palette.bg} />

              {/* Masthead */}
              <text
                x="40"
                y="38"
                fill={palette.textMuted}
                fontSize="13"
                fontWeight="600"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {customKicker || 'Championnat West-Vlaanderen · Saison 2025–2026'}
              </text>
              <text
                x="1240"
                y="38"
                textAnchor="end"
                fill={palette.textMuted}
                fontSize="12"
                fontWeight="600"
                fontFamily="IBM Plex Mono, monospace"
              >
                {adjustedMode && isCrossDivision ? 'MODE PONDÉRÉ P2 ↔ P4' : 'STATISTIQUES BRUTES'}
              </text>
              <line x1="40" y1="52" x2="1240" y2="52" stroke={palette.border} strokeWidth="1" />

              {/* Top Banner */}
              <rect
                x="40"
                y="68"
                width="1200"
                height="126"
                rx="10"
                fill={palette.panel}
                stroke={palette.border}
                strokeWidth="1"
              />
              {renderShield(teamA, 66, 94, 1.35, 'lA')}
              <text
                x="148"
                y="102"
                fill={palette.accentAText}
                fontSize="12"
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
              >
                ÉQUIPE A · {teamA.division} · #{metricsA.rank}/{metricsA.totalInDivision} · {metricsA.ppg.toFixed(2)} PPM
              </text>
              <text
                x="148"
                y="140"
                fill={palette.textPrimary}
                fontSize="34"
                fontWeight="700"
                fontFamily="Barlow Condensed, Arial Narrow, sans-serif"
              >
                {truncateLabel(teamA.name, 26)}
              </text>
              <text
                x="148"
                y="166"
                fill={palette.textSecondary}
                fontSize="13"
                fontFamily="IBM Plex Mono, monospace"
              >
                {metricsA.points} pts ({teamA.wins}V {teamA.draws}N {teamA.losses}D) · {teamA.goalsFor} BP / {teamA.goalsAgainst} BC · Indice {powerA.toFixed(1)}
              </text>

              {/* Center VS + Poisson Headline */}
              <line x1="640" y1="86" x2="640" y2="176" stroke={palette.border} strokeWidth="1" />
              <rect
                x="612"
                y="112"
                width="56"
                height="38"
                rx="6"
                fill={palette.panelSubtle}
                stroke={palette.border}
                strokeWidth="1"
              />
              <text
                x="640"
                y="138"
                textAnchor="middle"
                fill={palette.textPrimary}
                fontSize="20"
                fontWeight="700"
                fontFamily="Barlow Condensed, Arial Narrow, sans-serif"
              >
                VS
              </text>

              {renderShield(teamB, 1148, 94, 1.35, 'lB')}
              <text
                x="1132"
                y="102"
                textAnchor="end"
                fill={palette.accentBText}
                fontSize="12"
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
              >
                {metricsB.ppg.toFixed(2)} PPM · #{metricsB.rank}/{metricsB.totalInDivision} · {teamB.division} · ÉQUIPE B
              </text>
              <text
                x="1132"
                y="140"
                textAnchor="end"
                fill={palette.textPrimary}
                fontSize="34"
                fontWeight="700"
                fontFamily="Barlow Condensed, Arial Narrow, sans-serif"
              >
                {truncateLabel(teamB.name, 26)}
              </text>
              <text
                x="1132"
                y="166"
                textAnchor="end"
                fill={palette.textSecondary}
                fontSize="13"
                fontFamily="IBM Plex Mono, monospace"
              >
                Indice {powerB.toFixed(1)} · {teamB.goalsFor} BP / {teamB.goalsAgainst} BC · {metricsB.points} pts ({teamB.wins}V {teamB.draws}N {teamB.losses}D)
              </text>

              {/* 3-Column Analytical Body */}
              {/* Col 1: Radar */}
              <rect
                x="40"
                y="214"
                width="340"
                height="444"
                rx="10"
                fill={palette.panel}
                stroke={palette.border}
                strokeWidth="1"
              />
              <text
                x="64"
                y="248"
                fill={palette.textPrimary}
                fontSize="16"
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                Profil tactique (6 axes)
              </text>
              {renderMiniRadar(210, 412, 96)}
              <line x1="64" y1="566" x2="356" y2="566" stroke={palette.border} strokeWidth="1" />
              <text
                x="64"
                y="594"
                fill={palette.accentAText}
                fontSize="12"
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {truncateLabel(teamA.shortName, 14)}
              </text>
              {renderFormRow(teamA.form, 214, 577)}
              <text
                x="64"
                y="630"
                fill={palette.accentBText}
                fontSize="12"
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {truncateLabel(teamB.shortName, 14)}
              </text>
              {renderFormRow(teamB.form, 214, 613)}

              {/* Col 2: Mirrored Bars */}
              <rect
                x="400"
                y="214"
                width="500"
                height="444"
                rx="10"
                fill={palette.panel}
                stroke={palette.border}
                strokeWidth="1"
              />
              <text
                x="424"
                y="248"
                fill={palette.textPrimary}
                fontSize="16"
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                Indicateurs clés comparés
              </text>
              <line x1="424" y1="264" x2="876" y2="264" stroke={palette.border} strokeWidth="1" />
              {renderMirroredBars(424, 286, 452, 58)}

              {/* Col 3: Poisson Projection */}
              <rect
                x="920"
                y="214"
                width="320"
                height="444"
                rx="10"
                fill={palette.panel}
                stroke={palette.border}
                strokeWidth="1"
              />
              <text
                x="944"
                y="248"
                fill={palette.textPrimary}
                fontSize="16"
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                Projection Poisson
              </text>
              <text
                x="944"
                y="272"
                fill={palette.textMuted}
                fontSize="12"
                fontFamily="IBM Plex Mono, monospace"
              >
                xG estimés : {prediction.expectedGoalsA.toFixed(2)} – {prediction.expectedGoalsB.toFixed(2)}
              </text>

              {/* Stacked 1-N-2 */}
              {(() => {
                const bx = 944;
                const by = 294;
                const bw = 272;
                const wA = (prediction.winProbA / 100) * bw;
                const wD = (prediction.drawProb / 100) * bw;
                const wB = bw - wA - wD;
                return (
                  <g>
                    <rect x={bx} y={by} width={wA} height="32" rx="4" fill={palette.accentA} />
                    <rect x={bx + wA} y={by} width={wD} height="32" fill={palette.drawBar} />
                    <rect x={bx + wA + wD} y={by} width={wB} height="32" rx="4" fill={palette.accentB} />
                  </g>
                );
              })()}

              {/* 1 - N - 2 Breakdown Rows */}
              {[
                { label: `Victoire ${teamA.shortName}`, val: `${prediction.winProbA.toFixed(1)}%`, color: palette.accentAText },
                { label: 'Match nul', val: `${prediction.drawProb.toFixed(1)}%`, color: palette.textSecondary },
                { label: `Victoire ${teamB.shortName}`, val: `${prediction.winProbB.toFixed(1)}%`, color: palette.accentBText },
              ].map((row, idx) => (
                <g key={row.label} transform={`translate(944, ${356 + idx * 32})`}>
                  <text
                    x="0"
                    y="0"
                    fill={palette.textSecondary}
                    fontSize="12.5"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {truncateLabel(row.label, 20)}
                  </text>
                  <text
                    x="272"
                    y="0"
                    textAnchor="end"
                    fill={row.color}
                    fontSize="14"
                    fontWeight="700"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {row.val}
                  </text>
                </g>
              ))}

              <line x1="944" y1="454" x2="1216" y2="454" stroke={palette.border} strokeWidth="1" />
              <text
                x="944"
                y="482"
                fill={palette.textPrimary}
                fontSize="13"
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                Scores les plus probables
              </text>
              {prediction.topScores.slice(0, 3).map((s, idx) => (
                <g key={`${s.goalsA}-${s.goalsB}`} transform={`translate(944, ${512 + idx * 28})`}>
                  <text
                    x="0"
                    y="0"
                    fill={palette.textPrimary}
                    fontSize="14"
                    fontWeight="700"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {s.goalsA} – {s.goalsB}
                  </text>
                  <text
                    x="272"
                    y="0"
                    textAnchor="end"
                    fill={palette.textSecondary}
                    fontSize="13"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {s.probability.toFixed(1)}%
                  </text>
                </g>
              ))}

              <line x1="944" y1="596" x2="1216" y2="596" stroke={palette.border} strokeWidth="1" />
              <text
                x="944"
                y="622"
                fill={palette.textMuted}
                fontSize="11.5"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                Plus de 2,5 buts : <tspan fill={palette.textPrimary} fontWeight="700" fontFamily="IBM Plex Mono, monospace">{prediction.over25Prob.toFixed(0)}%</tspan>
              </text>
              <text
                x="944"
                y="642"
                fill={palette.textMuted}
                fontSize="11.5"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                Les 2 marquent : <tspan fill={palette.textPrimary} fontWeight="700" fontFamily="IBM Plex Mono, monospace">{prediction.bttsProb.toFixed(0)}%</tspan>
              </text>

              {/* Footer */}
              <text
                x="40"
                y="694"
                fill={palette.textMuted}
                fontSize="11.5"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                WestVlaanderen Scout · {teamA.stadium} / {teamB.stadium}
              </text>
              <text
                x="1240"
                y="694"
                textAnchor="end"
                fill={palette.textMuted}
                fontSize="11.5"
                fontFamily="IBM Plex Mono, monospace"
              >
                Voetbal Vlaanderen · 2e Prov. B &amp; 4e Prov. D
              </text>
            </svg>
          )}
        </div>
      </section>
    </div>
  );
};
