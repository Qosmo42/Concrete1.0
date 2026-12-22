import type { EtiquetasUi } from '@plataforma/shared';
import { sql } from 'drizzle-orm';
import { boolean, check, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';
import { estadoOrganizacionEnum } from './tipos-enum';

const marcasDeTiempo = () => ({
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  actualizadoEn: timestamp('actualizado_en', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

// Todo lo que ve el usuario sobre la organización cliente sale de esta fila.
// RLS especial: cada organización ve solo la suya; el rol de plataforma ve todas.
export const organizaciones = pgTable(
  'organizaciones',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    nombre: text('nombre').notNull(),
    slug: text('slug').notNull().unique(),
    dominioPropio: text('dominio_propio').unique(),
    nombreProducto: text('nombre_producto'),
    logoUrl: text('logo_url'),
    faviconUrl: text('favicon_url'),
    // Tema neutro por defecto: gris pizarra y un azul sobrio.
    colorPrincipal: text('color_principal').notNull().default('#334155'),
    colorAcento: text('color_acento').notNull().default('#0369a1'),
    etiquetasUi: jsonb('etiquetas_ui')
      .$type<Partial<EtiquetasUi>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    zonaHoraria: text('zona_horaria').notNull().default('America/Argentina/Buenos_Aires'),
    // Sin lógica: la modalidad comercial todavía no está definida.
    plan: text('plan'),
    estado: estadoOrganizacionEnum('estado').notNull().default('activa'),
    ...marcasDeTiempo(),
  },
  (t) => [
    check('organizaciones_color_principal_hex', sql`${t.colorPrincipal} ~ '^#[0-9a-fA-F]{6}$'`),
    check('organizaciones_color_acento_hex', sql`${t.colorAcento} ~ '^#[0-9a-fA-F]{6}$'`),
    check('organizaciones_slug_formato', sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
  ],
);

// Identidad (Better Auth): sin org_id. Solo las toca el rol `auth`; la aplicación
// ve únicamente a los usuarios que son miembros de su organización.
export const usuarios = pgTable('usuarios', {
  id: uuid('id')
    .primaryKey()
    .$defaultFn(() => uuidv7()),
  nombre: text('nombre').notNull(),
  email: text('email').notNull().unique(),
  emailVerificado: boolean('email_verificado').notNull().default(false),
  totpActivado: boolean('totp_activado').notNull().default(false),
  ...marcasDeTiempo(),
});

export const sesiones = pgTable('sesiones', {
  id: uuid('id')
    .primaryKey()
    .$defaultFn(() => uuidv7()),
  usuarioId: uuid('usuario_id')
    .notNull()
    .references(() => usuarios.id, { onDelete: 'cascade' }),
  expiraEn: timestamp('expira_en', { withTimezone: true }).notNull(),
  ultimaActividadEn: timestamp('ultima_actividad_en', { withTimezone: true })
    .notNull()
    .defaultNow(),
  revocada: boolean('revocada').notNull().default(false),
  ip: text('ip'),
  ...marcasDeTiempo(),
});

export { marcasDeTiempo };
