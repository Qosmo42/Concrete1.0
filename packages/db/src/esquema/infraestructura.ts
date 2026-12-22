import { index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { mensajes } from './atencion';
import { bytea, columnasBase, referenciaOrg } from './columnas';
import { usuarios } from './organizaciones';
import { canalEnum, estadoCuentaCanalEnum } from './tipos-enum';

// Mapea el webhook a la organización. (canal, id_externo) es único en toda la plataforma.
export const cuentasCanal = pgTable(
  'cuentas_canal',
  {
    ...columnasBase(),
    canal: canalEnum('canal').notNull(),
    idExterno: text('id_externo').notNull(),
    tokenCif: bytea('token_cif'),
    estado: estadoCuentaCanalEnum('estado').notNull().default('activa'),
  },
  (t) => [unique('cuentas_canal_canal_id_externo_uq').on(t.canal, t.idExterno)],
);

// Idempotencia de entrada: el evento se guarda antes de procesarse.
export const eventosMeta = pgTable(
  'eventos_meta',
  {
    ...columnasBase(),
    idEvento: text('id_evento').notNull().unique(),
    canal: canalEnum('canal').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    recibidoEn: timestamp('recibido_en', { withTimezone: true }).notNull().defaultNow(),
    procesadoEn: timestamp('procesado_en', { withTimezone: true }),
    error: text('error'),
  },
  (t) => [index('eventos_meta_pendientes_idx').on(t.orgId, t.procesadoEn)],
);

// Idempotencia de salida.
export const envios = pgTable(
  'envios',
  {
    ...columnasBase(),
    claveIdempotencia: text('clave_idempotencia').notNull().unique(),
    mensajeId: uuid('mensaje_id'),
    intentos: integer('intentos').notNull().default(0),
    ultimoError: text('ultimo_error'),
    enviadoEn: timestamp('enviado_en', { withTimezone: true }),
  },
  (t) => [
    unique('envios_org_id_id_uq').on(t.orgId, t.id),
    referenciaOrg('fk_envios_mensaje', [t.orgId, t.mensajeId], mensajes),
  ],
);

// Solo se agregan filas (privilegios: select e insert).
export const auditoria = pgTable(
  'auditoria',
  {
    ...columnasBase(),
    usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
    accion: text('accion').notNull(),
    entidad: text('entidad').notNull(),
    entidadId: text('entidad_id'),
    detalle: jsonb('detalle').$type<Record<string, unknown>>(),
    ip: text('ip'),
  },
  (t) => [index('auditoria_org_fecha_idx').on(t.orgId, t.creadoEn.desc())],
);
