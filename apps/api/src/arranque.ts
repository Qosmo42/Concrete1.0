import type { Entorno } from '@plataforma/shared';

// Regla 11: en producción el TOTP no se puede desactivar. Hasta que Better Auth con TOTP
// obligatorio esté integrado (etapa siguiente) no hay forma de cumplirla, así que en producción
// la app se niega a arrancar en vez de quedar con una sesión de desarrollo sin contraseña.
export function verificarArranque(entorno: Entorno): void {
  if (entorno.NODE_ENV === 'production') {
    throw new Error(
      'En producción el TOTP es obligatorio y todavía no está integrado: la app no arranca sin él.',
    );
  }
}
