import { randomUUID } from 'node:crypto';
import type { Canal } from '@plataforma/shared';
import { z } from 'zod';
import type { ChannelAdapter, MensajeEntrante, MensajeSaliente, ResultadoEnvio } from '../tipos';

const payloadFalsoSchema = z.object({
  fake: z.literal(true),
  canal: z.enum(['whatsapp', 'instagram', 'messenger']),
  id_evento: z.string().min(1),
  id_mensaje: z.string().min(1),
  cuenta_externa: z.string().min(1),
  id_contacto: z.string().min(1),
  nombre_perfil: z.string().nullable(),
  texto: z.string(),
  recibido_en: z.string().datetime(),
});

export type EventoFalsoEntrada = {
  cuentaExterna: string;
  idContacto: string;
  nombrePerfil?: string | null;
  texto: string;
  ahora?: Date;
};

// Mismo contrato que tendrán WhatsApp, Instagram y Messenger, sin tocar a Meta.
export function crearAdaptadorFalso(canal: Canal) {
  const enviados: (MensajeSaliente & { idMeta: string })[] = [];
  const porClave = new Map<string, string>();

  const adaptador: ChannelAdapter & {
    enviados: readonly (MensajeSaliente & { idMeta: string })[];
    construirEvento(entrada: EventoFalsoEntrada): unknown;
  } = {
    canal,
    enviados,
    construirEvento(entrada) {
      return {
        fake: true,
        canal,
        id_evento: `fake_evt_${randomUUID()}`,
        id_mensaje: `fake_in_${randomUUID()}`,
        cuenta_externa: entrada.cuentaExterna,
        id_contacto: entrada.idContacto,
        nombre_perfil: entrada.nombrePerfil ?? null,
        texto: entrada.texto,
        recibido_en: (entrada.ahora ?? new Date()).toISOString(),
      };
    },
    normalizarEntrante(payload): MensajeEntrante[] {
      const evento = payloadFalsoSchema.parse(payload);
      if (evento.canal !== canal)
        throw new Error(`El evento es de ${evento.canal}, no de ${canal}`);
      return [
        {
          idEvento: evento.id_evento,
          idMensaje: evento.id_mensaje,
          canal,
          cuentaExterna: evento.cuenta_externa,
          idContacto: evento.id_contacto,
          nombrePerfil: evento.nombre_perfil,
          telefono: canal === 'whatsapp' ? evento.id_contacto : null,
          texto: evento.texto,
          recibidoEn: new Date(evento.recibido_en),
        },
      ];
    },
    async enviar(mensaje): Promise<ResultadoEnvio> {
      const previo = porClave.get(mensaje.claveIdempotencia);
      if (previo) return { idMeta: previo, duplicado: true };
      const idMeta = `fake_out_${randomUUID()}`;
      porClave.set(mensaje.claveIdempotencia, idMeta);
      enviados.push({ ...mensaje, idMeta });
      return { idMeta, duplicado: false };
    },
  };
  return adaptador;
}

export type AdaptadorFalso = ReturnType<typeof crearAdaptadorFalso>;
