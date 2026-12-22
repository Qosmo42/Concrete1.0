import { inject } from 'vitest';
import { crearAcceso } from '../src/con-org';

export const A = 'comercio-litoral';
export const B = 'mutual-parana';

export function orgId(slug: string): string {
  const id = inject('orgs')[slug];
  if (!id) throw new Error(`Organización de prueba inexistente: ${slug}`);
  return id;
}

export function crearAccesoDePrueba() {
  return crearAcceso(inject('urls').app, 4);
}

// Texto completo de un error, incluida la causa que envuelve Drizzle.
export function textoDeError(error: unknown): string {
  const partes: string[] = [];
  let actual: unknown = error;
  while (actual instanceof Error) {
    partes.push(actual.message);
    actual = actual.cause;
  }
  return partes.join(' | ');
}

export async function capturarError(accion: () => Promise<unknown>): Promise<string> {
  try {
    await accion();
  } catch (error) {
    return textoDeError(error);
  }
  throw new Error('Se esperaba un error y la operación se completó');
}
