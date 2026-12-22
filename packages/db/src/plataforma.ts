// Rol `plataforma`: alta de organizaciones. Nunca se usa desde un pedido de usuario.
import { crearBase } from './cliente';

export function crearAccesoPlataforma(url: string) {
  return crearBase(url, 2);
}
