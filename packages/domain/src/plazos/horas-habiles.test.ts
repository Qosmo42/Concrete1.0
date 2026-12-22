import { describe, expect, it } from 'vitest';
import { ConfiguracionInvalida } from '../errores';
import { art, CALENDARIO } from '../pruebas/fixtures';
import { esHorarioHabil, sumarHorasHabiles } from './horas-habiles';

describe('esHorarioHabil', () => {
  it('dentro del horario sí; el cierre es exclusivo', () => {
    expect(esHorarioHabil(art('2026-12-21', '08:00'), CALENDARIO)).toBe(true);
    expect(esHorarioHabil(art('2026-12-21', '12:00'), CALENDARIO)).toBe(true);
    expect(esHorarioHabil(art('2026-12-21', '16:00'), CALENDARIO)).toBe(false);
    expect(esHorarioHabil(art('2026-12-21', '07:59'), CALENDARIO)).toBe(false);
  });
  it('fines de semana y feriados no son hábiles', () => {
    expect(esHorarioHabil(art('2026-12-19', '10:00'), CALENDARIO)).toBe(false); // sábado
    expect(esHorarioHabil(art('2026-12-20', '10:00'), CALENDARIO)).toBe(false); // domingo
    expect(esHorarioHabil(art('2026-12-25', '10:00'), CALENDARIO)).toBe(false); // feriado
  });
  it('usa la zona horaria de la organización, no la del servidor', () => {
    const utc = new Date('2026-12-21T11:00:00Z'); // 08:00 en Argentina
    expect(esHorarioHabil(utc, CALENDARIO)).toBe(true);
    expect(esHorarioHabil(utc, { ...CALENDARIO, zonaHoraria: 'Asia/Tokyo' })).toBe(false); // 20:00 allá
  });
});

describe('sumarHorasHabiles', () => {
  it('dentro del mismo día', () => {
    expect(sumarHorasHabiles(art('2026-12-21', '09:00'), 4, CALENDARIO)).toEqual(
      art('2026-12-21', '13:00'),
    );
  });
  it('0 horas devuelve el mismo instante', () => {
    const desde = art('2026-12-21', '09:00');
    expect(sumarHorasHabiles(desde, 0, CALENDARIO)).toEqual(desde);
  });
  it('cruza al día siguiente', () => {
    expect(sumarHorasHabiles(art('2026-12-21', '14:00'), 4, CALENDARIO)).toEqual(
      art('2026-12-22', '10:00'),
    );
  });
  it('un día completo de 8 horas termina al cierre', () => {
    expect(sumarHorasHabiles(art('2026-12-21', '08:00'), 8, CALENDARIO)).toEqual(
      art('2026-12-21', '16:00'),
    );
  });
  it('24 horas hábiles son tres jornadas', () => {
    expect(sumarHorasHabiles(art('2026-12-21', '08:00'), 24, CALENDARIO)).toEqual(
      art('2026-12-23', '16:00'),
    );
  });
  it('salta el fin de semana', () => {
    expect(sumarHorasHabiles(art('2026-12-18', '15:00'), 3, CALENDARIO)).toEqual(
      art('2026-12-21', '10:00'),
    );
  });
  it('si empieza en fin de semana, cuenta desde la próxima apertura', () => {
    expect(sumarHorasHabiles(art('2026-12-19', '11:00'), 2, CALENDARIO)).toEqual(
      art('2026-12-21', '10:00'),
    );
  });
  it('si empieza antes de abrir, cuenta desde la apertura', () => {
    expect(sumarHorasHabiles(art('2026-12-21', '06:00'), 1, CALENDARIO)).toEqual(
      art('2026-12-21', '09:00'),
    );
  });
  it('si empieza después de cerrar, cuenta desde la apertura del día hábil siguiente', () => {
    expect(sumarHorasHabiles(art('2026-12-21', '18:00'), 1, CALENDARIO)).toEqual(
      art('2026-12-22', '09:00'),
    );
  });
  it('salta los feriados', () => {
    // Jueves 24 15:00 + 3 h: 1 h el jueves; el viernes 25 es feriado; sigue el lunes 28.
    expect(sumarHorasHabiles(art('2026-12-24', '15:00'), 3, CALENDARIO)).toEqual(
      art('2026-12-28', '10:00'),
    );
  });
  it('admite fracciones de hora', () => {
    expect(sumarHorasHabiles(art('2026-12-21', '09:00'), 1.5, CALENDARIO)).toEqual(
      art('2026-12-21', '10:30'),
    );
  });
  it('soporta varios tramos en un día (turno partido)', () => {
    const partido = {
      ...CALENDARIO,
      horarios: [
        { dia: 1, desde: '08:00', hasta: '12:00' },
        { dia: 1, desde: '14:00', hasta: '18:00' },
      ],
    };
    expect(sumarHorasHabiles(art('2026-12-21', '11:00'), 2, partido)).toEqual(
      art('2026-12-21', '15:00'),
    );
  });
  it('sin horarios configurados es un error de configuración', () => {
    expect(() =>
      sumarHorasHabiles(art('2026-12-21', '09:00'), 1, { ...CALENDARIO, horarios: [] }),
    ).toThrow(ConfiguracionInvalida);
  });
  it('rechaza horas negativas', () => {
    expect(() => sumarHorasHabiles(art('2026-12-21', '09:00'), -1, CALENDARIO)).toThrow();
  });
});
