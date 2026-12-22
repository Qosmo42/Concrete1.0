import { describe, expect, it } from 'vitest';
import { art, consultaDePrueba } from '../pruebas/fixtures';
import { consultasACerrar, resolverAsignacionMensaje } from './mensaje-entrante';

describe('asignación de un mensaje entrante', () => {
  const ahora = art('2026-12-22', '10:00');

  it('sin consultas: crea una nueva', () => {
    expect(resolverAsignacionMensaje({ consultas: [], ahora })).toEqual({ accion: 'crear' });
  });

  it('con una consulta activa: la sugiere', () => {
    expect(
      resolverAsignacionMensaje({
        consultas: [consultaDePrueba({ id: 'a', estado: 'en_atencion' })],
        ahora,
      }),
    ).toEqual({ accion: 'asignar', consultaId: 'a', reactivar: false });
  });

  it('con varias activas, sugiere la última (la creada más recientemente)', () => {
    const resultado = resolverAsignacionMensaje({
      consultas: [
        consultaDePrueba({ id: 'vieja', estado: 'derivada', creadaEn: art('2026-12-18', '09:00') }),
        consultaDePrueba({
          id: 'nueva',
          estado: 'en_atencion',
          creadaEn: art('2026-12-21', '09:00'),
        }),
      ],
      ahora,
    });
    expect(resultado).toMatchObject({ accion: 'asignar', consultaId: 'nueva' });
  });

  it('si la activa esperaba al afiliado, el mensaje la reactiva', () => {
    expect(
      resolverAsignacionMensaje({
        consultas: [consultaDePrueba({ id: 'a', estado: 'esperando_afiliado' })],
        ahora,
      }),
    ).toEqual({ accion: 'asignar', consultaId: 'a', reactivar: true });
  });

  it('una consulta activa tiene prioridad sobre reabrir una resuelta', () => {
    const resultado = resolverAsignacionMensaje({
      consultas: [
        consultaDePrueba({
          id: 'resuelta',
          estado: 'resuelta',
          resueltaEn: art('2026-12-21', '10:00'),
        }),
        consultaDePrueba({ id: 'activa', estado: 'en_atencion' }),
      ],
      ahora,
    });
    expect(resultado).toMatchObject({ accion: 'asignar', consultaId: 'activa' });
  });

  it('dentro de los 7 días reabre la última resuelta', () => {
    const resultado = resolverAsignacionMensaje({
      consultas: [
        consultaDePrueba({
          id: 'r1',
          estado: 'resuelta',
          resueltaEn: art('2026-12-16', '10:00'),
          creadaEn: art('2026-12-15', '10:00'),
        }),
        consultaDePrueba({
          id: 'r2',
          estado: 'resuelta',
          resueltaEn: art('2026-12-20', '10:00'),
          creadaEn: art('2026-12-19', '10:00'),
        }),
      ],
      ahora,
    });
    expect(resultado).toEqual({ accion: 'reabrir', consultaId: 'r2' });
  });

  it('pasados los 7 días desde que se resolvió, crea una consulta nueva', () => {
    const resultado = resolverAsignacionMensaje({
      consultas: [
        consultaDePrueba({ id: 'r', estado: 'resuelta', resueltaEn: art('2026-12-15', '09:59') }),
      ],
      ahora,
    });
    expect(resultado).toEqual({ accion: 'crear' });
  });

  it('con una cerrada, un mensaje nuevo abre otra consulta', () => {
    expect(
      resolverAsignacionMensaje({
        consultas: [consultaDePrueba({ estado: 'cerrada', cerradaEn: art('2026-12-21', '09:00') })],
        ahora,
      }),
    ).toEqual({ accion: 'crear' });
  });
});

describe('cierre automático a los 7 días', () => {
  const ahora = art('2026-12-28', '10:00');

  it('cierra la que espera al afiliado hace 7 días o más', () => {
    const consultas = [
      consultaDePrueba({
        id: 'vieja',
        estado: 'esperando_afiliado',
        estadoDesde: art('2026-12-21', '10:00'),
      }),
      consultaDePrueba({
        id: 'reciente',
        estado: 'esperando_afiliado',
        estadoDesde: art('2026-12-21', '10:01'),
      }),
    ];
    expect(consultasACerrar({ consultas, ahora })).toEqual(['vieja']);
  });

  it('cierra la resuelta que pasó 7 días sin novedades', () => {
    const consultas = [
      consultaDePrueba({
        id: 'r',
        estado: 'resuelta',
        resueltaEn: art('2026-12-20', '10:00'),
        estadoDesde: art('2026-12-20', '10:00'),
      }),
    ];
    expect(consultasACerrar({ consultas, ahora })).toEqual(['r']);
  });

  it('no cierra las que están en atención, derivadas o ya cerradas', () => {
    const viejo = art('2026-12-01', '10:00');
    const consultas = (
      ['nueva', 'en_atencion', 'derivada', 'escalada', 'respuesta_area', 'cerrada'] as const
    ).map((estado) => consultaDePrueba({ id: estado, estado, estadoDesde: viejo }));
    expect(consultasACerrar({ consultas, ahora })).toEqual([]);
  });

  it('respeta los días configurados', () => {
    const consultas = [
      consultaDePrueba({
        id: 'a',
        estado: 'esperando_afiliado',
        estadoDesde: art('2026-12-26', '10:00'),
      }),
    ];
    expect(consultasACerrar({ consultas, ahora, dias: 7 })).toEqual([]);
    expect(consultasACerrar({ consultas, ahora, dias: 2 })).toEqual(['a']);
  });
});
