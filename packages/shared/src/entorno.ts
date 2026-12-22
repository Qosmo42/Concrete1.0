import { z } from 'zod';

export const NOMBRE_PRODUCTO_POR_DEFECTO = 'Plataforma de atención';

export const entornoSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().trim().min(1).default(NOMBRE_PRODUCTO_POR_DEFECTO),
  BASE_DOMAIN: z.string().trim().min(1).default('localhost'),
  API_PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  DATABASE_URL: z.string().url().optional(),
  SMTP_HOST: z.string().min(1).default('localhost'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  APP_DATABASE_URL: z.string().url().optional(),
  CLAVE_CIFRADO: z.string().min(16).optional(),
  CLAVE_HASH: z.string().min(16).optional(),
  // Solo desarrollo: firma de la sesión de desarrollo y organizaciones del selector de ingreso.
  SESSION_SECRET: z.string().min(16).default('secreto-de-desarrollo-solo-local'),
  DEV_ORG_SLUGS: z.string().default(''),
  WEB_URL: z.string().url().default('http://localhost:5173'),
  PUBLIC_URL: z.string().url().default('http://localhost:5174'),
  // Opcionales: si están, la API sirve el panel y la página pública ya compilados (un solo contenedor).
  DIR_WEB: z.string().min(1).optional(),
  DIR_PUBLICA: z.string().min(1).optional(),
  PLATAFORMA_DATABASE_URL: z.string().url().optional(),
});

export type Entorno = z.infer<typeof entornoSchema>;

export function cargarEntorno(fuente: Record<string, string | undefined> = process.env): Entorno {
  return entornoSchema.parse(fuente);
}
