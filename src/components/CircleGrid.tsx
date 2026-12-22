import type { PointerEvent } from 'react';
import type { GridPattern } from '../types';
import { getStitch } from '../data/stitches';
import { getCircleRoundSize } from '../lib/circleGrid';

const TAU = Math.PI * 2;

interface Point {
  x: number;
  y: number;
}

function point(center: number, radius: number, angle: number): Point {
  return {
    x: center + Math.cos(angle) * radius,
    y: center + Math.sin(angle) * radius,
  };
}

function sectorPath(center: number, inner: number, outer: number, start: number, end: number): string {
  const outerStart = point(center, outer, start);
  const outerEnd = point(center, outer, end);
  const innerEnd = point(center, inner, end);
  const innerStart = point(center, inner, start);
  const largeArc = end - start > Math.PI ? 1 : 0;
  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outer} ${outer} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${inner} ${inner} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y}`,
    'Z',
  ].join(' ');
}

function textColor(background: string): string {
  const hex = background.replace('#', '');
  if (hex.length !== 6) return '#302633';
  const red = parseInt(hex.slice(0, 2), 16);
  const green = parseInt(hex.slice(2, 4), 16);
  const blue = parseInt(hex.slice(4, 6), 16);
  const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
  return luminance < 0.48 ? '#ffffff' : '#302633';
}

interface CircleGridProps {
  grid: GridPattern;
  cellSize: number;
  showSymbols: boolean;
  onCellDown: (stitch: number, round: number) => void;
  onCellEnter: (stitch: number, round: number) => void;
  onCellContextMenu: (stitch: number, round: number) => void;
  readOnly?: boolean;
  centerTitle?: string;
  centerSubtitle?: string;
}

export function CircleGrid({ grid, cellSize, showSymbols, onCellDown, onCellEnter, onCellContextMenu, readOnly = false, centerTitle, centerSubtitle = 'CENTRE' }: CircleGridProps) {
  const ringWidth = Math.max(16, cellSize);
  const ringGap = Math.max(2, ringWidth * 0.08);
  const firstRadius = ringWidth * 1.25;
  const maxRadius = firstRadius + grid.height * ringWidth;
  const size = Math.ceil((maxRadius + ringWidth) * 2);
  const center = size / 2;

  function handleDown(event: PointerEvent<SVGGElement>, stitch: number, round: number) {
    if (event.button !== 0) return;
    event.preventDefault();
    onCellDown(stitch, round);
  }

  return (
    <svg
      className={`circle-grid ${readOnly ? 'read-only' : ''}`}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="grid"
      aria-label={`Grille circulaire ${grid.name}. ${grid.height} tours, du centre vers l’extérieur.`}
      onContextMenu={readOnly ? undefined : (event) => event.preventDefault()}
    >
      <text x={center} y={center - 4} textAnchor="middle" className="circle-grid-center-title">{centerTitle ?? `${grid.height} tours`}</text>
      <text x={center} y={center + 11} textAnchor="middle" className="circle-grid-center-subtitle">{centerSubtitle}</text>
      {Array.from({ length: grid.height }, (_, round) => {
        const count = getCircleRoundSize(grid, round);
        const inner = firstRadius + round * ringWidth + ringGap / 2;
        const outer = firstRadius + (round + 1) * ringWidth - ringGap / 2;
        const angleStep = TAU / count;
        const angleGap = Math.min(0.035, angleStep * 0.1);

        return Array.from({ length: count }, (_, stitch) => {
          const start = -Math.PI / 2 + stitch * angleStep + angleGap / 2;
          const end = -Math.PI / 2 + (stitch + 1) * angleStep - angleGap / 2;
          const middle = (start + end) / 2;
          const labelPoint = point(center, (inner + outer) / 2, middle);
          const key = `${stitch}-${round}`;
          const cell = grid.cells[key];
          const stitchData = cell ? getStitch(cell.stitchId) : null;
          const label = `Tour ${round + 1}, maille ${stitch + 1} sur ${count} : ${stitchData?.name ?? 'case vide'}`;

          return (
            <g
              key={key}
              className={`circle-grid-cell ${cell ? 'filled' : ''}`}
              role="gridcell"
              aria-label={label}
              tabIndex={-1}
              data-round={round}
              data-stitch={stitch}
              onPointerDown={readOnly ? undefined : (event) => handleDown(event, stitch, round)}
              onPointerEnter={readOnly ? undefined : () => onCellEnter(stitch, round)}
              onContextMenu={readOnly ? undefined : (event) => {
                event.preventDefault();
                onCellContextMenu(stitch, round);
              }}
            >
              <title>{label}</title>
              <path
                d={sectorPath(center, inner, outer, start, end)}
                fill={cell?.color ?? '#ffffff'}
                stroke="#d8cfdb"
                strokeWidth={0.8}
              />
              {cell && showSymbols && (
                <text
                  x={labelPoint.x}
                  y={labelPoint.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={textColor(cell.color)}
                  fontSize={Math.max(8, Math.min(16, ringWidth * 0.55))}
                  pointerEvents="none"
                >
                  {stitchData?.symbol}
                </text>
              )}
            </g>
          );
        });
      })}
    </svg>
  );
}
