import { describe, expect, it } from 'vitest';
import { respuestaReporte } from './reportes';

const resumen = {
  creadas: 1,
  resueltas: 0,
  abiertas: 1,
  vencidas: 0,
  reabiertas: 0,
  escaladas: 0,
  medianaResolucionHoras: null,
  medianaPrimeraRespuestaHoras: null,
  cumplimientoPlazoPct: null,
};
const base = {
  filtros: {
    desde: '2026-05-01',
    hasta: '2026-05-02',
    zonaHoraria: 'America/Argentina/Buenos_Aires',
  },
  resumen,
  anterior: null,
  serie: [{ periodo: '2026-05-01', creadas: 1, resueltas: 0 }],
  porEstado: [],
  porTema: [],
  porCanal: [],
  porArea: [],
  porPrioridad: [],
  porOperadora: [{ clave: 'operadora_1', etiqueta: 'Operadora 1', cantidad: 1, resueltas: 0 }],
  mapaCalor: [{ dia: 1, hora: 10, cantidad: 1 }],
  dispersion: [{ mensajes: 3, horas: 2.5, prioridad: 'normal' }],
  histograma: [{ tramo: '1 a 4 h', cantidad: 1 }],
  avisos: { total: 0, porEstado: [] },
  altas: [],
};

describe('respuestaReporte', () => {
  it('acepta la forma del servidor, con y sin datos', () => {
    expect(respuestaReporte.safeParse(base).success).toBe(true);
    expect(
      respuestaReporte.safeParse({
        ...base,
        anterior: { desde: '2026-04-29', hasta: '2026-04-30', resumen },
      }).success,
    ).toBe(true);
  });
  it('rechaza horas del mapa de calor fuera de rango', () => {
    expect(
      respuestaReporte.safeParse({ ...base, mapaCalor: [{ dia: 1, hora: 24, cantidad: 1 }] })
        .success,
    ).toBe(false);
  });
});
