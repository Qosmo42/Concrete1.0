import { type EstadoConsulta, TRANSICIONES_CONSULTA } from '@plataforma/shared';
import { ReaperturaFueraDePlazo, SeparacionInvalida, TransicionInvalida } from '../errores';
import type { Consulta } from './tipos';

const DIA_MS = 24 * 3_600_000;

export function puedeTransicionar(desde: EstadoConsulta, hasta: EstadoConsulta): boolean {
  return TRANSICIONES_CONSULTA[desde].includes(hasta);
}

export function transicionar(consulta: Consulta, hasta: EstadoConsulta, ahora: Date): Consulta {
  if (!puedeTransicionar(consulta.estado, hasta)) {
    throw new TransicionInvalida(consulta.estado, hasta);
  }
  // "Reabierta" no es un estado: resuelta → en_atencion cuenta una reapertura.
  const esReapertura = consulta.estado === 'resuelta' && hasta === 'en_atencion';
  return {
    ...consulta,
    estado: hasta,
    estadoDesde: ahora,
    reabiertaVeces: consulta.reabiertaVeces + (esReapertura ? 1 : 0),
    resueltaEn: hasta === 'resuelta' ? ahora : consulta.resueltaEn,
    cerradaEn: hasta === 'cerrada' ? ahora : consulta.cerradaEn,
    escaladaEn: hasta === 'escalada' ? ahora : consulta.escaladaEn,
  };
}

export function reabrir(consulta: Consulta, ahora: Date, diasReapertura = 7): Consulta {
  if (consulta.estado !== 'resuelta') throw new TransicionInvalida(consulta.estado, 'en_atencion');
  const resueltaEn = consulta.resueltaEn ?? consulta.estadoDesde;
  if (ahora.getTime() >= resueltaEn.getTime() + diasReapertura * DIA_MS) {
    throw new ReaperturaFueraDePlazo(diasReapertura);
  }
  return transicionar(consulta, 'en_atencion', ahora);
}

// La operadora decide que el mensaje que reabrió la consulta era otra cosa:
// la original vuelve a resuelta tal como estaba y se arma una consulta nueva.
export function separarReapertura(
  consulta: Consulta,
  ahora: Date,
): { original: Consulta; nueva: Omit<Consulta, 'id'> } {
  if (consulta.estado !== 'en_atencion' || consulta.reabiertaVeces < 1)
    throw new SeparacionInvalida();
  const original: Consulta = {
    ...transicionar(consulta, 'resuelta', ahora),
    resueltaEn: consulta.resueltaEn,
    reabiertaVeces: consulta.reabiertaVeces - 1,
    estadoDesde: consulta.resueltaEn ?? ahora,
  };
  const nueva: Omit<Consulta, 'id'> = {
    estado: 'nueva',
    prioridad: consulta.prioridad,
    temaId: consulta.temaId,
    areaId: null,
    responsableId: null,
    creadaEn: ahora,
    estadoDesde: ahora,
    plazoVenceEn: null,
    reabiertaVeces: 0,
    resueltaEn: null,
    cerradaEn: null,
    escaladaEn: null,
  };
  return { original, nueva };
}
