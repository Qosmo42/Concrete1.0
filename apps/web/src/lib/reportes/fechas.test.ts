import { describe, expect, it } from 'vitest';
import { agruparPeriodo, esFechaIso, iso, periodoAnterior, rangoDeAtajo } from './fechas';

const hoy = new Date(2026, 4, 20); // miércoles 20/05/2026

describe('fechas de reportes', () => {
  it('iso formatea con ceros', () => {
    expect(iso(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
  it('atajos', () => {
    expect(rangoDeAtajo('hoy', hoy)).toEqual({ desde: '2026-05-20', hasta: '2026-05-20' });
    expect(rangoDeAtajo('7d', hoy)).toEqual({ desde: '2026-05-14', hasta: '2026-05-20' });
    expect(rangoDeAtajo('30d', hoy)).toEqual({ desde: '2026-04-21', hasta: '2026-05-20' });
    expect(rangoDeAtajo('mes', hoy)).toEqual({ desde: '2026-05-01', hasta: '2026-05-20' });
    expect(rangoDeAtajo('mes-anterior', hoy)).toEqual({ desde: '2026-04-01', hasta: '2026-04-30' });
    expect(rangoDeAtajo('trimestre', hoy)).toEqual({ desde: '2026-04-01', hasta: '2026-05-20' });
    expect(rangoDeAtajo('anio', hoy)).toEqual({ desde: '2026-01-01', hasta: '2026-05-20' });
  });
  it('mes anterior en enero cruza de año', () => {
    expect(rangoDeAtajo('mes-anterior', new Date(2026, 0, 10))).toEqual({
      desde: '2025-12-01',
      hasta: '2025-12-31',
    });
  });
  it('período anterior tiene la misma duración y es contiguo', () => {
    expect(periodoAnterior({ desde: '2026-05-14', hasta: '2026-05-20' })).toEqual({
      desde: '2026-05-07',
      hasta: '2026-05-13',
    });
  });
  it('valida fechas', () => {
    expect(esFechaIso('2026-02-30')).toBe(false);
    expect(esFechaIso('2026-02-28')).toBe(true);
    expect(esFechaIso('ayer')).toBe(false);
  });
  it('agrupa por día, semana (lunes) y mes', () => {
    expect(agruparPeriodo('2026-05-20', 'dia')).toBe('2026-05-20');
    expect(agruparPeriodo('2026-05-20', 'semana')).toBe('2026-05-18');
    expect(agruparPeriodo('2026-05-20', 'mes')).toBe('2026-05');
  });
});
