import { describe, expect, it } from 'vitest';
import { templates } from '../data/templates';
import { stitches } from '../data/stitches';
import { calculatePattern, createGeneratorInput, createProject } from '../lib/patternGenerator';

 describe('calcul du patron', () => {
  it('calcule les mailles, les rangs et le fil de l’écharpe de référence', () => {
    const input = createGeneratorInput('echarpe');
    const pattern = calculatePattern(input);

    expect(pattern.shape).toBe('linear');
    // 24 cm × 14 mailles / 10 cm = 33,6 ; arrondi au multiple de 2 : 34.
    expect(pattern.stitchCount).toBe(34);
    // 160 cm × 16 rangs / 10 cm = 256 rangs.
    expect(pattern.rowCount).toBe(256);
    expect(pattern.startingChain).toBe(35);
    // 34 × 256 × 4,4 cm / 100 × 1,15 = 440,4224 m, arrondi à 441 m.
    expect(pattern.yarnMeters).toBe(441);
    expect(pattern.skeinCount).toBe(3);
  });

  it('respecte le multiple et le décalage du point granny', () => {
    const input = createGeneratorInput('sac');
    const pattern = calculatePattern(input);

    expect((pattern.stitchCount - 1) % 4).toBe(0);
    expect(pattern.stitchCount).toBe(45);
    expect(pattern.startingChain).toBe(pattern.stitchCount + 3);
  });

  it('augmente la quantité de fil avec la marge', () => {
    const base = createGeneratorInput('coussin');
    const sansMarge = calculatePattern({ ...base, margin: 0 });
    const avecMarge = calculatePattern({ ...base, margin: 30 });

    expect(avecMarge.yarnMeters).toBeGreaterThan(sansMarge.yarnMeters);
    expect(avecMarge.stitchCount).toBe(sansMarge.stitchCount);
  });

  it('prépare un tube en cercle sans mailles de tournure', () => {
    const input = { ...createGeneratorInput('tour-de-cou'), shape: 'circle' as const };
    const pattern = calculatePattern(input);
    const instructions = pattern.steps.flatMap((step) => step.lines).join(' ');

    expect(pattern.shape).toBe('circle');
    expect(pattern.startingChain).toBe(pattern.stitchCount);
    expect(pattern.steps.some((step) => step.title.startsWith('Tours suivants'))).toBe(true);
    expect(instructions).toContain('sans torde la chainette');
    expect(instructions).toContain('ne sont pas calculées automatiquement');
  });

  it('refuse un échantillon invalide', () => {
    const input = createGeneratorInput('bonnet');
    expect(() => calculatePattern({ ...input, gaugeStitches: 0 })).toThrow('échantillon');
    expect(() => calculatePattern({ ...input, width: -2 })).toThrow('largeur');
  });

  it('produit un patron valide pour chaque modèle et chaque point', () => {
    for (const template of templates) {
      for (const stitch of stitches) {
        const input = { ...createGeneratorInput(template.id), stitchId: stitch.id };
        const pattern = calculatePattern(input);
        expect(pattern.stitchCount).toBeGreaterThan(0);
        expect(pattern.rowCount).toBeGreaterThan(0);
        expect(pattern.yarnMeters).toBeGreaterThan(0);
        expect(pattern.steps.length).toBeGreaterThanOrEqual(6);
        expect((pattern.stitchCount - stitch.offset) % stitch.multiple).toBe(0);
      }
    }
  });
});

describe('création du projet', () => {
  it('initialise le suivi et conserve les paramètres', () => {
    const input = { ...createGeneratorInput('bonnet'), name: '  Bonnet hiver  ', notes: 'Fil mérinos' };
    const project = createProject(input);

    expect(project.name).toBe('Bonnet hiver');
    expect(project.status).toBe('À commencer');
    expect(project.currentRow).toBe(0);
    expect(project.totalRows).toBe(project.pattern.rowCount);
    expect(project.notes).toBe('Fil mérinos');
    expect(project.id).toMatch(/^projet-/);
  });
});
