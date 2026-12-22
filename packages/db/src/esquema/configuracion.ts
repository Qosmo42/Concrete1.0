import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { columnaOrgId, columnasBase, referenciaOrg, unicoOrgId } from './columnas';
import { usuarios } from './organizaciones';
import { prioridadEnum, rolMiembroEnum, tipoConsentimientoEnum, tipoPlazoEnum } from './tipos-enum';

export const areas = pgTable(
  'areas',
  {
    ...columnasBase(),
    nombre: text('nombre').notNull(),
    emailAviso: text('email_aviso'),
    activa: boolean('activa').notNull().default(true),
  },
  (t) => [unicoOrgId('areas', t), unique('areas_org_nombre_uq').on(t.orgId, t.nombre)],
);

export const miembros = pgTable(
  'miembros',
  {
    ...columnasBase(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    rol: rolMiembroEnum('rol').notNull(),
    areaId: uuid('area_id'),
    activo: boolean('activo').notNull().default(true),
  },
  (t) => [
    unique('miembros_org_usuario_uq').on(t.orgId, t.usuarioId),
    referenciaOrg('fk_miembros_area', [t.orgId, t.areaId], areas),
    check('miembros_area_si_rol_area', sql`(${t.rol} <> 'area') or (${t.areaId} is not null)`),
    index('miembros_usuario_idx').on(t.usuarioId),
  ],
);

export const temas = pgTable(
  'temas',
  {
    ...columnasBase(),
    nombre: text('nombre').notNull(),
    areaId: uuid('area_id'),
    prioridadDefecto: prioridadEnum('prioridad_defecto').notNull().default('normal'),
    plazoHoras: integer('plazo_horas'),
    // Nulo: normales en horas hábiles, urgentes en horas corridas.
    tipoPlazo: tipoPlazoEnum('tipo_plazo'),
    fueraDeCanal: boolean('fuera_de_canal').notNull().default(false),
    orden: integer('orden').notNull().default(0),
    activo: boolean('activo').notNull().default(true),
  },
  (t) => [
    unicoOrgId('temas', t),
    unique('temas_org_nombre_uq').on(t.orgId, t.nombre),
    referenciaOrg('fk_temas_area', [t.orgId, t.areaId], areas),
    check('temas_plazo_positivo', sql`${t.plazoHoras} is null or ${t.plazoHoras} > 0`),
  ],
);

export const horarios = pgTable(
  'horarios',
  {
    ...columnasBase(),
    diaSemana: smallint('dia_semana').notNull(), // 0 = domingo
    desde: time('desde').notNull(),
    hasta: time('hasta').notNull(),
  },
  (t) => [
    check('horarios_dia_valido', sql`${t.diaSemana} between 0 and 6`),
    check('horarios_rango_valido', sql`${t.desde} < ${t.hasta}`),
    unique('horarios_org_dia_desde_uq').on(t.orgId, t.diaSemana, t.desde),
  ],
);

export const feriados = pgTable(
  'feriados',
  {
    ...columnasBase(),
    fecha: date('fecha', { mode: 'string' }).notNull(),
    nombre: text('nombre').notNull(),
  },
  (t) => [unique('feriados_org_fecha_uq').on(t.orgId, t.fecha)],
);

// Una fila por organización.
export const configuracionAtencion = pgTable(
  'configuracion_atencion',
  {
    ...columnasBase(),
    textoBienvenida: text('texto_bienvenida').notNull().default(''),
    mensajeFueraDeHorario: text('mensaje_fuera_de_horario').notNull().default(''),
    telefonoUrgencias: text('telefono_urgencias'),
    // Configuración, no lógica de planes: cuántos envíos masivos por mes.
    cupoAvisosMensual: integer('cupo_avisos_mensual').notNull().default(0),
    diasReapertura: integer('dias_reapertura').notNull().default(7),
    diasCierreAutomatico: integer('dias_cierre_automatico').notNull().default(7),
    // Segundo dato que se pide en la validación web, además del DNI.
    campoValidacion: text('campo_validacion').notNull().default('empleador'),
  },
  (t) => [
    unique('configuracion_atencion_org_uq').on(t.orgId),
    check('configuracion_cupo_no_negativo', sql`${t.cupoAvisosMensual} >= 0`),
    check('configuracion_campo_validacion', sql`${t.campoValidacion} in ('empleador', 'zona')`),
  ],
);

export const textosConsentimiento = pgTable(
  'textos_consentimiento',
  {
    ...columnasBase(),
    tipo: tipoConsentimientoEnum('tipo').notNull(),
    version: integer('version').notNull(),
    texto: text('texto').notNull(),
    vigenteDesde: timestamp('vigente_desde', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('textos_consentimiento_uq').on(t.orgId, t.tipo, t.version)],
);

export const respuestasRapidas = pgTable(
  'respuestas_rapidas',
  {
    ...columnasBase(),
    atajo: text('atajo').notNull(),
    texto: text('texto').notNull(),
    variables: jsonb('variables').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  },
  (t) => [unique('respuestas_rapidas_org_atajo_uq').on(t.orgId, t.atajo)],
);

export const conocimiento = pgTable(
  'conocimiento',
  {
    ...columnasBase(),
    titulo: text('titulo').notNull(),
    contenido: text('contenido').notNull(),
    temaId: uuid('tema_id'),
  },
  (t) => [referenciaOrg('fk_conocimiento_tema', [t.orgId, t.temaId], temas)],
);

export { columnaOrgId };

// Gráficos que cada persona arma en Indicadores (medida + tipo); quedan guardados por usuario.
export const graficosGuardados = pgTable(
  'graficos_guardados',
  {
    ...columnasBase(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    titulo: text('titulo').notNull(),
    medida: text('medida').notNull(),
    tipo: text('tipo').notNull(),
    orden: integer('orden').notNull().default(0),
  },
  (t) => [index('graficos_guardados_org_usuario_idx').on(t.orgId, t.usuarioId, t.orden)],
);
