import { describe, expect, it } from 'vitest';
import { art, CALENDARIO } from '../pruebas/fixtures';
import { crearConsulta } from './crear-consulta';
import { prioridadInicial } from './prioridad';

describe('prioridad por defecto según el tema', () => {
  it('un tema marcado como urgente crea consultas urgentes', () => {
    expect(prioridadInicial({ prioridadDefecto: 'urgente' })).toBe('urgente');
  });
  it('un tema normal, o sin tema, crea consultas normales', () => {
    expect(prioridadInicial({ prioridadDefecto: 'normal' })).toBe('normal');
    expect(prioridadInicial(null)).toBe('normal');
  });
});

describe('crear una consulta', () => {
  const ahora = art('2026-12-21', '09:00');

  it('empieza en nueva, con la prioridad del tema y su plazo de primera respuesta', () => {
    const consulta = crearConsulta({
      id: 'c-9',
      tema: { id: 't-1', prioridadDefecto: 'urgente', plazoHoras: 4, tipoPlazo: null },
      ahora,
      calendario: CALENDARIO,
    });
    expect(consulta).toMatchObject({
      id: 'c-9',
      estado: 'nueva',
      prioridad: 'urgente',
      temaId: 't-1',
    });
    // Urgente sin tipo definido: horas corridas.
    expect(consulta.plazoVenceEn).toEqual(art('2026-12-21', '13:00'));
  });

  it('una consulta sin tema empieza normal y sin plazo', () => {
    const consulta = crearConsulta({ id: 'c-1', tema: null, ahora, calendario: CALENDARIO });
    expect(consulta).toMatchObject({ prioridad: 'normal', temaId: null, plazoVenceEn: null });
  });
});
