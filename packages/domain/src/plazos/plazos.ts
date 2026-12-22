import type { Prioridad, TipoPlazo } from '@plataforma/shared';
import type { Calendario } from './calendario';
import { sumarHorasHabiles } from './horas-habiles';

const HORA_MS = 3_600_000;

// Si el tema no define el tipo: normales en horas hábiles, urgentes en horas corridas.
export function tipoPlazoEfectivo(datos: {
  prioridad: Prioridad;
  tipoPlazo: TipoPlazo | null;
}): TipoPlazo {
  if (datos.tipoPlazo) return datos.tipoPlazo;
  return datos.prioridad === 'urgente' ? 'corridas' : 'habiles';
}

export function calcularPlazo(datos: {
  prioridad: Prioridad;
  plazoHoras: number | null;
  tipoPlazo: TipoPlazo | null;
  desde: Date;
  calendario: Calendario;
}): Date | null {
  if (datos.plazoHoras === null) return null;
  return tipoPlazoEfectivo(datos) === 'corridas'
    ? new Date(datos.desde.getTime() + datos.plazoHoras * HORA_MS)
    : sumarHorasHabiles(datos.desde, datos.plazoHoras, datos.calendario);
}

export function plazoVencido(plazo: Date | null, ahora: Date): boolean {
  return plazo !== null && ahora.getTime() > plazo.getTime();
}
