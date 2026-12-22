import { describe, expect, it } from 'vitest';
import { construirCsv, neutralizarFormula } from './csv';

describe('CSV es-AR', () => {
  it('neutraliza fórmulas', () => {
    for (const x of ['=1+1', '+5', '-2a', '@SUMA', '\tx', '\rx'])
      expect(neutralizarFormula(x).startsWith("'")).toBe(true);
    expect(neutralizarFormula('Normal')).toBe('Normal');
  });
  it('números negativos reales no se tocan', () => {
    expect(neutralizarFormula(-3)).toBe('-3');
  });
  it('usa ; BOM, coma decimal y escapa comillas y saltos', () => {
    const csv = construirCsv({
      titulo: 'x',
      columnas: ['Tema', 'Horas'],
      filas: [
        ['Cuotas; "altas"', 1.5],
        ['=HYPERLINK("x")', null],
      ],
    });
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Tema;Horas\r\n');
    expect(csv).toContain('"Cuotas; ""altas""";1,5');
    expect(csv).toContain(`"'=HYPERLINK(""x"")";`);
  });
});
