import { getStitch } from '../data/stitches';
import type { GeneratedPattern, GridCell, GridPattern, GridShape, Stitch } from '../types';

export const LINEAR_CHART_PAGE_SIZE = 24;
export const CIRCLE_CHART_PAGE_SIZE = 8;

export interface PatternChartPageOptions {
  linearColumns?: number;
  linearRows?: number;
  circleRounds?: number;
}

export interface PatternChartPage {
  grid: GridPattern;
  page: number;
  pageCount: number;
  /** Bornes globales, indexées à partir de zéro ; endRow/endColumn sont exclus. */
  startRow: number;
  endRow: number;
  startColumn: number;
  endColumn: number;
}

export function getPatternShape(pattern: Pick<GeneratedPattern, 'shape'>): GridShape {
  return pattern.shape === 'circle' ? 'circle' : 'linear';
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.max(1, Math.round(value))
    : fallback;
}

function optionsWithDefaults(options: PatternChartPageOptions) {
  return {
    linearColumns: positiveInteger(options.linearColumns, LINEAR_CHART_PAGE_SIZE),
    linearRows: positiveInteger(options.linearRows, LINEAR_CHART_PAGE_SIZE),
    circleRounds: positiveInteger(options.circleRounds, CIRCLE_CHART_PAGE_SIZE),
  };
}

function modulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

function chartStitchId(pattern: GeneratedPattern, column: number, row: number): string | null {
  const lastColumn = Math.max(0, pattern.stitchCount - 1);

  switch (pattern.stitchId) {
    case 'point-de-riz':
      return modulo(column + row, 2) === 0 ? 'maille-serree' : 'bride';
    case 'vagues': {
      const sequence = ['maille-serree', 'maille-serree', 'demi-bride', 'demi-bride', 'bride', 'bride', 'double-bride', 'double-bride', 'bride', 'bride'];
      const ordered = row % 2 === 0 ? sequence : [...sequence].reverse();
      return ordered[modulo(column, ordered.length)];
    }
    case 'bulles':
      return modulo(column, 4) === 3 ? 'bulles' : 'maille-serree';
    case 'etoile':
      if (column === lastColumn) return 'maille-serree';
      return modulo(column, 2) === 0 ? 'etoile' : 'maille-serree';
    case 'granny':
      if (column === lastColumn) return 'granny';
      return modulo(column + (row % 2) * 2, 4) === 0 ? 'granny' : null;
    case 'coquilles':
      if (column === lastColumn) return 'maille-serree';
      if (modulo(column + (row % 2) * 3, 6) === 0) return 'maille-serree';
      return modulo(column + (row % 2) * 3, 6) === 3 ? 'coquilles' : null;
    case 'eventails':
      if (column === lastColumn) return 'maille-serree';
      if (modulo(column + (row % 2) * 4, 8) === 0) return 'maille-serree';
      return modulo(column + (row % 2) * 4, 8) === 4 ? 'eventails' : null;
    default:
      return pattern.stitchId;
  }
}

export function getPatternChartCell(pattern: GeneratedPattern, column: number, row: number): GridCell | undefined {
  const stitchId = chartStitchId(pattern, column, row);
  return stitchId ? { color: pattern.yarnColor, stitchId } : undefined;
}

export function getPatternChartLegend(pattern: GeneratedPattern): Stitch[] {
  const ids = new Set<string>();
  const rows = Math.min(2, Math.max(1, pattern.rowCount));
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < pattern.stitchCount; column += 1) {
      const cell = getPatternChartCell(pattern, column, row);
      if (cell) ids.add(cell.stitchId);
    }
  }
  return [...ids].map((id) => getStitch(id));
}

export function getPatternChartPageCount(pattern: GeneratedPattern, options: PatternChartPageOptions = {}): number {
  const settings = optionsWithDefaults(options);
  const columns = Math.max(1, Math.round(pattern.stitchCount));
  const rows = Math.max(1, Math.round(pattern.rowCount));
  if (getPatternShape(pattern) === 'circle') {
    return Math.max(1, Math.ceil(rows / settings.circleRounds));
  }
  return Math.max(1, Math.ceil(columns / settings.linearColumns) * Math.ceil(rows / settings.linearRows));
}

export function getPatternChartPage(
  pattern: GeneratedPattern,
  requestedPage: number,
  options: PatternChartPageOptions = {},
): PatternChartPage {
  const settings = optionsWithDefaults(options);
  const pageCount = getPatternChartPageCount(pattern, settings);
  const safeRequestedPage = Number.isFinite(requestedPage) ? Math.round(requestedPage) : 0;
  const page = Math.max(0, Math.min(pageCount - 1, safeRequestedPage));
  const circle = getPatternShape(pattern) === 'circle';
  const columnCount = Math.max(1, Math.round(pattern.stitchCount));
  const rowCount = Math.max(1, Math.round(pattern.rowCount));
  const columnPageCount = circle ? 1 : Math.max(1, Math.ceil(columnCount / settings.linearColumns));
  const rowPage = circle ? page : Math.floor(page / columnPageCount);
  const columnPage = circle ? 0 : page % columnPageCount;
  const startRow = rowPage * (circle ? settings.circleRounds : settings.linearRows);
  const startColumn = columnPage * settings.linearColumns;
  const endRow = Math.min(rowCount, startRow + (circle ? settings.circleRounds : settings.linearRows));
  const endColumn = circle ? columnCount : Math.min(columnCount, startColumn + settings.linearColumns);
  const cells: Record<string, GridCell> = {};

  for (let row = startRow; row < endRow; row += 1) {
    for (let column = startColumn; column < endColumn; column += 1) {
      const cell = getPatternChartCell(pattern, column, row);
      if (cell) cells[`${column - startColumn}-${row - startRow}`] = cell;
    }
  }

  const grid: GridPattern = {
    id: `patron-visuel-${page}`,
    name: `Schéma ${pattern.templateName}`,
    width: endColumn - startColumn,
    height: endRow - startRow,
    cells,
    createdAt: pattern.createdAt,
    updatedAt: pattern.createdAt,
    shape: circle ? 'circle' : 'linear',
    circleBase: circle ? columnCount : undefined,
    circleIncrease: circle ? 0 : undefined,
  };

  return { grid, page, pageCount, startRow, endRow, startColumn, endColumn };
}
