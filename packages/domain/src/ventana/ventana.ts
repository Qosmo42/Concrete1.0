import type { Canal } from '@plataforma/shared';
import { VentanaVencida } from '../errores';

const HORA_MS = 3_600_000;
export const VENTANA_HORAS = 24;
// Etiqueta Human Agent de Instagram y Messenger.
// Fuente: https://developers.facebook.com/docs/messenger-platform/send-messages/message-tags
export const HUMAN_AGENT_DIAS = 7;
export const UMBRAL_ALERTA_HORAS = 3;

export type OpcionDeEnvio = 'texto' | 'plantilla' | 'etiqueta_human_agent';

export type EstadoVentana = {
  abierta: boolean;
  venceEn: Date | null;
  restanteMs: number;
  nivel: 'ok' | 'alerta' | 'vencida';
  ofrece: OpcionDeEnvio[];
};

export function evaluarVentana(datos: {
  canal: Canal;
  ultimoEntranteEn: Date | null;
  ahora: Date;
}): EstadoVentana {
  const { canal, ultimoEntranteEn, ahora } = datos;
  const fueraDeVentana = (humanAgentVigente: boolean): OpcionDeEnvio[] =>
    canal === 'whatsapp' ? ['plantilla'] : humanAgentVigente ? ['etiqueta_human_agent'] : [];

  if (ultimoEntranteEn === null) {
    return {
      abierta: false,
      venceEn: null,
      restanteMs: 0,
      nivel: 'vencida',
      ofrece: fueraDeVentana(false),
    };
  }
  const venceEn = new Date(ultimoEntranteEn.getTime() + VENTANA_HORAS * HORA_MS);
  const restanteMs = venceEn.getTime() - ahora.getTime();
  if (restanteMs > 0) {
    return {
      abierta: true,
      venceEn,
      restanteMs,
      nivel: restanteMs <= UMBRAL_ALERTA_HORAS * HORA_MS ? 'alerta' : 'ok',
      ofrece: ['texto', 'plantilla'],
    };
  }
  const humanAgentVigente =
    ahora.getTime() < ultimoEntranteEn.getTime() + HUMAN_AGENT_DIAS * 24 * HORA_MS;
  return {
    abierta: false,
    venceEn,
    restanteMs: 0,
    nivel: 'vencida',
    ofrece: fueraDeVentana(humanAgentVigente),
  };
}

// Nunca se envía texto libre fuera de la ventana (Doc 7, regla 6).
export function validarEnvioTexto(datos: {
  canal: Canal;
  ultimoEntranteEn: Date | null;
  ahora: Date;
  etiquetaHumanAgent: boolean;
}): void {
  const estado = evaluarVentana(datos);
  if (estado.abierta) return;
  if (datos.etiquetaHumanAgent && estado.ofrece.includes('etiqueta_human_agent')) return;
  throw new VentanaVencida(
    datos.canal,
    estado.ofrece.filter((o) => o !== 'texto'),
  );
}
