import type { Prioridad } from '@plataforma/shared';

// Los temas sensibles (conflicto laboral, despido) se marcan urgentes en la configuración.
export function prioridadInicial(tema: { prioridadDefecto: Prioridad } | null): Prioridad {
  return tema?.prioridadDefecto ?? 'normal';
}
