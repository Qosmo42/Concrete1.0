import type { Consulta } from '../consultas/tipos';
import type { Calendario } from '../plazos/calendario';

// Lunes a viernes de 8 a 16 en Argentina (UTC-3, sin horario de verano).
// 2026-12-21 es lunes; 2026-12-25 (viernes) es feriado.
export const CALENDARIO: Calendario = {
  zonaHoraria: 'America/Argentina/Buenos_Aires',
  horarios: [1, 2, 3, 4, 5].map((dia) => ({ dia, desde: '08:00', hasta: '16:00' })),
  feriados: ['2026-12-25'],
};

// Hora local de Argentina a instante UTC: art('2026-12-21', '09:00').
export function art(fecha: string, hora: string): Date {
  return new Date(`${fecha}T${hora}:00-03:00`);
}

export function consultaDePrueba(cambios: Partial<Consulta> = {}): Consulta {
  const base = art('2026-12-21', '09:00');
  return {
    id: 'c-1',
    estado: 'nueva',
    prioridad: 'normal',
    temaId: null,
    areaId: null,
    responsableId: null,
    creadaEn: base,
    estadoDesde: base,
    plazoVenceEn: null,
    reabiertaVeces: 0,
    resueltaEn: null,
    cerradaEn: null,
    escaladaEn: null,
    ...cambios,
  };
}
