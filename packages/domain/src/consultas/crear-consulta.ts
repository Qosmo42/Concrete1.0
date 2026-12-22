import type { Prioridad, TipoPlazo } from '@plataforma/shared';
import type { Calendario } from '../plazos/calendario';
import { calcularPlazo } from '../plazos/plazos';
import { prioridadInicial } from './prioridad';
import type { Consulta } from './tipos';

export type TemaDeConsulta = {
  id: string;
  prioridadDefecto: Prioridad;
  plazoHoras: number | null;
  tipoPlazo: TipoPlazo | null;
};

export function crearConsulta(datos: {
  id: string;
  tema: TemaDeConsulta | null;
  ahora: Date;
  calendario: Calendario;
}): Consulta {
  const prioridad = prioridadInicial(datos.tema);
  return {
    id: datos.id,
    estado: 'nueva',
    prioridad,
    temaId: datos.tema?.id ?? null,
    areaId: null,
    responsableId: null,
    creadaEn: datos.ahora,
    estadoDesde: datos.ahora,
    plazoVenceEn: datos.tema
      ? calcularPlazo({
          prioridad,
          plazoHoras: datos.tema.plazoHoras,
          tipoPlazo: datos.tema.tipoPlazo,
          desde: datos.ahora,
          calendario: datos.calendario,
        })
      : null,
    reabiertaVeces: 0,
    resueltaEn: null,
    cerradaEn: null,
    escaladaEn: null,
  };
}
