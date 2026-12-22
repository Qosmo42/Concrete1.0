import type { ResultadoValidacion } from '@plataforma/shared';

export const MAX_INTENTOS_VALIDACION = 5;
// Código de la respuesta pública: siempre el mismo, para no revelar si el DNI existe.
// La interfaz lo traduce a "Recibimos tus datos"; la operadora ve el resultado real.
export const RESPUESTA_PUBLICA_VALIDACION = 'recibida';

export type EstadoValidacion = { expiraEn: Date; usadoEn: Date | null; intentos: number };

export function evaluarValidacion(datos: {
  validacion: EstadoValidacion;
  ahora: Date;
  dniCoincide: boolean;
}): {
  validacion: EstadoValidacion;
  resultado: ResultadoValidacion;
  respuestaPublica: typeof RESPUESTA_PUBLICA_VALIDACION;
} {
  const { validacion, ahora } = datos;
  const bloqueado =
    validacion.usadoEn !== null ||
    ahora.getTime() > validacion.expiraEn.getTime() ||
    validacion.intentos >= MAX_INTENTOS_VALIDACION;
  if (bloqueado) {
    return { validacion, resultado: 'bloqueado', respuestaPublica: RESPUESTA_PUBLICA_VALIDACION };
  }
  const intentos = validacion.intentos + 1;
  if (datos.dniCoincide) {
    return {
      validacion: { ...validacion, intentos, usadoEn: ahora },
      resultado: 'validado',
      respuestaPublica: RESPUESTA_PUBLICA_VALIDACION,
    };
  }
  return {
    validacion: { ...validacion, intentos },
    resultado: 'no_encontrado',
    respuestaPublica: RESPUESTA_PUBLICA_VALIDACION,
  };
}
