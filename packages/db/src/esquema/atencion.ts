import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { columnasBase, referenciaOrg, unicoOrgId } from './columnas';
import { areas, temas } from './configuracion';
import { contactos } from './contactos';
import { usuarios } from './organizaciones';
import {
  canalEnum,
  direccionMensajeEnum,
  estadoConsultaEnum,
  estadoMensajeEnum,
  origenMensajeEnum,
  prioridadEnum,
  tipoMensajeEnum,
} from './tipos-enum';

// Una por contacto y canal; dentro conviven varias consultas.
export const conversaciones = pgTable(
  'conversaciones',
  {
    ...columnasBase(),
    contactoId: uuid('contacto_id').notNull(),
    canal: canalEnum('canal').notNull(),
    // La ventana corre desde el último mensaje del afiliado, no desde el último cualquiera.
    ultimoEntranteEn: timestamp('ultimo_entrante_en', { withTimezone: true }),
    ventanaVenceEn: timestamp('ventana_vence_en', { withTimezone: true }),
    ultimoMensajeEn: timestamp('ultimo_mensaje_en', { withTimezone: true }),
    ultimaRespuestaAutomaticaEn: timestamp('ultima_respuesta_automatica_en', {
      withTimezone: true,
    }),
  },
  (t) => [
    unicoOrgId('conversaciones', t),
    unique('conversaciones_org_contacto_canal_uq').on(t.orgId, t.contactoId, t.canal),
    referenciaOrg('fk_conversaciones_contacto', [t.orgId, t.contactoId], contactos),
    index('conversaciones_ultimo_mensaje_idx').on(t.orgId, t.ultimoMensajeEn),
  ],
);

export const consultas = pgTable(
  'consultas',
  {
    ...columnasBase(),
    conversacionId: uuid('conversacion_id').notNull(),
    temaId: uuid('tema_id'),
    estado: estadoConsultaEnum('estado').notNull().default('nueva'),
    // Cuándo entró al estado actual: de acá corren los cierres automáticos.
    estadoDesde: timestamp('estado_desde', { withTimezone: true }).notNull().defaultNow(),
    prioridad: prioridadEnum('prioridad').notNull().default('normal'),
    responsableId: uuid('responsable_id').references(() => usuarios.id, { onDelete: 'set null' }),
    areaId: uuid('area_id'),
    // Plazo de primera respuesta; el de la derivación vive en `derivaciones`.
    plazoVenceEn: timestamp('plazo_vence_en', { withTimezone: true }),
    escaladaEn: timestamp('escalada_en', { withTimezone: true }),
    reabiertaVeces: integer('reabierta_veces').notNull().default(0),
    resueltaEn: timestamp('resuelta_en', { withTimezone: true }),
    cerradaEn: timestamp('cerrada_en', { withTimezone: true }),
  },
  (t) => [
    unicoOrgId('consultas', t),
    referenciaOrg('fk_consultas_conversacion', [t.orgId, t.conversacionId], conversaciones),
    referenciaOrg('fk_consultas_tema', [t.orgId, t.temaId], temas),
    referenciaOrg('fk_consultas_area', [t.orgId, t.areaId], areas),
    index('consultas_bandeja_idx').on(t.orgId, t.estado, t.prioridad, t.plazoVenceEn),
    index('consultas_conversacion_idx').on(t.orgId, t.conversacionId),
    check('consultas_reabierta_no_negativa', sql`${t.reabiertaVeces} >= 0`),
  ],
);

export const mensajes = pgTable(
  'mensajes',
  {
    ...columnasBase(),
    conversacionId: uuid('conversacion_id').notNull(),
    consultaId: uuid('consulta_id'),
    direccion: direccionMensajeEnum('direccion').notNull(),
    origen: origenMensajeEnum('origen').notNull(),
    tipo: tipoMensajeEnum('tipo').notNull().default('texto'),
    texto: text('texto'),
    idMeta: text('id_meta'),
    estado: estadoMensajeEnum('estado').notNull().default('pendiente'),
    estadoEn: timestamp('estado_en', { withTimezone: true }),
    error: text('error'),
  },
  (t) => [
    unicoOrgId('mensajes', t),
    unique('mensajes_org_id_meta_uq').on(t.orgId, t.idMeta),
    referenciaOrg('fk_mensajes_conversacion', [t.orgId, t.conversacionId], conversaciones),
    referenciaOrg('fk_mensajes_consulta', [t.orgId, t.consultaId], consultas),
    index('mensajes_hilo_idx').on(t.orgId, t.conversacionId, t.creadoEn.desc()),
    index('mensajes_consulta_idx').on(t.orgId, t.consultaId),
  ],
);

export const adjuntos = pgTable(
  'adjuntos',
  {
    ...columnasBase(),
    mensajeId: uuid('mensaje_id').notNull(),
    tipoMime: text('tipo_mime').notNull(),
    tamanio: integer('tamanio').notNull(),
    ruta: text('ruta').notNull(),
    sha256: text('sha256').notNull(),
  },
  (t) => [
    referenciaOrg('fk_adjuntos_mensaje', [t.orgId, t.mensajeId], mensajes, 'cascade'),
    check('adjuntos_tamanio_positivo', sql`${t.tamanio} > 0`),
  ],
);

export const notas = pgTable(
  'notas',
  {
    ...columnasBase(),
    consultaId: uuid('consulta_id').notNull(),
    usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
    texto: text('texto').notNull(),
  },
  (t) => [
    referenciaOrg('fk_notas_consulta', [t.orgId, t.consultaId], consultas, 'cascade'),
    index('notas_consulta_idx').on(t.orgId, t.consultaId),
  ],
);

export const derivaciones = pgTable(
  'derivaciones',
  {
    ...columnasBase(),
    consultaId: uuid('consulta_id').notNull(),
    areaId: uuid('area_id').notNull(),
    responsableId: uuid('responsable_id').references(() => usuarios.id, { onDelete: 'set null' }),
    nota: text('nota').notNull(),
    respuesta: text('respuesta'),
    respondidaEn: timestamp('respondida_en', { withTimezone: true }),
    revisadaPor: uuid('revisada_por').references(() => usuarios.id, { onDelete: 'set null' }),
    revisadaEn: timestamp('revisada_en', { withTimezone: true }),
    plazoVenceEn: timestamp('plazo_vence_en', { withTimezone: true }),
  },
  (t) => [
    referenciaOrg('fk_derivaciones_consulta', [t.orgId, t.consultaId], consultas, 'cascade'),
    referenciaOrg('fk_derivaciones_area', [t.orgId, t.areaId], areas),
    index('derivaciones_consulta_idx').on(t.orgId, t.consultaId),
    index('derivaciones_plazo_idx').on(t.orgId, t.plazoVenceEn),
    check('derivaciones_nota_no_vacia', sql`length(trim(${t.nota})) > 0`),
  ],
);

// Historial de estados: alimenta el tablero y la auditoría de la consulta.
export const transicionesConsulta = pgTable(
  'transiciones_consulta',
  {
    ...columnasBase(),
    consultaId: uuid('consulta_id').notNull(),
    desde: estadoConsultaEnum('desde'),
    hasta: estadoConsultaEnum('hasta').notNull(),
    usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
    motivo: text('motivo'),
    detalle: jsonb('detalle').$type<Record<string, unknown>>(),
  },
  (t) => [
    referenciaOrg('fk_transiciones_consulta', [t.orgId, t.consultaId], consultas, 'cascade'),
    index('transiciones_consulta_idx').on(t.orgId, t.consultaId, t.creadoEn),
  ],
);
