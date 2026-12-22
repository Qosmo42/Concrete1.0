import { describe, expect, it } from 'vitest';
import { aSearch, leerFiltros } from './filtros';

const hoy = new Date(2026, 4, 20);

describe('filtros en la URL', () => {
  it('sin parámetros usa 30 días agrupados por día', () => {
    const f = leerFiltros({}, hoy);
    expect(f).toMatchObject({
      atajo: '30d',
      desde: '2026-04-21',
      hasta: '2026-05-20',
      agrupar: 'dia',
      comparar: false,
    });
  });
  it('un atajo recalcula el rango e ignora fechas sueltas', () => {
    expect(leerFiltros({ atajo: 'mes', desde: '2020-01-01' }, hoy).desde).toBe('2026-05-01');
  });
  it('personalizado respeta fechas válidas y las ordena', () => {
    const f = leerFiltros(
      { atajo: 'personalizado', desde: '2026-05-10', hasta: '2026-05-01' },
      hoy,
    );
    expect(f.desde).toBe('2026-05-01');
    expect(f.hasta).toBe('2026-05-10');
  });
  it('valores inválidos caen al por defecto', () => {
    const f = leerFiltros({ atajo: 'xx', agrupar: 'hora', desde: 'ayer' }, hoy);
    expect(f.atajo).toBe('30d');
    expect(f.agrupar).toBe('dia');
  });
  it('aSearch omite lo vacío y lo por defecto', () => {
    const f = leerFiltros({ tema: 'Cuotas', comparar: 'true' }, hoy);
    expect(aSearch(f)).toEqual({ tema: 'Cuotas', comparar: true });
  });
});
