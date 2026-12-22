import { describe, expect, it } from 'vitest';
import { clamp, safeFileName, yarnWeightLabel } from '../lib/utils';

describe('utilitaires', () => {
  it('borne le compteur de rangs', () => {
    expect(clamp(-2, 0, 20)).toBe(0);
    expect(clamp(12, 0, 20)).toBe(12);
    expect(clamp(25, 0, 20)).toBe(20);
  });

  it('crée un nom de fichier sans accents ni espaces', () => {
    expect(safeFileName('Mon écharpe d’hiver')).toBe('mon-echarpe-d-hiver');
    expect(safeFileName('***')).toBe('patron-maelia');
  });

  it('traduit les épaisseurs de fil', () => {
    expect(yarnWeightLabel('dk')).toBe('DK · 3');
  });
});
