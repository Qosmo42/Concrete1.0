import type { AnyPgColumn, AnyPgTable } from 'drizzle-orm/pg-core';
import { customType, foreignKey, unique, uuid } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';
import { marcasDeTiempo, organizaciones } from './organizaciones';

export const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const columnaId = () =>
  uuid('id')
    .primaryKey()
    .$defaultFn(() => uuidv7());

export const columnaOrgId = () =>
  uuid('org_id')
    .notNull()
    .references(() => organizaciones.id, { onDelete: 'cascade' });

// Columnas comunes de toda tabla de negocio (Doc 4).
export const columnasBase = () => ({
  id: columnaId(),
  orgId: columnaOrgId(),
  ...marcasDeTiempo(),
});

type ConOrgYId = AnyPgTable & { orgId: AnyPgColumn; id: AnyPgColumn };

// Clave única (org_id, id): permite referencias compuestas que impiden apuntar
// a una fila de otra organización, aunque la política RLS no lo vea.
export const unicoOrgId = (nombreTabla: string, t: { orgId: AnyPgColumn; id: AnyPgColumn }) =>
  unique(`${nombreTabla}_org_id_id_uq`).on(t.orgId, t.id);

export function referenciaOrg(
  nombre: string,
  columnas: [AnyPgColumn, AnyPgColumn],
  padre: ConOrgYId,
  onDelete: 'cascade' | 'no action' = 'no action',
) {
  return foreignKey({
    name: nombre,
    columns: columnas,
    foreignColumns: [padre.orgId, padre.id],
  }).onDelete(onDelete);
}
