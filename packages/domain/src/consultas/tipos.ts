import type { EstadoConsulta, Prioridad } from '@plataforma/shared';

export type Consulta = {
  id: string;
  estado: EstadoConsulta;
  prioridad: Prioridad;
  temaId: string | null;
  areaId: string | null;
  responsableId: string | null;
  creadaEn: Date;
  // Cuándo entró al estado actual: de acá corren los cierres automáticos.
  estadoDesde: Date;
  plazoVenceEn: Date | null;
  reabiertaVeces: number;
  resueltaEn: Date | null;
  cerradaEn: Date | null;
  escaladaEn: Date | null;
};

export const ESTADOS_ACTIVOS: readonly EstadoConsulta[] = [
  'nueva',
  'en_atencion',
  'derivada',
  'escalada',
  'respuesta_area',
  'esperando_afiliado',
];

export const estaAbierta = (estado: EstadoConsulta) =>
  estado !== 'resuelta' && estado !== 'cerrada';
