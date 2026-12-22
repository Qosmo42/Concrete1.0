import { describe, expect, it } from 'vitest';
import { art, CALENDARIO, consultaDePrueba } from '../pruebas/fixtures';
import { evaluarVencimientos, ordenarBandeja } from './escalamiento';

const con = (
  cambios: Parameters<typeof consultaDePrueba>[0],
  derivacionPlazoVenceEn: Date | null = null,
) => ({
  ...consultaDePrueba(cambios),
  derivacionPlazoVenceEn,
});

describe('escalamiento cuando vence el plazo del área', () => {
  const ahora = art('2026-12-22', '12:00');

  it('una derivación vencida se escala', () => {
    const acciones = evaluarVencimientos({
      consultas: [con({ id: 'a', estado: 'derivada' }, art('2026-12-22', '09:00'))],
      ahora,
      calendario: CALENDARIO,
    });
    expect(acciones).toEqual([{ tipo: 'escalar', consultaId: 'a' }]);
  });

  it('una derivación dentro de plazo no se toca', () => {
    expect(
      evaluarVencimientos({
        consultas: [con({ id: 'a', estado: 'derivada' }, art('2026-12-22', '15:00'))],
        ahora,
        calendario: CALENDARIO,
      }),
    ).toEqual([]);
  });

  it('no re-escala lo que ya está escalado, ni toca resueltas o cerradas', () => {
    const vencida = art('2026-12-21', '09:00');
    expect(
      evaluarVencimientos({
        consultas: [
          con({ id: 'a', estado: 'escalada' }, vencida),
          con({ id: 'b', estado: 'resuelta', plazoVenceEn: vencida }),
          con({ id: 'c', estado: 'cerrada', plazoVenceEn: vencida }),
        ],
        ahora,
        calendario: CALENDARIO,
      }),
    ).toEqual([]);
  });

  it('solo escala las derivadas: una en atención vencida no se escala', () => {
    expect(
      evaluarVencimientos({
        consultas: [
          con({ id: 'a', estado: 'en_atencion', plazoVenceEn: art('2026-12-22', '09:00') }),
        ],
        ahora,
        calendario: CALENDARIO,
      }),
    ).toEqual([]);
  });
});

describe('urgente que vence fuera de horario', () => {
  it('avisa a la administración (y escala si estaba derivada)', () => {
    // Vence sábado 10:00, fuera de horario; hoy es lunes.
    const vence = art('2026-12-19', '10:00');
    const acciones = evaluarVencimientos({
      consultas: [
        con({ id: 'u1', estado: 'derivada', prioridad: 'urgente', plazoVenceEn: vence }, vence),
        con({ id: 'u2', estado: 'en_atencion', prioridad: 'urgente', plazoVenceEn: vence }),
      ],
      ahora: art('2026-12-21', '08:30'),
      calendario: CALENDARIO,
    });
    expect(acciones).toContainEqual({ tipo: 'escalar', consultaId: 'u1' });
    expect(acciones).toContainEqual({
      tipo: 'avisar_administracion',
      consultaId: 'u1',
      motivo: 'urgente_vencida_fuera_de_horario',
    });
    expect(acciones).toContainEqual({
      tipo: 'avisar_administracion',
      consultaId: 'u2',
      motivo: 'urgente_vencida_fuera_de_horario',
    });
  });

  it('una urgente que vence dentro del horario solo escala si está derivada', () => {
    const vence = art('2026-12-22', '10:00');
    const acciones = evaluarVencimientos({
      consultas: [
        con({ id: 'u2', estado: 'en_atencion', prioridad: 'urgente', plazoVenceEn: vence }),
      ],
      ahora: art('2026-12-22', '11:00'),
      calendario: CALENDARIO,
    });
    expect(acciones).toEqual([]);
  });

  it('una normal que vence fuera de horario no avisa', () => {
    const vence = art('2026-12-19', '10:00');
    expect(
      evaluarVencimientos({
        consultas: [
          con({ id: 'n', estado: 'en_atencion', prioridad: 'normal', plazoVenceEn: vence }),
        ],
        ahora: art('2026-12-21', '09:00'),
        calendario: CALENDARIO,
      }),
    ).toEqual([]);
  });
});

describe('orden de la bandeja', () => {
  const ahora = art('2026-12-21', '09:00');
  const ids = (consultas: ReturnType<typeof con>[]) =>
    ordenarBandeja(consultas, ahora, CALENDARIO).map((c) => c.id);

  it('arriba de todo: urgentes vencidas fuera de horario; luego urgentes, vencidas y el resto', () => {
    const lista = [
      con({ id: 'normal', prioridad: 'normal', plazoVenceEn: art('2026-12-23', '10:00') }),
      con({ id: 'vencida', prioridad: 'normal', plazoVenceEn: art('2026-12-20', '10:00') }),
      con({ id: 'urgente', prioridad: 'urgente', plazoVenceEn: art('2026-12-21', '13:00') }),
      con({ id: 'urgente-fuera', prioridad: 'urgente', plazoVenceEn: art('2026-12-19', '10:00') }),
    ];
    expect(ids(lista)).toEqual(['urgente-fuera', 'urgente', 'vencida', 'normal']);
  });

  it('las cerradas y resueltas van al final y no suben aunque tengan plazo viejo', () => {
    const lista = [
      con({
        id: 'cerrada',
        estado: 'cerrada',
        prioridad: 'urgente',
        plazoVenceEn: art('2026-12-18', '10:00'),
      }),
      con({ id: 'abierta', estado: 'en_atencion', plazoVenceEn: art('2026-12-23', '10:00') }),
    ];
    expect(ids(lista)).toEqual(['abierta', 'cerrada']);
  });

  it('dentro de un mismo grupo, el plazo más cercano primero', () => {
    const lista = [
      con({ id: 'b', plazoVenceEn: art('2026-12-24', '10:00') }),
      con({ id: 'a', plazoVenceEn: art('2026-12-22', '10:00') }),
      con({ id: 'sin-plazo', plazoVenceEn: null }),
    ];
    expect(ids(lista)).toEqual(['a', 'b', 'sin-plazo']);
  });
});
