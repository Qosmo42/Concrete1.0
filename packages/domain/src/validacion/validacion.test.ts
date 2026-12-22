import { describe, expect, it } from 'vitest';
import { art } from '../pruebas/fixtures';
import {
  type EstadoValidacion,
  evaluarValidacion,
  MAX_INTENTOS_VALIDACION,
  RESPUESTA_PUBLICA_VALIDACION,
} from './validacion';

const ahora = art('2026-12-21', '10:00');
const nueva: EstadoValidacion = {
  expiraEn: art('2026-12-21', '10:30'),
  usadoEn: null,
  intentos: 0,
};

describe('validación web con enlace de un solo uso', () => {
  it('con el DNI del padrón: valida y consume el enlace', () => {
    const resultado = evaluarValidacion({ validacion: nueva, ahora, dniCoincide: true });
    expect(resultado.resultado).toBe('validado');
    expect(resultado.validacion).toMatchObject({ usadoEn: ahora, intentos: 1 });
  });

  it('el enlace no se puede usar dos veces', () => {
    const usado = evaluarValidacion({ validacion: nueva, ahora, dniCoincide: true }).validacion;
    const otra = evaluarValidacion({ validacion: usado, ahora, dniCoincide: true });
    expect(otra.resultado).toBe('bloqueado');
  });

  it('vence a los 30 minutos', () => {
    expect(
      evaluarValidacion({ validacion: nueva, ahora: art('2026-12-21', '10:31'), dniCoincide: true })
        .resultado,
    ).toBe('bloqueado');
    expect(
      evaluarValidacion({ validacion: nueva, ahora: art('2026-12-21', '10:30'), dniCoincide: true })
        .resultado,
    ).toBe('validado');
  });

  it('un DNI que no coincide cuenta un intento y deja reintentar', () => {
    const primero = evaluarValidacion({ validacion: nueva, ahora, dniCoincide: false });
    expect(primero.resultado).toBe('no_encontrado');
    expect(primero.validacion).toMatchObject({ intentos: 1, usadoEn: null });
    expect(
      evaluarValidacion({ validacion: primero.validacion, ahora, dniCoincide: true }).resultado,
    ).toBe('validado');
  });

  it(`a los ${MAX_INTENTOS_VALIDACION} intentos fallidos se bloquea, aunque el siguiente sea correcto`, () => {
    let validacion = nueva;
    for (let i = 0; i < MAX_INTENTOS_VALIDACION; i++) {
      validacion = evaluarValidacion({ validacion, ahora, dniCoincide: false }).validacion;
    }
    expect(validacion.intentos).toBe(MAX_INTENTOS_VALIDACION);
    expect(evaluarValidacion({ validacion, ahora, dniCoincide: true }).resultado).toBe('bloqueado');
  });

  it('la respuesta pública es siempre la misma: no revela si el DNI existe', () => {
    const casos = [
      evaluarValidacion({ validacion: nueva, ahora, dniCoincide: true }),
      evaluarValidacion({ validacion: nueva, ahora, dniCoincide: false }),
      evaluarValidacion({
        validacion: nueva,
        ahora: art('2026-12-22', '10:00'),
        dniCoincide: true,
      }),
      evaluarValidacion({ validacion: { ...nueva, intentos: 5 }, ahora, dniCoincide: false }),
    ];
    for (const caso of casos) expect(caso.respuestaPublica).toBe(RESPUESTA_PUBLICA_VALIDACION);
  });

  it('un intento bloqueado no suma intentos ni cambia el enlace', () => {
    const vencido = evaluarValidacion({
      validacion: nueva,
      ahora: art('2026-12-21', '11:00'),
      dniCoincide: false,
    });
    expect(vencido.validacion).toEqual(nueva);
  });
});
