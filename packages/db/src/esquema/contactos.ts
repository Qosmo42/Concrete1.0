import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { afiliados } from './afiliados';
import { bytea, columnaOrgId, columnasBase, referenciaOrg, unicoOrgId } from './columnas';
import {
  accionConsentimientoEnum,
  canalEnum,
  estadoValidacionContactoEnum,
  origenConsentimientoEnum,
  resultadoValidacionEnum,
  tipoConsentimientoEnum,
} from './tipos-enum';

export const contactos = pgTable(
  'contactos',
  {
    ...columnasBase(),
    canal: canalEnum('canal').notNull(),
    idCanal: text('id_canal').notNull(),
    bsuid: text('bsuid'),
    telefonoCif: bytea('telefono_cif'),
    telefonoHash: text('telefono_hash'),
    nombrePerfil: text('nombre_perfil'),
    afiliadoId: uuid('afiliado_id'),
    estadoValidacion: estadoValidacionContactoEnum('estado_validacion')
      .notNull()
      .default('sin_validar'),
    // Cambio de número: el contacto anterior queda de baja y apunta al nuevo.
    reemplazadoPorId: uuid('reemplazado_por_id'),
    dadoDeBajaEn: timestamp('dado_de_baja_en', { withTimezone: true }),
  },
  (t) => [
    unicoOrgId('contactos', t),
    unique('contactos_org_canal_id_canal_uq').on(t.orgId, t.canal, t.idCanal),
    index('contactos_org_telefono_hash_idx').on(t.orgId, t.telefonoHash),
    referenciaOrg('fk_contactos_afiliado', [t.orgId, t.afiliadoId], afiliados),
    foreignKey({
      name: 'fk_contactos_reemplazado_por',
      columns: [t.orgId, t.reemplazadoPorId],
      foreignColumns: [t.orgId, t.id],
    }),
    check(
      'contactos_validado_con_afiliado',
      sql`${t.estadoValidacion} <> 'validado' or ${t.afiliadoId} is not null`,
    ),
  ],
);

// Solo se agregan filas, nunca se editan ni se borran (privilegios: select e insert).
export const consentimientos = pgTable(
  'consentimientos',
  {
    ...columnasBase(),
    contactoId: uuid('contacto_id').notNull(),
    tipo: tipoConsentimientoEnum('tipo').notNull(),
    accion: accionConsentimientoEnum('accion').notNull(),
    origen: origenConsentimientoEnum('origen').notNull(),
    versionTexto: integer('version_texto').notNull(),
    mensajeIdMeta: text('mensaje_id_meta'),
  },
  (t) => [
    referenciaOrg('fk_consentimientos_contacto', [t.orgId, t.contactoId], contactos, 'cascade'),
    index('consentimientos_contacto_idx').on(t.orgId, t.contactoId, t.tipo, t.creadoEn),
  ],
);

export const validaciones = pgTable(
  'validaciones',
  {
    ...columnasBase(),
    contactoId: uuid('contacto_id').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiraEn: timestamp('expira_en', { withTimezone: true }).notNull(),
    usadoEn: timestamp('usado_en', { withTimezone: true }),
    intentos: integer('intentos').notNull().default(0),
    resultado: resultadoValidacionEnum('resultado'),
  },
  (t) => [
    referenciaOrg('fk_validaciones_contacto', [t.orgId, t.contactoId], contactos, 'cascade'),
    check('validaciones_intentos_no_negativos', sql`${t.intentos} >= 0`),
  ],
);

export const etiquetas = pgTable(
  'etiquetas',
  {
    ...columnasBase(),
    nombre: text('nombre').notNull(),
    color: text('color'),
  },
  (t) => [unicoOrgId('etiquetas', t), unique('etiquetas_org_nombre_uq').on(t.orgId, t.nombre)],
);

export const contactoEtiquetas = pgTable(
  'contacto_etiquetas',
  {
    orgId: columnaOrgId(),
    contactoId: uuid('contacto_id').notNull(),
    etiquetaId: uuid('etiqueta_id').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.orgId, t.contactoId, t.etiquetaId] }),
    referenciaOrg('fk_contacto_etiquetas_contacto', [t.orgId, t.contactoId], contactos, 'cascade'),
    referenciaOrg('fk_contacto_etiquetas_etiqueta', [t.orgId, t.etiquetaId], etiquetas, 'cascade'),
  ],
);

export const segmentos = pgTable(
  'segmentos',
  {
    ...columnasBase(),
    nombre: text('nombre').notNull(),
    // Regla sobre zona, empleador y etiquetas (validada con Zod en la API).
    regla: jsonb('regla').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  },
  (t) => [unicoOrgId('segmentos', t), unique('segmentos_org_nombre_uq').on(t.orgId, t.nombre)],
);
