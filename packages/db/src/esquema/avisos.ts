import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { columnasBase, referenciaOrg, unicoOrgId } from './columnas';
import { contactos, segmentos } from './contactos';
import { envios } from './infraestructura';
import { usuarios } from './organizaciones';
import {
  categoriaPlantillaEnum,
  categoriaUsoEnum,
  estadoAprobacionPlantillaEnum,
  estadoAvisoEnum,
  estadoDestinatarioEnum,
} from './tipos-enum';

export const plantillas = pgTable(
  'plantillas',
  {
    ...columnasBase(),
    nombreMeta: text('nombre_meta').notNull(),
    idioma: text('idioma').notNull().default('es_AR'),
    // Categoría que aprobó Meta: el cupo se calcula sobre esta.
    categoria: categoriaPlantillaEnum('categoria').notNull(),
    estadoAprobacion: estadoAprobacionPlantillaEnum('estado_aprobacion')
      .notNull()
      .default('pendiente'),
    cuerpo: text('cuerpo').notNull(),
    variables: jsonb('variables').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  },
  (t) => [
    unicoOrgId('plantillas', t),
    unique('plantillas_org_nombre_idioma_uq').on(t.orgId, t.nombreMeta, t.idioma),
  ],
);

export const avisos = pgTable(
  'avisos',
  {
    ...columnasBase(),
    titulo: text('titulo').notNull(),
    plantillaId: uuid('plantilla_id').notNull(),
    segmentoId: uuid('segmento_id'),
    valoresVariables: jsonb('valores_variables')
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    programadoPara: timestamp('programado_para', { withTimezone: true }),
    estado: estadoAvisoEnum('estado').notNull().default('borrador'),
    // Si este envío descuenta del cupo mensual.
    cuentaCupo: boolean('cuenta_cupo').notNull().default(true),
    creadoPor: uuid('creado_por').references(() => usuarios.id, { onDelete: 'set null' }),
  },
  (t) => [
    unicoOrgId('avisos', t),
    referenciaOrg('fk_avisos_plantilla', [t.orgId, t.plantillaId], plantillas),
    referenciaOrg('fk_avisos_segmento', [t.orgId, t.segmentoId], segmentos),
  ],
);

export const avisoDestinatarios = pgTable(
  'aviso_destinatarios',
  {
    ...columnasBase(),
    avisoId: uuid('aviso_id').notNull(),
    contactoId: uuid('contacto_id').notNull(),
    envioId: uuid('envio_id'),
    estado: estadoDestinatarioEnum('estado').notNull().default('pendiente'),
    costoEstimado: numeric('costo_estimado', { precision: 12, scale: 4 }),
  },
  (t) => [
    unique('aviso_destinatarios_aviso_contacto_uq').on(t.orgId, t.avisoId, t.contactoId),
    referenciaOrg('fk_aviso_destinatarios_aviso', [t.orgId, t.avisoId], avisos, 'cascade'),
    referenciaOrg('fk_aviso_destinatarios_contacto', [t.orgId, t.contactoId], contactos),
    referenciaOrg('fk_aviso_destinatarios_envio', [t.orgId, t.envioId], envios),
    index('aviso_destinatarios_estado_idx').on(t.orgId, t.avisoId, t.estado),
  ],
);

export const publicacionesCanal = pgTable('publicaciones_canal', {
  ...columnasBase(),
  texto: text('texto').notNull(),
  publicadoEn: timestamp('publicado_en', { withTimezone: true }).notNull().defaultNow(),
  usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
});

export const usoMensajeria = pgTable(
  'uso_mensajeria',
  {
    ...columnasBase(),
    // Primer día del mes en UTC.
    mes: date('mes', { mode: 'string' }).notNull(),
    categoria: categoriaUsoEnum('categoria').notNull(),
    cantidad: integer('cantidad').notNull().default(0),
    costo: numeric('costo', { precision: 12, scale: 4 }).notNull().default('0'),
  },
  (t) => [
    unique('uso_mensajeria_org_mes_categoria_uq').on(t.orgId, t.mes, t.categoria),
    check('uso_mensajeria_cantidad_no_negativa', sql`${t.cantidad} >= 0`),
  ],
);
