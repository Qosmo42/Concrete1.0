import type { Calendario, Consulta } from '@plataforma/domain';
import type { EstadoConsulta } from '@plataforma/shared';
import { eq } from 'drizzle-orm';
import type { Tx } from './cliente';
import * as e from './esquema';

type FilaConsulta = typeof e.consultas.$inferSelect;

export function aDominio(fila: FilaConsulta): Consulta {
  return {
    id: fila.id,
    estado: fila.estado,
    prioridad: fila.prioridad,
    temaId: fila.temaId,
    areaId: fila.areaId,
    responsableId: fila.responsableId,
    creadaEn: fila.creadoEn,
    estadoDesde: fila.estadoDesde,
    plazoVenceEn: fila.plazoVenceEn,
    reabiertaVeces: fila.reabiertaVeces,
    resueltaEn: fila.resueltaEn,
    cerradaEn: fila.cerradaEn,
    escaladaEn: fila.escaladaEn,
  };
}

export async function guardarConsulta(tx: Tx, consulta: Consulta): Promise<void> {
  await tx
    .update(e.consultas)
    .set({
      estado: consulta.estado,
      estadoDesde: consulta.estadoDesde,
      prioridad: consulta.prioridad,
      temaId: consulta.temaId,
      areaId: consulta.areaId,
      responsableId: consulta.responsableId,
      plazoVenceEn: consulta.plazoVenceEn,
      reabiertaVeces: consulta.reabiertaVeces,
      resueltaEn: consulta.resueltaEn,
      cerradaEn: consulta.cerradaEn,
      escaladaEn: consulta.escaladaEn,
    })
    .where(eq(e.consultas.id, consulta.id));
}

export async function insertarConsulta(
  tx: Tx,
  orgId: string,
  conversacionId: string,
  consulta: Consulta,
) {
  await tx.insert(e.consultas).values({
    id: consulta.id,
    orgId,
    conversacionId,
    temaId: consulta.temaId,
    estado: consulta.estado,
    estadoDesde: consulta.estadoDesde,
    prioridad: consulta.prioridad,
    areaId: consulta.areaId,
    responsableId: consulta.responsableId,
    plazoVenceEn: consulta.plazoVenceEn,
    creadoEn: consulta.creadaEn,
  });
}

export async function registrarTransicion(
  tx: Tx,
  orgId: string,
  consultaId: string,
  desde: EstadoConsulta | null,
  hasta: EstadoConsulta,
  usuarioId: string | null,
  motivo: string | null = null,
): Promise<void> {
  await tx
    .insert(e.transicionesConsulta)
    .values({ orgId, consultaId, desde, hasta, usuarioId, motivo });
}

export async function cargarCalendario(tx: Tx): Promise<Calendario> {
  const [org] = await tx.select({ zona: e.organizaciones.zonaHoraria }).from(e.organizaciones);
  const horarios = await tx.select().from(e.horarios);
  const feriados = await tx.select().from(e.feriados);
  return {
    zonaHoraria: org?.zona ?? 'America/Argentina/Buenos_Aires',
    horarios: horarios.map((h) => ({ dia: h.diaSemana, desde: h.desde, hasta: h.hasta })),
    feriados: feriados.map((f) => f.fecha),
  };
}
