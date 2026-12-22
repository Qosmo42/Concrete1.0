import { date, index, integer, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { bytea, columnasBase, referenciaOrg, unicoOrgId } from './columnas';
import { usuarios } from './organizaciones';
import { estadoAfiliadoEnum, preferenciaContactoEnum } from './tipos-enum';

// El nombre de la entidad es fijo; la etiqueta que ve el usuario sale de `etiquetas_ui`.
export const afiliados = pgTable(
  'afiliados',
  {
    ...columnasBase(),
    numero: text('numero'),
    dniCif: bytea('dni_cif').notNull(),
    dniHash: text('dni_hash').notNull(),
    nombre: text('nombre').notNull(),
    empleador: text('empleador'),
    zona: text('zona'),
    fechaAfiliacion: date('fecha_afiliacion', { mode: 'string' }),
    estado: estadoAfiliadoEnum('estado').notNull().default('activo'),
    preferenciaContacto: preferenciaContactoEnum('preferencia_contacto')
      .notNull()
      .default('whatsapp'),
    email: text('email'),
    telefonoAltCif: bytea('telefono_alt_cif'),
  },
  (t) => [unicoOrgId('afiliados', t), unique('afiliados_org_dni_hash_uq').on(t.orgId, t.dniHash)],
);

export const importaciones = pgTable(
  'importaciones',
  {
    ...columnasBase(),
    archivo: text('archivo').notNull(),
    filas: integer('filas').notNull().default(0),
    altas: integer('altas').notNull().default(0),
    cambios: integer('cambios').notNull().default(0),
    bajas: integer('bajas').notNull().default(0),
    usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
  },
  (t) => [unicoOrgId('importaciones', t)],
);

export const afiliadosHistorial = pgTable(
  'afiliados_historial',
  {
    ...columnasBase(),
    afiliadoId: uuid('afiliado_id').notNull(),
    importacionId: uuid('importacion_id'),
    campo: text('campo').notNull(),
    valorAnterior: text('valor_anterior'),
    valorNuevo: text('valor_nuevo'),
  },
  (t) => [
    referenciaOrg('fk_afiliados_historial_afiliado', [t.orgId, t.afiliadoId], afiliados, 'cascade'),
    referenciaOrg('fk_afiliados_historial_importacion', [t.orgId, t.importacionId], importaciones),
    index('afiliados_historial_afiliado_idx').on(t.orgId, t.afiliadoId),
  ],
);
