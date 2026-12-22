import pino from 'pino';

// Los logs nunca llevan texto de mensajes, DNI, teléfonos ni tokens (AGENTS.md, regla 2).
// La redacción es una red de seguridad: lo correcto es no pasar esos datos al logger.
const CAMPOS_PROHIBIDOS = [
  'texto',
  'dni',
  'telefono',
  'token',
  'payload',
  '*.texto',
  '*.dni',
  '*.telefono',
  '*.token',
  '*.payload',
];

export function crearLogger(nombre: string) {
  return pino({
    name: nombre,
    level: process.env.LOG_LEVEL ?? 'info',
    redact: { paths: CAMPOS_PROHIBIDOS, censor: '[omitido]' },
  });
}
