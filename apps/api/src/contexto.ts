import type { AdaptadorFalso } from '@plataforma/channels';
import type { crearAcceso, crearCifrador } from '@plataforma/db';
import type { Canal, Entorno } from '@plataforma/shared';

export type Contexto = {
  entorno: Entorno;
  acceso: ReturnType<typeof crearAcceso>;
  cifrador: ReturnType<typeof crearCifrador>;
  adaptadores: Record<Canal, AdaptadorFalso>;
  emitir: (orgId: string, evento: string, datos?: unknown) => void;
  correo: (mensaje: { para: string; asunto: string; texto: string }) => Promise<void>;
  ahora: () => Date;
};

export type Evento = { evento: string; datos?: unknown };
