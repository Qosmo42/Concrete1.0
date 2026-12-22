import { describe, expect, it } from 'vitest';
import { VentanaVencida } from '../errores';
import { art } from '../pruebas/fixtures';
import { evaluarVentana, validarEnvioTexto } from './ventana';

const ultimo = art('2026-12-21', '09:00');
const despuesDe = (horas: number) => new Date(ultimo.getTime() + horas * 3_600_000);

describe('ventana de respuesta', () => {
  it('WhatsApp: abierta durante 24 horas, con aviso cuando quedan menos de 3', () => {
    expect(
      evaluarVentana({ canal: 'whatsapp', ultimoEntranteEn: ultimo, ahora: despuesDe(5) }),
    ).toMatchObject({
      abierta: true,
      nivel: 'ok',
      ofrece: ['texto', 'plantilla'],
    });
    expect(
      evaluarVentana({ canal: 'whatsapp', ultimoEntranteEn: ultimo, ahora: despuesDe(21.5) }),
    ).toMatchObject({
      abierta: true,
      nivel: 'alerta',
    });
  });

  it('justo a las 3 horas restantes ya es alerta; con más de 3 horas es ok', () => {
    expect(
      evaluarVentana({ canal: 'whatsapp', ultimoEntranteEn: ultimo, ahora: despuesDe(21) }).nivel,
    ).toBe('alerta');
    expect(
      evaluarVentana({ canal: 'whatsapp', ultimoEntranteEn: ultimo, ahora: despuesDe(20.99) })
        .nivel,
    ).toBe('ok');
  });

  it('calcula el momento en que vence y el tiempo restante', () => {
    const estado = evaluarVentana({
      canal: 'whatsapp',
      ultimoEntranteEn: ultimo,
      ahora: despuesDe(20),
    });
    expect(estado.venceEn).toEqual(despuesDe(24));
    expect(estado.restanteMs).toBe(4 * 3_600_000);
  });

  it('WhatsApp vencida: solo se ofrece plantilla, también pasados los 7 días', () => {
    for (const horas of [24, 30, 24 * 8]) {
      const estado = evaluarVentana({
        canal: 'whatsapp',
        ultimoEntranteEn: ultimo,
        ahora: despuesDe(horas),
      });
      expect(estado).toMatchObject({ abierta: false, nivel: 'vencida', ofrece: ['plantilla'] });
    }
  });

  it('Instagram y Messenger vencidas: se ofrece la etiqueta Human Agent hasta los 7 días', () => {
    for (const canal of ['instagram', 'messenger'] as const) {
      expect(
        evaluarVentana({ canal, ultimoEntranteEn: ultimo, ahora: despuesDe(30) }),
      ).toMatchObject({
        abierta: false,
        ofrece: ['etiqueta_human_agent'],
      });
      expect(
        evaluarVentana({ canal, ultimoEntranteEn: ultimo, ahora: despuesDe(24 * 7 + 1) }).ofrece,
      ).toEqual([]);
    }
  });

  it('sin mensajes del afiliado la ventana está cerrada', () => {
    expect(
      evaluarVentana({ canal: 'whatsapp', ultimoEntranteEn: null, ahora: ultimo }),
    ).toMatchObject({
      abierta: false,
      venceEn: null,
    });
  });
});

describe('envío de texto libre', () => {
  it('dentro de la ventana se permite', () => {
    expect(() =>
      validarEnvioTexto({
        canal: 'whatsapp',
        ultimoEntranteEn: ultimo,
        ahora: despuesDe(2),
        etiquetaHumanAgent: false,
      }),
    ).not.toThrow();
  });

  it('WhatsApp fuera de la ventana: VentanaVencida, aun con la etiqueta', () => {
    for (const etiquetaHumanAgent of [false, true]) {
      expect(() =>
        validarEnvioTexto({
          canal: 'whatsapp',
          ultimoEntranteEn: ultimo,
          ahora: despuesDe(25),
          etiquetaHumanAgent,
        }),
      ).toThrow(VentanaVencida);
    }
  });

  it('Instagram fuera de las 24 horas: exige la etiqueta y solo vale hasta los 7 días', () => {
    const base = { canal: 'instagram' as const, ultimoEntranteEn: ultimo };
    expect(() =>
      validarEnvioTexto({ ...base, ahora: despuesDe(30), etiquetaHumanAgent: false }),
    ).toThrow(VentanaVencida);
    expect(() =>
      validarEnvioTexto({ ...base, ahora: despuesDe(30), etiquetaHumanAgent: true }),
    ).not.toThrow();
    expect(() =>
      validarEnvioTexto({ ...base, ahora: despuesDe(24 * 8), etiquetaHumanAgent: true }),
    ).toThrow(VentanaVencida);
  });

  it('el error ofrece las alternativas válidas', () => {
    try {
      validarEnvioTexto({
        canal: 'whatsapp',
        ultimoEntranteEn: ultimo,
        ahora: despuesDe(25),
        etiquetaHumanAgent: false,
      });
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ codigo: 'VENTANA_VENCIDA', alternativas: ['plantilla'] });
    }
  });
});
