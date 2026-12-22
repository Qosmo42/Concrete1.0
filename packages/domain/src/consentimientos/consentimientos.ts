import type {
  AccionConsentimiento,
  OrigenConsentimiento,
  TipoConsentimiento,
} from '@plataforma/shared';
import { ConsentimientoInvalido } from '../errores';

export type RegistroConsentimiento = {
  tipo: TipoConsentimiento;
  accion: AccionConsentimiento;
  origen: OrigenConsentimiento;
  versionTexto: number;
  creadaEn: Date;
  mensajeIdMeta: string | null;
};

type Entrada = {
  tipo: TipoConsentimiento;
  origen: OrigenConsentimiento;
  versionTexto: number;
  ahora: Date;
  mensajeIdMeta?: string | null;
};

function ultimoRegistro(registros: readonly RegistroConsentimiento[], tipo: TipoConsentimiento) {
  let ultimo: RegistroConsentimiento | undefined;
  for (const r of registros) {
    if (r.tipo === tipo && (!ultimo || r.creadaEn.getTime() >= ultimo.creadaEn.getTime()))
      ultimo = r;
  }
  return ultimo;
}

// Atención y avisos son independientes: cada uno vale por su último registro.
export function tienePermiso(
  registros: readonly RegistroConsentimiento[],
  tipo: TipoConsentimiento,
): boolean {
  return ultimoRegistro(registros, tipo)?.accion === 'alta';
}

function nuevoRegistro(accion: AccionConsentimiento, entrada: Entrada): RegistroConsentimiento {
  if (!Number.isInteger(entrada.versionTexto) || entrada.versionTexto < 1) {
    throw new ConsentimientoInvalido(
      'El consentimiento debe guardar la versión del texto aceptado',
    );
  }
  return {
    tipo: entrada.tipo,
    accion,
    origen: entrada.origen,
    versionTexto: entrada.versionTexto,
    creadaEn: entrada.ahora,
    mensajeIdMeta: entrada.mensajeIdMeta ?? null,
  };
}

// Devuelven la fila a agregar, o null si no cambia nada (solo se agregan filas, nunca se editan).
export function registrarAlta(registros: readonly RegistroConsentimiento[], entrada: Entrada) {
  const registro = nuevoRegistro('alta', entrada);
  return tienePermiso(registros, entrada.tipo) ? null : registro;
}

export function registrarBaja(registros: readonly RegistroConsentimiento[], entrada: Entrada) {
  const registro = nuevoRegistro('baja', entrada);
  return tienePermiso(registros, entrada.tipo) ? registro : null;
}

export function esPalabraBaja(texto: string): boolean {
  const limpio = texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  return limpio === 'baja';
}

// BAJA retira solo el permiso de avisos: el afiliado puede seguir consultando.
export function procesarPalabraBaja(
  registros: readonly RegistroConsentimiento[],
  datos: { texto: string; ahora: Date; mensajeIdMeta?: string | null },
): { esBaja: boolean; registro: RegistroConsentimiento | null; sigueAtendido: true } {
  if (!esPalabraBaja(datos.texto)) return { esBaja: false, registro: null, sigueAtendido: true };
  const versionTexto = ultimoRegistro(registros, 'avisos')?.versionTexto ?? 1;
  const registro = registrarBaja(registros, {
    tipo: 'avisos',
    origen: 'mensaje',
    versionTexto,
    ahora: datos.ahora,
    mensajeIdMeta: datos.mensajeIdMeta ?? null,
  });
  return { esBaja: true, registro, sigueAtendido: true };
}

// Las bajas de afiliación también retiran el permiso de avisos.
export function puedeRecibirAvisos(datos: {
  registros: readonly RegistroConsentimiento[];
  afiliadoActivo: boolean;
}): boolean {
  return datos.afiliadoActivo && tienePermiso(datos.registros, 'avisos');
}
