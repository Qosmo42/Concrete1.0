import { sembrarTodo } from './sembrar';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Las semillas ficticias no se cargan en producción');
}

const requerida = (nombre: string) => {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta ${nombre}`);
  return valor;
};

const resultados = await sembrarTodo({
  urlApp: requerida('APP_DATABASE_URL'),
  urlAuth: requerida('AUTH_DATABASE_URL'),
  urlPlataforma: requerida('PLATAFORMA_DATABASE_URL'),
  claveCifrado: requerida('CLAVE_CIFRADO'),
  claveHash: requerida('CLAVE_HASH'),
});
for (const r of resultados) {
  process.stdout.write(`${r.slug}: ${r.creada ? 'cargada' : 'ya existía, sin cambios'}\n`);
}
