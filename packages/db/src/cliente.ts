import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as esquema from './esquema';

export type BaseDatos = ReturnType<typeof crearBase>;
export type Tx = Parameters<Parameters<BaseDatos['transaction']>[0]>[0];

export function crearBase(url: string, max = 10) {
  const cliente = postgres(url, { max, onnotice: () => undefined });
  const base = drizzle(cliente, { schema: esquema });
  return Object.assign(base, { cerrar: () => cliente.end({ timeout: 5 }) });
}
