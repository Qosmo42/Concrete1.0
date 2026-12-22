import { describe, expect, it } from 'vitest';
import { createGeneratorInput, calculatePattern } from '../lib/patternGenerator';
import { getCircleRoundSize } from '../lib/circleGrid';
import {
  getPatternChartCell,
  getPatternChartLegend,
  getPatternChartPage,
  getPatternChartPageCount,
  getPatternShape,
} from '../lib/patternChart';

describe('schéma visuel du patron', () => {
  it('alterne les mailles et les brides du point de riz avec la couleur choisie', () => {
    const input = { ...createGeneratorInput('echarpe'), yarnColor: '#123456' };
    const pattern = calculatePattern(input);

    expect(getPatternChartCell(pattern, 0, 0)).toEqual({ color: '#123456', stitchId: 'maille-serree' });
    expect(getPatternChartCell(pattern, 1, 0)?.stitchId).toBe('bride');
    expect(getPatternChartCell(pattern, 0, 1)?.stitchId).toBe('bride');
    expect(getPatternChartCell(pattern, 1, 1)?.stitchId).toBe('maille-serree');
    expect(getPatternChartLegend(pattern).map((stitch) => stitch.id)).toEqual(['maille-serree', 'bride']);
  });

  it('dessine les espaces et les motifs des éventails', () => {
    const pattern = calculatePattern(createGeneratorInput('tour-de-cou'));

    expect(getPatternChartCell(pattern, 0, 0)?.stitchId).toBe('maille-serree');
    expect(getPatternChartCell(pattern, 1, 0)).toBeUndefined();
    expect(getPatternChartCell(pattern, 4, 0)?.stitchId).toBe('eventails');
    expect(getPatternChartCell(pattern, pattern.stitchCount - 1, 0)?.stitchId).toBe('maille-serree');
  });

  it('pagine une grille en ligne sans créer toutes les cases du projet', () => {
    const pattern = calculatePattern(createGeneratorInput('echarpe'));
    const firstPage = getPatternChartPage(pattern, 0);
    const lastPage = getPatternChartPage(pattern, 999);

    expect(getPatternShape(pattern)).toBe('linear');
    expect(getPatternChartPageCount(pattern)).toBe(22);
    expect(firstPage.grid.width).toBe(24);
    expect(firstPage.grid.height).toBe(24);
    expect(Object.keys(firstPage.grid.cells)).toHaveLength(576);
    expect(lastPage.page).toBe(21);
    expect(lastPage.startRow).toBe(240);
    expect(lastPage.endRow).toBe(256);
    expect(lastPage.startColumn).toBe(24);
    expect(lastPage.endColumn).toBe(34);
    expect(lastPage.grid.width).toBe(10);
    expect(lastPage.grid.height).toBe(16);
  });

  it('pagine un tube en cercle et conserve les anciens patrons en ligne', () => {
    const input = { ...createGeneratorInput('tour-de-cou'), shape: 'circle' as const, height: 6.25 };
    const pattern = calculatePattern(input);
    const firstPage = getPatternChartPage(pattern, 0);
    const secondPage = getPatternChartPage(pattern, 1);
    const legacy = { ...pattern, shape: undefined };

    expect(pattern.startingChain).toBe(pattern.stitchCount);
    expect(getPatternChartPageCount(pattern)).toBe(2);
    expect(firstPage.grid.shape).toBe('circle');
    expect(firstPage.grid.circleBase).toBe(pattern.stitchCount);
    expect(firstPage.grid.circleIncrease).toBe(0);
    expect(firstPage.grid.height).toBe(8);
    expect(getCircleRoundSize(firstPage.grid, 7)).toBe(pattern.stitchCount);
    expect(secondPage.startRow).toBe(8);
    expect(secondPage.endRow).toBe(10);
    expect(secondPage.grid.height).toBe(2);
    expect(getPatternShape(legacy)).toBe('linear');
  });
});
