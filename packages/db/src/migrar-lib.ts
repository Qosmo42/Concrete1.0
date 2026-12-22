import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

const CARPETA_MIGRACIONES = join(dirname(fileURLToPath(import.meta.url)), '..', 'migraciones');
const ROLES_CON_LOGIN = ['app', 'auth', 'plataforma'] as const;
export type RolConLogin = (typeof ROLES_CON_LOGIN)[number];

export type ContrasenasRoles = Partial<Record<RolConLogin, string>>;

// Aplica las migraciones con el rol migrador (dueño de las tablas) y fija las contraseñas
// de los roles de ejecución. El migrador nunca se usa desde la aplicación.
export async function migrar(urlMigrador: string, contrasenas: ContrasenasRoles = {}) {
  const cliente = postgres(urlMigrador, { max: 1, onnotice: () => undefined });
  try {
    await migrate(drizzle(cliente), { migrationsFolder: CARPETA_MIGRACIONES });
    for (const rol of ROLES_CON_LOGIN) {
      const contrasena = contrasenas[rol];
      if (contrasena === undefined) continue;
      const literal = contrasena.replaceAll("'", "''");
      await cliente.unsafe(`alter role ${rol} with password '${literal}'`);
    }
  } finally {
    await cliente.end({ timeout: 5 });
  }
}

export function contrasenaDeUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const { password } = new URL(url);
  return password ? decodeURIComponent(password) : undefined;
}
