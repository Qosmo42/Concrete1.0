import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { ConfiguracionInvalida } from '../errores';
import type { Calendario } from './calendario';

const HORA_MS = 3_600_000;
const DIAS_MAXIMOS_DE_BUSQUEDA = 400;

export function fechaLocal(instante: Date, zonaHoraria: string): string {
  return formatInTimeZone(instante, zonaHoraria, 'yyyy-MM-dd');
}

function sumarDias(fecha: string, dias: number): string {
  const base = new Date(`${fecha}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() + dias);
  return base.toISOString().slice(0, 10);
}

function diaDeLaSemana(fecha: string): number {
  return new Date(`${fecha}T12:00:00Z`).getUTCDay();
}

type Tramo = { inicio: Date; fin: Date };

function tramosDelDia(fecha: string, calendario: Calendario): Tramo[] {
  if (calendario.feriados.includes(fecha)) return [];
  const dia = diaDeLaSemana(fecha);
  return calendario.horarios
    .filter((h) => h.dia === dia)
    .map((h) => ({
      inicio: fromZonedTime(`${fecha}T${h.desde.slice(0, 5)}:00`, calendario.zonaHoraria),
      fin: fromZonedTime(`${fecha}T${h.hasta.slice(0, 5)}:00`, calendario.zonaHoraria),
    }))
    .sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
}

// El cierre es exclusivo: a las 16:00 en punto ya no es horario hábil.
export function esHorarioHabil(instante: Date, calendario: Calendario): boolean {
  const fecha = fechaLocal(instante, calendario.zonaHoraria);
  return tramosDelDia(fecha, calendario).some(
    (t) => t.inicio.getTime() <= instante.getTime() && instante.getTime() < t.fin.getTime(),
  );
}

// Única función del dominio que calcula plazos en horas hábiles (Doc 6).
export function sumarHorasHabiles(desde: Date, horas: number, calendario: Calendario): Date {
  if (horas < 0 || !Number.isFinite(horas)) {
    throw new ConfiguracionInvalida('Las horas de plazo no pueden ser negativas');
  }
  if (calendario.horarios.length === 0) {
    throw new ConfiguracionInvalida('La organización no tiene horario de atención configurado');
  }
  if (horas === 0) return new Date(desde);

  let restante = horas * HORA_MS;
  let fecha = fechaLocal(desde, calendario.zonaHoraria);
  for (let i = 0; i < DIAS_MAXIMOS_DE_BUSQUEDA; i++) {
    for (const tramo of tramosDelDia(fecha, calendario)) {
      const inicio = Math.max(tramo.inicio.getTime(), desde.getTime());
      const disponible = tramo.fin.getTime() - inicio;
      if (disponible <= 0) continue;
      if (restante <= disponible) return new Date(inicio + restante);
      restante -= disponible;
    }
    fecha = sumarDias(fecha, 1);
  }
  throw new ConfiguracionInvalida('No se encontró horario hábil para calcular el plazo');
}
