import { describe, expect, it } from 'vitest';
import { art, CALENDARIO } from '../pruebas/fixtures';
import { debeResponderFueraDeHorario } from './fuera-de-horario';

describe('respuesta automática fuera de horario', () => {
  it('dentro del horario no responde', () => {
    expect(
      debeResponderFueraDeHorario({
        ahora: art('2026-12-21', '10:00'),
        calendario: CALENDARIO,
        ultimaRespuestaAutomaticaEn: null,
      }),
    ).toBe(false);
  });

  it('fuera de horario responde la primera vez', () => {
    for (const ahora of [
      art('2026-12-21', '07:00'),
      art('2026-12-21', '17:00'),
      art('2026-12-20', '11:00'),
      art('2026-12-25', '10:00'),
    ]) {
      expect(
        debeResponderFueraDeHorario({
          ahora,
          calendario: CALENDARIO,
          ultimaRespuestaAutomaticaEn: null,
        }),
      ).toBe(true);
    }
  });

  it('una sola vez por día: la segunda el mismo día no responde', () => {
    expect(
      debeResponderFueraDeHorario({
        ahora: art('2026-12-21', '19:00'),
        calendario: CALENDARIO,
        ultimaRespuestaAutomaticaEn: art('2026-12-21', '17:00'),
      }),
    ).toBe(false);
  });

  it('al día siguiente vuelve a responder', () => {
    expect(
      debeResponderFueraDeHorario({
        ahora: art('2026-12-22', '06:00'),
        calendario: CALENDARIO,
        ultimaRespuestaAutomaticaEn: art('2026-12-21', '19:00'),
      }),
    ).toBe(true);
  });

  it('el día se cuenta en la zona de la organización, no en UTC', () => {
    // 23:30 y 00:30 locales: días distintos aunque en UTC sean el mismo día.
    expect(
      debeResponderFueraDeHorario({
        ahora: art('2026-12-20', '00:30'),
        calendario: CALENDARIO,
        ultimaRespuestaAutomaticaEn: art('2026-12-19', '23:30'),
      }),
    ).toBe(true);
    // 21:00 y 23:00 locales son días distintos en UTC (00:00 y 02:00 del día siguiente) pero el mismo día local.
    expect(
      debeResponderFueraDeHorario({
        ahora: art('2026-12-19', '23:00'),
        calendario: CALENDARIO,
        ultimaRespuestaAutomaticaEn: art('2026-12-19', '21:00'),
      }),
    ).toBe(false);
  });
});
