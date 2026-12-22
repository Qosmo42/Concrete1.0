import { type Consulta, estaAbierta } from '../consultas/tipos';
import type { Calendario } from './calendario';
import { esHorarioHabil } from './horas-habiles';
import { plazoVencido } from './plazos';

export type ConsultaConPlazos = Consulta & { derivacionPlazoVenceEn: Date | null };

export type AccionPlazo =
  | { tipo: 'escalar'; consultaId: string }
  | {
      tipo: 'avisar_administracion';
      consultaId: string;
      motivo: 'urgente_vencida_fuera_de_horario';
    };

const ESTADOS_CON_AVISO: readonly Consulta['estado'][] = [
  'nueva',
  'en_atencion',
  'derivada',
  'respuesta_area',
];

// El worker llama a esta función periódicamente. `avisadas` evita avisar dos veces lo mismo.
export function evaluarVencimientos(datos: {
  consultas: readonly ConsultaConPlazos[];
  ahora: Date;
  calendario: Calendario;
  avisadas?: ReadonlySet<string>;
}): AccionPlazo[] {
  const acciones: AccionPlazo[] = [];
  for (const c of datos.consultas) {
    if (!estaAbierta(c.estado)) continue;
    if (c.estado === 'derivada' && plazoVencido(c.derivacionPlazoVenceEn, datos.ahora)) {
      acciones.push({ tipo: 'escalar', consultaId: c.id });
    }
    const plazo =
      c.estado === 'derivada' ? (c.derivacionPlazoVenceEn ?? c.plazoVenceEn) : c.plazoVenceEn;
    if (
      c.prioridad === 'urgente' &&
      ESTADOS_CON_AVISO.includes(c.estado) &&
      plazo !== null &&
      plazoVencido(plazo, datos.ahora) &&
      !esHorarioHabil(plazo, datos.calendario) &&
      !datos.avisadas?.has(c.id)
    ) {
      acciones.push({
        tipo: 'avisar_administracion',
        consultaId: c.id,
        motivo: 'urgente_vencida_fuera_de_horario',
      });
    }
  }
  return acciones;
}

function grupoDeBandeja(c: Consulta, ahora: Date, calendario: Calendario): number {
  if (!estaAbierta(c.estado)) return 4;
  const vencida = plazoVencido(c.plazoVenceEn, ahora);
  if (
    c.prioridad === 'urgente' &&
    vencida &&
    c.plazoVenceEn &&
    !esHorarioHabil(c.plazoVenceEn, calendario)
  )
    return 0;
  if (c.prioridad === 'urgente') return 1;
  if (vencida) return 2;
  return 3;
}

// Nada urgente se esconde: urgentes vencidas fuera de horario arriba de todo, después
// urgentes, vencidas y el resto; dentro de cada grupo, el plazo más cercano primero.
export function ordenarBandeja<T extends Consulta>(
  consultas: readonly T[],
  ahora: Date,
  calendario: Calendario,
): T[] {
  return [...consultas].sort((a, b) => {
    const porGrupo = grupoDeBandeja(a, ahora, calendario) - grupoDeBandeja(b, ahora, calendario);
    if (porGrupo !== 0) return porGrupo;
    const pa = a.plazoVenceEn?.getTime() ?? Number.POSITIVE_INFINITY;
    const pb = b.plazoVenceEn?.getTime() ?? Number.POSITIVE_INFINITY;
    return pa === pb ? 0 : pa < pb ? -1 : 1;
  });
}
