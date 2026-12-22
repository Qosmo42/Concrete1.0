import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/esquema/index.ts',
  out: './migraciones',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
});
