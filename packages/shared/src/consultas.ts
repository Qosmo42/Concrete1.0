import type { EstadoConsulta } from './enums';

// Única fuente de las transiciones válidas de una consulta.
// La usan packages/domain y, mediante `pnpm --filter @plataforma/db generar:transiciones`,
// el trigger de la base. Una prueba de integración compara ambas.
//
// "Reabierta" no es un estado: reabrir una Resuelta la devuelve a en_atencion
// y suma 1 a `reabierta_veces`.
export const TRANSICIONES_CONSULTA: Readonly<Record<EstadoConsulta, readonly EstadoConsulta[]>> = {
  nueva: ['en_atencion', 'derivada'],
  en_atencion: ['esperando_afiliado', 'derivada', 'resuelta'],
  derivada: ['respuesta_area', 'escalada'],
  escalada: ['derivada', 'en_atencion'],
  respuesta_area: ['esperando_afiliado', 'resuelta', 'derivada', 'en_atencion'],
  esperando_afiliado: ['en_atencion', 'cerrada'],
  resuelta: ['en_atencion', 'cerrada'],
  cerrada: [],
};

export const ESTADO_INICIAL_CONSULTA: EstadoConsulta = 'nueva';
