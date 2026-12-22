// Rol `auth`: usuarios y sesiones (Better Auth). No ve ninguna tabla de negocio.
import { crearBase } from './cliente';

export function crearAccesoAuth(url: string) {
  return crearBase(url, 5);
}
