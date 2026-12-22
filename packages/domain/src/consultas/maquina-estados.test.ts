import { ESTADOS_CONSULTA, TRANSICIONES_CONSULTA } from '@plataforma/shared';
import { describe, expect, it } from 'vitest';
import { TransicionInvalida } from '../errores';
import { art, consultaDePrueba } from '../pruebas/fixtures';
import { puedeTransicionar, reabrir, separarReapertura, transicionar } from './maquina-estados';

const AHORA = art('2026-12-22', '10:00');

describe('máquina de estados de la consulta', () => {
  for (const desde of ESTADOS_CONSULTA) {
    for (const hasta of ESTADOS_CONSULTA) {
      if (desde === hasta) continue;
      const valida = TRANSICIONES_CONSULTA[desde].includes(hasta);
      it(`${desde} → ${hasta}: ${valida ? 'se acepta' : 'se rechaza con TransicionInvalida'}`, () => {
        const consulta = consultaDePrueba({ estado: desde });
        expect(puedeTransicionar(desde, hasta)).toBe(valida);
        if (valida) {
          const resultado = transicionar(consulta, hasta, AHORA);
          expect(resultado.estado).toBe(hasta);
          expect(resultado.estadoDesde).toEqual(AHORA);
        } else {
          expect(() => transicionar(consulta, hasta, AHORA)).toThrow(TransicionInvalida);
        }
      });
    }
  }

  it('el error de dominio tiene un código estable y dice desde y hasta', () => {
    try {
      transicionar(consultaDePrueba({ estado: 'cerrada' }), 'en_atencion', AHORA);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(TransicionInvalida);
      expect(error).toMatchObject({
        codigo: 'TRANSICION_INVALIDA',
        desde: 'cerrada',
        hasta: 'en_atencion',
      });
    }
  });

  it('no modifica la consulta original', () => {
    const original = consultaDePrueba({ estado: 'nueva' });
    transicionar(original, 'en_atencion', AHORA);
    expect(original.estado).toBe('nueva');
  });

  it('registra los momentos de resolución, cierre y escalamiento', () => {
    expect(
      transicionar(consultaDePrueba({ estado: 'en_atencion' }), 'resuelta', AHORA).resueltaEn,
    ).toEqual(AHORA);
    expect(
      transicionar(consultaDePrueba({ estado: 'resuelta' }), 'cerrada', AHORA).cerradaEn,
    ).toEqual(AHORA);
    expect(
      transicionar(consultaDePrueba({ estado: 'derivada' }), 'escalada', AHORA).escaladaEn,
    ).toEqual(AHORA);
  });

  it('cerrada es final', () => {
    for (const hasta of ESTADOS_CONSULTA) {
      expect(puedeTransicionar('cerrada', hasta)).toBe(false);
    }
  });
});

describe('reapertura', () => {
  const resuelta = consultaDePrueba({ estado: 'resuelta', resueltaEn: art('2026-12-18', '10:00') });

  it('reabre una consulta resuelta dentro de los 7 días: vuelve a en_atencion y suma 1', () => {
    const reabierta = reabrir(resuelta, art('2026-12-25', '09:59'));
    expect(reabierta.estado).toBe('en_atencion');
    expect(reabierta.reabiertaVeces).toBe(1);
  });

  it('suma 1 cada vez que se reabre', () => {
    const otra = reabrir(
      transicionar(
        reabrir(resuelta, art('2026-12-19', '10:00')),
        'resuelta',
        art('2026-12-19', '12:00'),
      ),
      art('2026-12-20', '10:00'),
    );
    expect(otra.reabiertaVeces).toBe(2);
  });

  it('pasados los 7 días no se reabre', () => {
    expect(() => reabrir(resuelta, art('2026-12-25', '10:01'))).toThrow(
      /REAPERTURA_FUERA_DE_PLAZO|plazo/i,
    );
  });

  it('respeta los días de reapertura configurados', () => {
    expect(() => reabrir(resuelta, art('2026-12-21', '10:01'), 3)).toThrow();
    expect(reabrir(resuelta, art('2026-12-20', '10:00'), 3).estado).toBe('en_atencion');
  });

  it('solo se reabre una consulta resuelta', () => {
    expect(() => reabrir(consultaDePrueba({ estado: 'cerrada' }), AHORA)).toThrow(
      TransicionInvalida,
    );
    expect(() => reabrir(consultaDePrueba({ estado: 'en_atencion' }), AHORA)).toThrow(
      TransicionInvalida,
    );
  });

  it('la operadora puede separar el mensaje en una consulta nueva y la original vuelve a resuelta', () => {
    const reabierta = reabrir(resuelta, art('2026-12-19', '10:00'));
    const { original, nueva } = separarReapertura(reabierta, art('2026-12-19', '10:05'));
    expect(original.estado).toBe('resuelta');
    expect(original.reabiertaVeces).toBe(0);
    expect(original.resueltaEn).toEqual(resuelta.resueltaEn);
    expect(nueva).toMatchObject({
      estado: 'nueva',
      temaId: reabierta.temaId,
      prioridad: reabierta.prioridad,
    });
  });

  it('no se puede separar una consulta que no fue reabierta', () => {
    expect(() => separarReapertura(consultaDePrueba({ estado: 'en_atencion' }), AHORA)).toThrow();
  });
});
