import type { Calendario } from './calendario';
import { esHorarioHabil, fechaLocal } from './horas-habiles';

// Una sola vez por conversación y por día, contando el día en la zona de la organización.
export function debeResponderFueraDeHorario(datos: {
  ahora: Date;
  calendario: Calendario;
  ultimaRespuestaAutomaticaEn: Date | null;
}): boolean {
  if (esHorarioHabil(datos.ahora, datos.calendario)) return false;
  if (datos.ultimaRespuestaAutomaticaEn === null) return true;
  const zona = datos.calendario.zonaHoraria;
  return fechaLocal(datos.ultimaRespuestaAutomaticaEn, zona) !== fechaLocal(datos.ahora, zona);
}
