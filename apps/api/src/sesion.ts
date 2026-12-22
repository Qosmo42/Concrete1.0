import { createHmac, timingSafeEqual } from 'node:crypto';
import type { RolMiembro } from '@plataforma/shared';
import type { NextFunction, Request, Response } from 'express';

// Sesión de DESARROLLO firmada con HMAC. La autenticación real (Better Auth con TOTP
// obligatorio) llega en la etapa de integración: en producción esta sesión no se monta.
export type Sesion = {
  usuarioId: string;
  orgId: string;
  rol: RolMiembro;
  areaId: string | null;
  nombre: string;
  expira: number;
};

const NOMBRE_COOKIE = 'sesion';
const DURACION_MS = 12 * 3_600_000;

const firmar = (cuerpo: string, secreto: string) =>
  createHmac('sha256', secreto).update(cuerpo).digest('base64url');

export function crearCookie(datos: Omit<Sesion, 'expira'>, secreto: string, ahora: Date): string {
  const cuerpo = Buffer.from(
    JSON.stringify({ ...datos, expira: ahora.getTime() + DURACION_MS }),
  ).toString('base64url');
  const valor = `${cuerpo}.${firmar(cuerpo, secreto)}`;
  return `${NOMBRE_COOKIE}=${valor}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${DURACION_MS / 1000}`;
}

export const cookieDeSalida = `${NOMBRE_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;

export function leerCookie(
  cabecera: string | undefined,
  secreto: string,
  ahora: Date,
): Sesion | null {
  const crudo = cabecera
    ?.split(';')
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${NOMBRE_COOKIE}=`))
    ?.slice(NOMBRE_COOKIE.length + 1);
  if (!crudo) return null;
  const [cuerpo, firma] = crudo.split('.');
  if (!cuerpo || !firma) return null;
  const esperada = Buffer.from(firmar(cuerpo, secreto));
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;
  try {
    const sesion = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8')) as Sesion;
    return sesion.expira > ahora.getTime() ? sesion : null;
  } catch {
    return null;
  }
}

// La sesión vive en `respuesta.locals` para no ampliar los tipos de Express.
export function sesionDe(respuesta: Response): Sesion {
  const sesion = respuesta.locals.sesion as Sesion | undefined;
  if (!sesion) throw new Error('Ruta sin sesión: falta requiereSesion');
  return sesion;
}

export function requiereSesion(secreto: string, ahora: () => Date) {
  return (pedido: Request, respuesta: Response, siguiente: NextFunction) => {
    const sesion = leerCookie(pedido.headers.cookie, secreto, ahora());
    if (!sesion) {
      respuesta
        .status(401)
        .json({ codigo: 'SIN_SESION', mensaje: 'Iniciá sesión para continuar.' });
      return;
    }
    respuesta.locals.sesion = sesion;
    siguiente();
  };
}

// Quién puede qué (Doc 5). La comisión solo ve indicadores, sin contenido.
export function exigirRol(...roles: RolMiembro[]) {
  return (_pedido: Request, respuesta: Response, siguiente: NextFunction) => {
    const sesion = respuesta.locals.sesion as Sesion | undefined;
    if (!sesion || !roles.includes(sesion.rol)) {
      respuesta
        .status(403)
        .json({ codigo: 'SIN_PERMISO', mensaje: 'No tenés permiso para hacer esto.' });
      return;
    }
    siguiente();
  };
}

export const ROLES_ATENCION: RolMiembro[] = ['admin', 'operadora', 'suplente'];
