import { useId } from 'react';
import { PIG_STATS, WORLD_2D, type LevelDef, type ThemeId } from '../game/types';

const PREVIEW_PALETTES: Record<
  ThemeId,
  { skyTop: string; skyBot: string; sun: string; mtn: string; hill: string; grass: string; dirt: string }
> = {
  meadow: {
    skyTop: '#248ae8',
    skyBot: '#cceeff',
    sun: '#fff5b8',
    mtn: '#6b94ad',
    hill: '#5fa835',
    grass: '#71c636',
    dirt: '#8c5830',
  },
  canyon: {
    skyTop: '#4c5ba0',
    skyBot: '#ffd29d',
    sun: '#ffe082',
    mtn: '#994e3a',
    hill: '#c8723d',
    grass: '#d7934c',
    dirt: '#7c3f21',
  },
  alpine: {
    skyTop: '#1f4f88',
    skyBot: '#d8eeff',
    sun: '#fffbe0',
    mtn: '#516e8a',
    hill: '#3d744d',
    grass: '#5ca86a',
    dirt: '#64564a',
  },
};

const BLOCK_FILL: Record<string, { fill: string; stroke: string }> = {
  wood: { fill: '#c9843e', stroke: '#5c3412' },
  glass: { fill: '#7dd3fc', stroke: '#0284c7' },
  stone: { fill: '#94a3b8', stroke: '#334155' },
  tnt: { fill: '#dc2626', stroke: '#1f2937' },
  barrel: { fill: '#b91c1c', stroke: '#1f2937' },
};

interface LevelPreviewSvgProps {
  level: LevelDef;
  locked?: boolean;
  className?: string;
}

export function LevelPreviewSvg({
  level,
  locked = false,
  className = 'h-24 w-full',
}: LevelPreviewSvgProps) {
  const pal = PREVIEW_PALETTES[level.theme];
  const gY = WORLD_2D.GROUND_Y;
  const uid = useId().replace(/:/g, '');
  const gradId = `lvl-sky-${level.id}-${uid}`;

  return (
    <svg
      viewBox="680 120 760 550"
      preserveAspectRatio="xMidYMax slice"
      className={`${className} ${locked ? 'grayscale opacity-50' : ''}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={pal.skyTop} />
          <stop offset="100%" stopColor={pal.skyBot} />
        </linearGradient>
      </defs>

      {/* Sky */}
      <rect x="660" y="100" width="800" height="590" fill={`url(#${gradId})`} />

      {/* Sun */}
      <circle cx="1320" cy="220" r="46" fill={pal.sun} opacity="0.32" />
      <circle cx="1320" cy="220" r="26" fill={pal.sun} />

      {/* Clouds */}
      <g fill="#ffffff" opacity="0.72">
        <circle cx="810" cy="220" r="22" />
        <circle cx="838" cy="212" r="26" />
        <circle cx="868" cy="220" r="20" />
        <circle cx="1110" cy="192" r="18" />
        <circle cx="1132" cy="186" r="22" />
        <circle cx="1156" cy="192" r="16" />
      </g>

      {/* Distant mountains */}
      <polygon points="690,620 880,340 1070,620" fill={pal.mtn} opacity="0.58" />
      <polygon points="990,620 1200,300 1430,620" fill={pal.mtn} opacity="0.65" />

      {/* Rolling hill */}
      <path d="M 660 620 Q 920 500 1160 555 Q 1320 590 1460 520 L 1460 620 Z" fill={pal.hill} />

      {/* Ground */}
      <rect x="660" y={gY} width="800" height="90" fill={pal.dirt} />
      <rect x="660" y={gY - 4} width="800" height="14" fill={pal.grass} />

      {/* Floating islands, terraces, moving lifts & suspended decks */}
      {level.platforms?.map((plat, i) => {
        const left = plat.x - plat.w / 2;
        const bottom = plat.topY + plat.h;
        return (
          <g key={`plat-${i}`}>
            {plat.kind === 'suspended' ? (
              <>
                <line
                  x1={left + plat.w * 0.16}
                  y1={plat.anchorY ?? 120}
                  x2={left + plat.w * 0.16}
                  y2={plat.topY}
                  stroke="#334155"
                  strokeWidth="4"
                />
                <line
                  x1={left + plat.w * 0.84}
                  y1={plat.anchorY ?? 120}
                  x2={left + plat.w * 0.84}
                  y2={plat.topY}
                  stroke="#334155"
                  strokeWidth="4"
                />
                <rect
                  x={left}
                  y={plat.topY}
                  width={plat.w}
                  height={plat.h}
                  rx="4"
                  fill="#a16207"
                  stroke="#291a0d"
                  strokeWidth="4"
                />
              </>
            ) : plat.kind === 'moving' ? (
              <>
                <rect
                  x={left}
                  y={plat.topY}
                  width={plat.w}
                  height={plat.h}
                  rx="6"
                  fill="#475569"
                  stroke="#0f172a"
                  strokeWidth="4"
                />
                <rect
                  x={left + 6}
                  y={plat.topY + 4}
                  width={plat.w - 12}
                  height={7}
                  fill="#f59e0b"
                />
              </>
            ) : plat.kind === 'island' ? (
              <>
                <path
                  d={`M ${left} ${plat.topY + 4} L ${left + plat.w} ${plat.topY + 4} L ${left + plat.w - 10} ${bottom - 6} L ${plat.x} ${bottom + 14} L ${left + 10} ${bottom - 6} Z`}
                  fill={pal.dirt}
                  stroke="#3d2410"
                  strokeWidth="4"
                  strokeLinejoin="round"
                />
                <rect
                  x={left - 3}
                  y={plat.topY - 3}
                  width={plat.w + 6}
                  height={12}
                  rx="4"
                  fill={pal.grass}
                />
              </>
            ) : (
              <>
                <rect
                  x={left}
                  y={plat.topY}
                  width={plat.w}
                  height={plat.h}
                  rx="4"
                  fill={pal.dirt}
                  stroke="#3d2410"
                  strokeWidth="4"
                />
                <rect
                  x={left - 3}
                  y={plat.topY - 3}
                  width={plat.w + 6}
                  height={12}
                  rx="4"
                  fill={pal.grass}
                />
              </>
            )}
          </g>
        );
      })}

      {/* Special environmental obstacles */}
      {level.obstacles?.map((ob, i) =>
        ob.kind === 'bumper' ? (
          <g key={`obs-${i}`} transform={`translate(${ob.x} ${ob.y})`}>
            <circle r={ob.r ?? 24} fill="#ec4899" stroke="#ffffff" strokeWidth="5" />
            <circle r={(ob.r ?? 24) * 0.5} fill="none" stroke="#fef08a" strokeWidth="3" />
          </g>
        ) : (
          <rect
            key={`obs-${i}`}
            x={ob.x - (ob.w ?? 24) / 2}
            y={ob.y - (ob.h ?? 150) / 2}
            width={ob.w ?? 24}
            height={ob.h ?? 150}
            rx="4"
            fill="#64748b"
            stroke="#0f172a"
            strokeWidth="4"
          />
        ),
      )}

      {/* Actual blocks from level definition (including triangles & wedges) */}
      {level.blocks.map((blk, i) => {
        const style = BLOCK_FILL[blk.material] ?? BLOCK_FILL.wood;
        const deg = blk.angle ? (blk.angle * 180) / Math.PI : 0;
        const hw = blk.w / 2;
        const hh = blk.h / 2;
        const shape = blk.shape ?? 'rect';
        return (
          <g
            key={i}
            transform={`translate(${blk.x} ${blk.y})${deg ? ` rotate(${deg})` : ''}`}
          >
            {shape === 'triangle' ? (
              <polygon
                points={`${-hw},${hh} 0,${-hh} ${hw},${hh}`}
                fill={style.fill}
                stroke={style.stroke}
                strokeWidth="4"
                strokeLinejoin="round"
              />
            ) : shape === 'wedge_l' ? (
              <polygon
                points={`${-hw},${hh} ${-hw},${-hh} ${hw},${hh}`}
                fill={style.fill}
                stroke={style.stroke}
                strokeWidth="4"
                strokeLinejoin="round"
              />
            ) : shape === 'wedge_r' ? (
              <polygon
                points={`${-hw},${hh} ${hw},${-hh} ${hw},${hh}`}
                fill={style.fill}
                stroke={style.stroke}
                strokeWidth="4"
                strokeLinejoin="round"
              />
            ) : (
              <>
                <rect
                  x={-hw}
                  y={-hh}
                  width={blk.w}
                  height={blk.h}
                  rx="3"
                  fill={style.fill}
                  stroke={style.stroke}
                  strokeWidth="4"
                />
                {(blk.material === 'tnt' || blk.material === 'barrel') && (
                  <rect
                    x={-hw + 4}
                    y={-9}
                    width={blk.w - 8}
                    height={18}
                    fill={blk.material === 'barrel' ? '#facc15' : '#fef3c7'}
                  />
                )}
              </>
            )}
          </g>
        );
      })}

      {/* Actual pigs from level definition */}
      {level.pigs.map((pig, i) => {
        const r = PIG_STATS[pig.type].radius;
        return (
          <g key={i} transform={`translate(${pig.x} ${pig.y})`}>
            <circle
              cx="0"
              cy="0"
              r={r}
              fill={pig.type === 'king' ? '#4ade80' : '#7ae055'}
              stroke="#14532d"
              strokeWidth="4"
            />
            {pig.type === 'king' && (
              <path
                d={`M ${-r * 0.5} ${-r + 3} L ${-r * 0.65} ${-r - 16} L 0 ${-r - 10} L ${r * 0.65} ${-r - 16} L ${r * 0.5} ${-r + 3} Z`}
                fill="#facc15"
                stroke="#854d0e"
                strokeWidth="3"
              />
            )}
            {pig.type === 'guard' && (
              <path
                d={`M ${-r} -2 A ${r} ${r} 0 0 1 ${r} -2 Z`}
                fill="#64748b"
                stroke="#1e293b"
                strokeWidth="3"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
