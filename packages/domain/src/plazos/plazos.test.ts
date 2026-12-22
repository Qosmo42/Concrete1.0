import { describe, expect, it } from 'vitest';
import { art, CALENDARIO } from '../pruebas/fixtures';
import { calcularPlazo, plazoVencido, tipoPlazoEfectivo } from './plazos';

describe('tipo de plazo', () => {
  it('sin definir: normales en horas hábiles y urgentes en horas corridas', () => {
    expect(tipoPlazoEfectivo({ prioridad: 'normal', tipoPlazo: null })).toBe('habiles');
    expect(tipoPlazoEfectivo({ prioridad: 'urgente', tipoPlazo: null })).toBe('corridas');
  });
  it('lo que define el tema manda sobre la prioridad', () => {
    expect(tipoPlazoEfectivo({ prioridad: 'normal', tipoPlazo: 'corridas' })).toBe('corridas');
    expect(tipoPlazoEfectivo({ prioridad: 'urgente', tipoPlazo: 'habiles' })).toBe('habiles');
  });
});

describe('calcularPlazo', () => {
  it('normal en horas hábiles', () => {
    expect(
      calcularPlazo({
        prioridad: 'normal',
        plazoHoras: 24,
        tipoPlazo: null,
        desde: art('2026-12-21', '08:00'),
        calendario: CALENDARIO,
      }),
    ).toEqual(art('2026-12-23', '16:00'));
  });
  it('urgente en horas corridas, también en fin de semana', () => {
    expect(
      calcularPlazo({
        prioridad: 'urgente',
        plazoHoras: 4,
        tipoPlazo: null,
        desde: art('2026-12-19', '10:00'),
        calendario: CALENDARIO,
      }),
    ).toEqual(art('2026-12-19', '14:00'));
  });
  it('un tema normal con horas corridas', () => {
    expect(
      calcularPlazo({
        prioridad: 'normal',
        plazoHoras: 24,
        tipoPlazo: 'corridas',
        desde: art('2026-12-21', '12:00'),
        calendario: CALENDARIO,
      }),
    ).toEqual(art('2026-12-22', '12:00'));
  });
  it('un tema urgente con horas hábiles', () => {
    expect(
      calcularPlazo({
        prioridad: 'urgente',
        plazoHoras: 2,
        tipoPlazo: 'habiles',
        desde: art('2026-12-18', '15:30'),
        calendario: CALENDARIO,
      }),
    ).toEqual(art('2026-12-21', '09:30'));
  });
  it('sin horas de plazo no hay vencimiento', () => {
    expect(
      calcularPlazo({
        prioridad: 'normal',
        plazoHoras: null,
        tipoPlazo: null,
        desde: art('2026-12-21', '08:00'),
        calendario: CALENDARIO,
      }),
    ).toBeNull();
  });
});

describe('plazoVencido', () => {
  it('vence recién pasado el instante del plazo', () => {
    const plazo = art('2026-12-21', '12:00');
    expect(plazoVencido(plazo, art('2026-12-21', '11:59'))).toBe(false);
    expect(plazoVencido(plazo, art('2026-12-21', '12:00'))).toBe(false);
    expect(plazoVencido(plazo, art('2026-12-21', '12:01'))).toBe(true);
    expect(plazoVencido(null, art('2026-12-21', '12:01'))).toBe(false);
  });
});
