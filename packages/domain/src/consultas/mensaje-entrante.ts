import { type Consulta, ESTADOS_ACTIVOS } from './tipos';

const DIA_MS = 24 * 3_600_000;

export type Asignacion =
  | { accion: 'asignar'; consultaId: string; reactivar: boolean }
  | { accion: 'reabrir'; consultaId: string }
  | { accion: 'crear' };

// Qué hacer con un mensaje del afiliado. El sistema sugiere; la operadora puede reasignarlo.
export function resolverAsignacionMensaje(datos: {
  consultas: readonly Consulta[];
  ahora: Date;
  diasReapertura?: number;
}): Asignacion {
  const dias = datos.diasReapertura ?? 7;
  const activa = [...datos.consultas]
    .filter((c) => ESTADOS_ACTIVOS.includes(c.estado))
    .sort((a, b) => b.creadaEn.getTime() - a.creadaEn.getTime())[0];
  if (activa) {
    return {
      accion: 'asignar',
      consultaId: activa.id,
      reactivar: activa.estado === 'esperando_afiliado',
    };
  }

  const reabrible = [...datos.consultas]
    .filter((c) => c.estado === 'resuelta')
    .filter(
      (c) => datos.ahora.getTime() < (c.resueltaEn ?? c.estadoDesde).getTime() + dias * DIA_MS,
    )
    .sort(
      (a, b) =>
        (b.resueltaEn ?? b.estadoDesde).getTime() - (a.resueltaEn ?? a.estadoDesde).getTime(),
    )[0];
  if (reabrible) return { accion: 'reabrir', consultaId: reabrible.id };

  return { accion: 'crear' };
}

// Esperando afiliado y Resuelta pasan a Cerrada a los 7 días sin novedades.
export function consultasACerrar(datos: {
  consultas: readonly Consulta[];
  ahora: Date;
  dias?: number;
}): string[] {
  const limite = (datos.dias ?? 7) * DIA_MS;
  return datos.consultas
    .filter((c) => {
      if (c.estado === 'esperando_afiliado') {
        return datos.ahora.getTime() >= c.estadoDesde.getTime() + limite;
      }
      if (c.estado === 'resuelta') {
        return datos.ahora.getTime() >= (c.resueltaEn ?? c.estadoDesde).getTime() + limite;
      }
      return false;
    })
    .map((c) => c.id);
}
