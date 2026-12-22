import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { type BaseDatos, crearBase, type Tx } from './cliente';

const uuidSchema = z.string().uuid();

export type ConOrg = <T>(orgId: string, fn: (tx: Tx) => Promise<T>) => Promise<T>;

export function crearConOrg(base: BaseDatos): ConOrg {
  return async (orgId, fn) => {
    const org = uuidSchema.parse(orgId);
    return base.transaction(async (tx) => {
      // `true`: el valor vale solo dentro de esta transacción.
      await tx.execute(sql`select set_config('app.org_id', ${org}, true)`);
      return fn(tx);
    });
  };
}

export type Marca = {
  org_id: string;
  nombre: string;
  nombre_producto: string | null;
  logo_url: string | null;
  favicon_url: string | null;
  color_principal: string;
  color_acento: string;
  etiquetas_ui: Record<string, string>;
  zona_horaria: string;
};

// Acceso de la aplicación (rol `app`). `withOrg` es la única forma de tocar tablas de negocio;
// las tres funciones de resolución son lo único que corre antes de conocer la organización.
export function crearAcceso(urlApp: string, max = 10) {
  const base = crearBase(urlApp, max);
  return {
    withOrg: crearConOrg(base),
    async resolverOrganizacion(clave: string): Promise<string | null> {
      const filas = await base.execute<{ org_id: string | null }>(
        sql`select resolver_organizacion(${clave}) as org_id`,
      );
      return filas[0]?.org_id ?? null;
    },
    async resolverCuentaCanal(canal: string, idExterno: string): Promise<string | null> {
      const filas = await base.execute<{ org_id: string | null }>(
        sql`select resolver_cuenta_canal(${canal}::canal, ${idExterno}) as org_id`,
      );
      return filas[0]?.org_id ?? null;
    },
    async resolverValidacion(tokenHash: string): Promise<Marca | null> {
      const filas = await base.execute<Marca>(sql`select * from resolver_validacion(${tokenHash})`);
      return filas[0] ?? null;
    },
    cerrar: () => base.cerrar(),
  };
}

let accesoGlobal: ReturnType<typeof crearAcceso> | undefined;

function acceso() {
  if (!accesoGlobal) {
    const url = process.env.APP_DATABASE_URL;
    if (!url) throw new Error('Falta APP_DATABASE_URL');
    accesoGlobal = crearAcceso(url);
  }
  return accesoGlobal;
}

export const withOrg: ConOrg = (orgId, fn) => acceso().withOrg(orgId, fn);
export const resolverOrganizacion = (clave: string) => acceso().resolverOrganizacion(clave);
export const resolverCuentaCanal = (canal: string, idExterno: string) =>
  acceso().resolverCuentaCanal(canal, idExterno);
export const resolverValidacion = (tokenHash: string) => acceso().resolverValidacion(tokenHash);
