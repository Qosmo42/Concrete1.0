import type { Canal } from '@plataforma/shared';

// Interfaz común de los canales: la bandeja no sabe si el mensaje vino de WhatsApp,
// Instagram o Messenger. WhatsApp, Instagram y Messenger reales llegan en la etapa de integración.
export type MensajeEntrante = {
  idEvento: string;
  idMensaje: string;
  canal: Canal;
  // Cuenta del canal que recibió el evento (número, página o cuenta de Instagram).
  cuentaExterna: string;
  idContacto: string;
  nombrePerfil: string | null;
  telefono: string | null;
  texto: string;
  recibidoEn: Date;
};

export type MensajeSaliente = {
  canal: Canal;
  cuentaExterna: string;
  idContacto: string;
  texto: string;
  // Reintentos con la misma clave nunca duplican el envío.
  claveIdempotencia: string;
};

export type ResultadoEnvio = { idMeta: string; duplicado: boolean };

export interface ChannelAdapter {
  readonly canal: Canal;
  normalizarEntrante(payload: unknown): MensajeEntrante[];
  enviar(mensaje: MensajeSaliente): Promise<ResultadoEnvio>;
}
