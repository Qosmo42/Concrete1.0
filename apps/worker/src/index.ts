import type { crearAccesoPlataforma } from '@plataforma/db/plataforma';
import {
  ejecutarTrabajo,
  type NombreTrabajo,
  organizacionesActivas,
  TRABAJOS,
} from './planificador';
import type { Dependencias } from './trabajos';

export type { Dependencias } from './trabajos';

const MINUTO = 60_000;
// Frecuencia de cada trabajo (idempotentes: repetirlos no duplica nada).
const CADA: Record<NombreTrabajo, number> = {
  vencimientos: 5 * MINUTO,
  'avisos-areas': 5 * MINUTO,
  cierres: 15 * MINUTO,
};

type Registro = {
  info: (datos: Record<string, unknown>, mensaje: string) => void;
  error: (datos: Record<string, unknown>, mensaje: string) => void;
};

/**
 * Corre los trabajos periódicos dentro del mismo proceso, sin cola ni Valkey. Cada trabajo
 * evita solaparse consigo mismo. Devuelve una función que los detiene.
 */
export function iniciarTareas(
  dep: Dependencias,
  plataforma: ReturnType<typeof crearAccesoPlataforma>,
  logger: Registro,
): () => void {
  const enCurso = new Set<NombreTrabajo>();
  const correr = async (nombre: NombreTrabajo) => {
    if (enCurso.has(nombre)) return;
    enCurso.add(nombre);
    try {
      const resultado = await ejecutarTrabajo(
        nombre,
        dep,
        await organizacionesActivas(plataforma),
        (org, error) =>
          logger.error(
            { trabajo: nombre, org, error: error instanceof Error ? error.message : 'desconocido' },
            'falló el trabajo',
          ),
      );
      logger.info(
        { trabajo: nombre, organizaciones: Object.keys(resultado).length },
        'trabajo terminado',
      );
    } catch (error) {
      logger.error(
        { trabajo: nombre, error: error instanceof Error ? error.message : 'desconocido' },
        'trabajo fallido',
      );
    } finally {
      enCurso.delete(nombre);
    }
  };
  const nombres = Object.keys(TRABAJOS) as NombreTrabajo[];
  const primera = setTimeout(() => nombres.forEach((n) => void correr(n)), 10_000);
  const relojes = nombres.map((n) => setInterval(() => void correr(n), CADA[n]));
  return () => {
    clearTimeout(primera);
    for (const r of relojes) clearInterval(r);
  };
}
