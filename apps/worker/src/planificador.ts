import type { crearAccesoPlataforma } from '@plataforma/db/plataforma';
import { sql } from 'drizzle-orm';
import {
  type Dependencias,
  procesarAvisosAAreas,
  procesarCierres,
  procesarVencimientos,
} from './trabajos';

export const TRABAJOS = {
  vencimientos: procesarVencimientos,
  cierres: procesarCierres,
  'avisos-areas': procesarAvisosAAreas,
} as const;
export type NombreTrabajo = keyof typeof TRABAJOS;

// Cada corrida las hace organización por organización con `withOrg`. La lista de organizaciones
// activas es lo único que se lee con el rol de plataforma (solo ids).
export async function organizacionesActivas(
  plataforma: ReturnType<typeof crearAccesoPlataforma>,
): Promise<string[]> {
  const filas = await plataforma.execute<{ id: string }>(
    sql`select id from organizaciones where estado = 'activa'`,
  );
  return filas.map((f) => f.id);
}

export async function ejecutarTrabajo(
  nombre: NombreTrabajo,
  dep: Dependencias,
  orgs: string[],
  registrar: (org: string, error: unknown) => void,
): Promise<Record<string, unknown>> {
  const resultados: Record<string, unknown> = {};
  for (const org of orgs) {
    try {
      resultados[org] = await TRABAJOS[nombre](dep, org);
    } catch (error) {
      // Un fallo en una organización no frena a las demás.
      registrar(org, error);
    }
  }
  return resultados;
}
