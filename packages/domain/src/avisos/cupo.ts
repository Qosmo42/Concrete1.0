import {
  puedeRecibirAvisos,
  type RegistroConsentimiento,
} from '../consentimientos/consentimientos';
import { CupoAgotado } from '../errores';

export const cupoRestante = (datos: { cupoMensual: number; usadosEnElMes: number }) =>
  Math.max(0, datos.cupoMensual - datos.usadosEnElMes);

export function descontarCupo(datos: {
  cupoMensual: number;
  usadosEnElMes: number;
  cuentaCupo: boolean;
}): { usadosEnElMes: number; restante: number } {
  if (!datos.cuentaCupo)
    return { usadosEnElMes: datos.usadosEnElMes, restante: cupoRestante(datos) };
  if (datos.usadosEnElMes >= datos.cupoMensual) throw new CupoAgotado();
  const usadosEnElMes = datos.usadosEnElMes + 1;
  return {
    usadosEnElMes,
    restante: cupoRestante({ cupoMensual: datos.cupoMensual, usadosEnElMes }),
  };
}

export type ContactoParaAviso = {
  id: string;
  registros: readonly RegistroConsentimiento[];
  afiliadoActivo: boolean;
};

// Solo reciben avisos quienes dieron ese permiso (Doc 7, regla 5).
export function destinatariosDeAviso(contactos: readonly ContactoParaAviso[]): string[] {
  return contactos.filter((c) => puedeRecibirAvisos(c)).map((c) => c.id);
}
