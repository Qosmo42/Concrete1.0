import { describe, expect, it } from 'vitest';
import { getCircleMaxSize, getCircleRoundSize, getCircleTotalCells, isCircleGrid } from '../lib/circleGrid';
import type { GridPattern } from '../types';

describe('grille circulaire', () => {
  const settings = { height: 4, circleBase: 6, circleIncrease: 6 };

  it('calcule les tours 6, 12, 18 et 24 mailles', () => {
    expect([0, 1, 2, 3].map((round) => getCircleRoundSize(settings, round))).toEqual([6, 12, 18, 24]);
    expect(getCircleMaxSize(settings)).toBe(24);
    expect(getCircleTotalCells(settings)).toBe(60);
  });

  it('permet un tube sans augmentation', () => {
    const tube = { height: 4, circleBase: 6, circleIncrease: 0 };
    expect([0, 1, 2, 3].map((round) => getCircleRoundSize(tube, round))).toEqual([6, 6, 6, 6]);
    expect(getCircleTotalCells(tube)).toBe(24);
  });

  it('utilise des valeurs sûres par défaut et borne les tours négatifs', () => {
    expect(getCircleRoundSize({ height: 2 }, 0)).toBe(6);
    expect(getCircleRoundSize(settings, -4)).toBe(6);
  });

  it('distingue les cercles des anciennes grilles linéaires', () => {
    const base: GridPattern = {
      id: 'grille', name: 'Test', width: 24, height: 4, cells: {},
      createdAt: '', updatedAt: '',
    };
    expect(isCircleGrid(base)).toBe(false);
    expect(isCircleGrid({ ...base, shape: 'circle' })).toBe(true);
  });
});
