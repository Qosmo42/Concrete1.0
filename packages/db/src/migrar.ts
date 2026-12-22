import { contrasenaDeUrl, migrar } from './migrar-lib';

const urlMigrador = process.env.DATABASE_URL;
if (!urlMigrador) {
  throw new Error('Falta DATABASE_URL (rol migrador)');
}

await migrar(urlMigrador, {
  app: contrasenaDeUrl(process.env.APP_DATABASE_URL),
  auth: contrasenaDeUrl(process.env.AUTH_DATABASE_URL),
  plataforma: contrasenaDeUrl(process.env.PLATAFORMA_DATABASE_URL),
});
process.stdout.write('migraciones aplicadas\n');
