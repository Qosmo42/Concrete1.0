import type { GridPattern } from '../types';

export function isCircleGrid(grid: GridPattern): boolean {
  return grid.shape === 'circle';
}

type CircleSettings = Pick<GridPattern, 'height' | 'circleBase' | 'circleIncrease'>;

export function getCircleRoundSize(grid: CircleSettings, round: number): number {
  const base = typeof grid.circleBase === 'number' && Number.isFinite(grid.circleBase)
    ? Math.max(3, Math.round(grid.circleBase))
    : 6;
  const increase = typeof grid.circleIncrease === 'number' && Number.isFinite(grid.circleIncrease)
    ? Math.max(0, Math.round(grid.circleIncrease))
    : 0;
  const safeRound = Number.isFinite(round) ? Math.max(0, Math.round(round)) : 0;
  return Math.max(3, base + increase * safeRound);
}

export function getCircleMaxSize(grid: CircleSettings): number {
  return getCircleRoundSize(grid, Math.max(0, grid.height - 1));
}

export function getCircleTotalCells(grid: CircleSettings): number {
  return Array.from({ length: Math.max(0, grid.height) }, (_, round) => getCircleRoundSize(grid, round))
    .reduce((total, size) => total + size, 0);
}
