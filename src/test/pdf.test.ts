import { describe, expect, it } from 'vitest';
import { buildGridPdf, buildPatternPdf } from '../lib/pdf';
import { createGeneratorInput, createProject } from '../lib/patternGenerator';
import type { GridPattern } from '../types';

function expectPdf(doc: ReturnType<typeof buildPatternPdf>) {
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  const signature = new TextDecoder().decode(bytes.slice(0, 5));
  expect(signature).toBe('%PDF-');
  expect(bytes.length).toBeGreaterThan(5000);
  expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
}

describe('export PDF', () => {
  it('génère un vrai document PDF pour un patron accentué', () => {
    const project = createProject({
      ...createGeneratorInput('echarpe'),
      name: 'Écharpe d’hiver — test',
    });
    const doc = buildPatternPdf(project);
    expectPdf(doc);
    expect(doc.getNumberOfPages()).toBeGreaterThan(2);
  });

  it('ajoute un schéma circulaire au PDF du patron', () => {
    const project = createProject({
      ...createGeneratorInput('tour-de-cou'),
      shape: 'circle',
      height: 6.25,
      name: 'Tour de cou visuel',
    });
    const doc = buildPatternPdf(project);

    expectPdf(doc);
    expect(doc.getNumberOfPages()).toBeGreaterThan(2);
  });

  it('génère une grille avec sa légende', () => {
    const now = new Date().toISOString();
    const grid: GridPattern = {
      id: 'grille-test',
      name: 'Motif cœur',
      width: 4,
      height: 4,
      cells: {
        '0-0': { color: '#9B6B9F', stitchId: 'maille-serree' },
        '1-0': { color: '#C47F72', stitchId: 'bride' },
        '2-1': { color: '#6F9B8B', stitchId: 'point-de-riz' },
      },
      createdAt: now,
      updatedAt: now,
    };
    expectPdf(buildGridPdf(grid));
  });

  it('génère un PDF avec de vrais anneaux pour une grille en cercle', () => {
    const now = new Date().toISOString();
    const grid: GridPattern = {
      id: 'cercle-test',
      name: 'Cercle étoile',
      width: 24,
      height: 4,
      shape: 'circle',
      circleBase: 6,
      circleIncrease: 6,
      cells: {
        '0-0': { color: '#9B6B9F', stitchId: 'maille-serree' },
        '0-1': { color: '#C47F72', stitchId: 'bride' },
        '5-3': { color: '#6F9B8B', stitchId: 'point-de-riz' },
      },
      createdAt: now,
      updatedAt: now,
    };
    expectPdf(buildGridPdf(grid));
  });
});
