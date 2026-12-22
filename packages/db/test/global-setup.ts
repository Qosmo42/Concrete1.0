import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';
import { migrar } from '../src/migrar-lib';
import { sembrarTodo } from '../src/semillas/sembrar';

export type UrlsPrueba = {
  migrador: string;
  app: string;
  auth: string;
  plataforma: string;
};

declare module 'vitest' {
  export interface ProvidedContext {
    urls: UrlsPrueba;
    orgs: Record<string, string>;
    claves: { cifrado: string; hash: string };
  }
}

const CLAVES = { cifrado: 'clave-de-prueba-cifrado', hash: 'clave-de-prueba-hash' };

export default async function configurar(project: TestProject) {
  const contenedor = await new PostgreSqlContainer('postgres:16')
    .withDatabase('plataforma')
    .withUsername('plataforma_admin')
    .withPassword('prueba')
    .start();
  const urlPara = (usuario: string) =>
    `postgres://${usuario}:prueba@${contenedor.getHost()}:${contenedor.getPort()}/plataforma`;
  const urls: UrlsPrueba = {
    migrador: urlPara('plataforma_admin'),
    app: urlPara('app'),
    auth: urlPara('auth'),
    plataforma: urlPara('plataforma'),
  };

  await migrar(urls.migrador, { app: 'prueba', auth: 'prueba', plataforma: 'prueba' });
  const sembradas = await sembrarTodo({
    urlApp: urls.app,
    urlAuth: urls.auth,
    urlPlataforma: urls.plataforma,
    claveCifrado: CLAVES.cifrado,
    claveHash: CLAVES.hash,
  });

  project.provide('urls', urls);
  project.provide('orgs', Object.fromEntries(sembradas.map((s) => [s.slug, s.orgId])));
  project.provide('claves', CLAVES);

  return async () => {
    await contenedor.stop();
  };
}
