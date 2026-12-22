import { type Agrupar, ATAJOS, type Atajo, esFechaIso, rangoDeAtajo } from './fechas';

export type Filtros = {
  atajo: Atajo;
  desde: string;
  hasta: string;
  comparar: boolean;
  agrupar: Agrupar;
  tema?: string;
  area?: string;
  canal?: string;
  estado?: string;
  prioridad?: string;
};

const AGRUPAR: Agrupar[] = ['dia', 'semana', 'mes'];
const CLAVES_TEXTO = ['tema', 'area', 'canal', 'estado', 'prioridad'] as const;
const POR_DEFECTO = '30d' as const;

const texto = (v: unknown) =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : undefined;

/** Lee y valida los search params de la URL. Nunca confía en ellos. */
export function leerFiltros(search: Record<string, unknown>, hoy = new Date()): Filtros {
  let atajo: Atajo = ATAJOS.find((a) => a === search.atajo) ?? POR_DEFECTO;
  let desde: string;
  let hasta: string;
  if (
    atajo === 'personalizado' &&
    typeof search.desde === 'string' &&
    typeof search.hasta === 'string' &&
    esFechaIso(search.desde) &&
    esFechaIso(search.hasta)
  ) {
    [desde, hasta] = [search.desde, search.hasta].sort() as [string, string];
  } else {
    const fijo = atajo === 'personalizado' ? POR_DEFECTO : atajo;
    atajo = fijo;
    const r = rangoDeAtajo(fijo, hoy);
    desde = r.desde;
    hasta = r.hasta;
  }
  const filtros: Filtros = {
    atajo,
    desde,
    hasta,
    comparar: search.comparar === true || search.comparar === 'true',
    agrupar: AGRUPAR.find((a) => a === search.agrupar) ?? 'dia',
  };
  for (const k of CLAVES_TEXTO) {
    const v = texto(search[k]);
    if (v) filtros[k] = v;
  }
  return filtros;
}

/** Search params mínimos: omite lo que es igual al valor por defecto. */
export function aSearch(f: Filtros): Record<string, string | boolean> {
  const s: Record<string, string | boolean> = {};
  if (f.atajo !== POR_DEFECTO) s.atajo = f.atajo;
  if (f.atajo === 'personalizado') {
    s.desde = f.desde;
    s.hasta = f.hasta;
  }
  if (f.comparar) s.comparar = true;
  if (f.agrupar !== 'dia') s.agrupar = f.agrupar;
  for (const k of CLAVES_TEXTO) if (f[k]) s[k] = f[k] as string;
  return s;
}

/** Query string para el servidor. `tema` y `area` guardan ids (temaId, areaId). */
export function aQuery(f: Filtros): string {
  const p = new URLSearchParams({
    desde: f.desde,
    hasta: f.hasta,
    agrupar: f.agrupar,
    comparar: f.comparar ? '1' : '0',
  });
  const nombres = {
    tema: 'temaId',
    area: 'areaId',
    canal: 'canal',
    estado: 'estado',
    prioridad: 'prioridad',
  };
  for (const k of CLAVES_TEXTO) if (f[k]) p.set(nombres[k], f[k] as string);
  return p.toString();
}
