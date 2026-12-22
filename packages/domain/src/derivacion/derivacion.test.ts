import { describe, expect, it } from 'vitest';
import { NotaObligatoria, RespuestaVacia, TransicionInvalida } from '../errores';
import { art, CALENDARIO, consultaDePrueba } from '../pruebas/fixtures';
import {
  derivarConsulta,
  escalarConsulta,
  registrarRespuestaArea,
  revisarYEnviar,
} from './derivacion';

const ahora = art('2026-12-21', '10:00');
const datos = {
  areaId: 'area-legal',
  responsableId: 'u-9',
  nota: 'Revisar el telegrama.',
  plazoHoras: 24,
  tipoPlazo: null,
  calendario: CALENDARIO,
};

describe('derivar una consulta', () => {
  it('pasa a derivada, fija el área y calcula el plazo del área', () => {
    const { consulta, derivacion } = derivarConsulta({
      consulta: consultaDePrueba({ estado: 'en_atencion' }),
      ahora,
      ...datos,
    });
    expect(consulta).toMatchObject({ estado: 'derivada', areaId: 'area-legal' });
    expect(derivacion).toMatchObject({
      areaId: 'area-legal',
      responsableId: 'u-9',
      nota: 'Revisar el telegrama.',
      respuesta: null,
      plazoVenceEn: art('2026-12-24', '10:00'),
    });
  });

  it('también se puede derivar desde nueva', () => {
    expect(
      derivarConsulta({ consulta: consultaDePrueba({ estado: 'nueva' }), ahora, ...datos }).consulta
        .estado,
    ).toBe('derivada');
  });

  it('la nota interna es obligatoria', () => {
    for (const nota of ['', '   ']) {
      expect(() =>
        derivarConsulta({
          consulta: consultaDePrueba({ estado: 'en_atencion' }),
          ahora,
          ...datos,
          nota,
        }),
      ).toThrow(NotaObligatoria);
    }
  });

  it('no se puede derivar una consulta cerrada o resuelta', () => {
    for (const estado of ['cerrada', 'resuelta', 'esperando_afiliado'] as const) {
      expect(() =>
        derivarConsulta({ consulta: consultaDePrueba({ estado }), ahora, ...datos }),
      ).toThrow(TransicionInvalida);
    }
  });

  it('una escalada se deriva a otra persona', () => {
    const { consulta, derivacion } = derivarConsulta({
      consulta: consultaDePrueba({ estado: 'escalada' }),
      ahora,
      ...datos,
      responsableId: 'u-10',
    });
    expect(consulta.estado).toBe('derivada');
    expect(derivacion.responsableId).toBe('u-10');
  });

  it('una respuesta incompleta se devuelve al área', () => {
    expect(
      derivarConsulta({ consulta: consultaDePrueba({ estado: 'respuesta_area' }), ahora, ...datos })
        .consulta.estado,
    ).toBe('derivada');
  });

  it('una urgente usa horas corridas por defecto', () => {
    const { derivacion } = derivarConsulta({
      consulta: consultaDePrueba({ estado: 'en_atencion', prioridad: 'urgente' }),
      ahora: art('2026-12-19', '10:00'),
      ...datos,
      plazoHoras: 4,
    });
    expect(derivacion.plazoVenceEn).toEqual(art('2026-12-19', '14:00'));
  });
});

describe('circuito de revisión', () => {
  const derivada = () =>
    derivarConsulta({ consulta: consultaDePrueba({ estado: 'en_atencion' }), ahora, ...datos });

  it('el área responde y la consulta pasa a respuesta del área', () => {
    const { consulta, derivacion } = derivada();
    const respuesta = registrarRespuestaArea({
      consulta,
      derivacion,
      respuesta: 'Ya lo revisamos.',
      ahora: art('2026-12-21', '15:00'),
    });
    expect(respuesta.consulta.estado).toBe('respuesta_area');
    expect(respuesta.derivacion).toMatchObject({
      respuesta: 'Ya lo revisamos.',
      respondidaEn: art('2026-12-21', '15:00'),
    });
  });

  it('la respuesta no puede estar vacía', () => {
    const { consulta, derivacion } = derivada();
    expect(() => registrarRespuestaArea({ consulta, derivacion, respuesta: '  ', ahora })).toThrow(
      RespuestaVacia,
    );
  });

  it('solo se responde una consulta derivada', () => {
    const { derivacion } = derivada();
    expect(() =>
      registrarRespuestaArea({
        consulta: consultaDePrueba({ estado: 'en_atencion' }),
        derivacion,
        respuesta: 'x',
        ahora,
      }),
    ).toThrow(TransicionInvalida);
  });

  it('la operadora revisa y envía: queda esperando al afiliado, con quién revisó', () => {
    const { consulta, derivacion } = derivada();
    const respondida = registrarRespuestaArea({ consulta, derivacion, respuesta: 'Listo.', ahora });
    const enviada = revisarYEnviar({
      ...respondida,
      revisorId: 'u-op',
      ahora: art('2026-12-21', '16:00'),
      resolver: false,
    });
    expect(enviada.consulta.estado).toBe('esperando_afiliado');
    expect(enviada.derivacion).toMatchObject({
      revisadaPor: 'u-op',
      revisadaEn: art('2026-12-21', '16:00'),
    });
  });

  it('o la deja resuelta', () => {
    const { consulta, derivacion } = derivada();
    const respondida = registrarRespuestaArea({ consulta, derivacion, respuesta: 'Listo.', ahora });
    expect(
      revisarYEnviar({ ...respondida, revisorId: 'u-op', ahora, resolver: true }).consulta.estado,
    ).toBe('resuelta');
  });

  it('no se revisa una derivación que el área todavía no respondió', () => {
    const { consulta, derivacion } = derivada();
    expect(() =>
      revisarYEnviar({ consulta, derivacion, revisorId: 'u-op', ahora, resolver: false }),
    ).toThrow();
  });
});

describe('escalar', () => {
  it('una derivada pasa a escalada', () => {
    const escalada = escalarConsulta({ consulta: consultaDePrueba({ estado: 'derivada' }), ahora });
    expect(escalada).toMatchObject({ estado: 'escalada', escaladaEn: ahora });
  });
  it('no se escala lo que no está derivado', () => {
    expect(() =>
      escalarConsulta({ consulta: consultaDePrueba({ estado: 'en_atencion' }), ahora }),
    ).toThrow(TransicionInvalida);
  });
});
