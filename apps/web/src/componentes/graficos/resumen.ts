// Textos de resumen de los gráficos: la misma información, sin depender de verlos.
export type FilaBarra = { clave: string; cantidad: number };

export const porcentaje = (parte: number, total: number) =>
  total <= 0 ? 0 : Math.round((parte / total) * 100);

export function resumenBarras(titulo: string, filas: FilaBarra[]): string {
  const total = filas.reduce((s, f) => s + f.cantidad, 0);
  if (total === 0) return `${titulo}: todavía no hay datos de este período.`;
  const mayor = filas.reduce((a, b) => (b.cantidad > a.cantidad ? b : a));
  return `${titulo}: ${total} en total. Mayor: ${mayor.clave}, ${mayor.cantidad} (${porcentaje(mayor.cantidad, total)} %).`;
}

export function resumenProporcion(titulo: string, parte: number, total: number): string {
  return `${titulo}: ${parte} de ${total} (${porcentaje(parte, total)} %).`;
}

const n1 = (v: number) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(v);
export const DIAS_SEMANA = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
];

export function mediana(v: number[]): number | null {
  if (v.length === 0) return null;
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? (o[m] as number) : ((o[m - 1] as number) + (o[m] as number)) / 2;
}

export function resumenSerie(
  titulo: string,
  periodos: string[],
  valores: number[],
  unidad: string,
): string {
  const total = valores.reduce((s, v) => s + v, 0);
  if (periodos.length === 0 || total === 0)
    return `${titulo}: todavía no hay datos de este período.`;
  let imax = 0;
  valores.forEach((v, i) => {
    if (v > (valores[imax] ?? 0)) imax = i;
  });
  return `${titulo}: ${n1(total)} ${unidad} entre ${periodos[0]} y ${periodos.at(-1)}. Pico: ${n1(valores[imax] ?? 0)} el ${periodos[imax]}. Último período: ${n1(valores.at(-1) ?? 0)}.`;
}

export function resumenHistograma(titulo: string, tramos: FilaBarra[]): string {
  const total = tramos.reduce((s, f) => s + f.cantidad, 0);
  if (total === 0) return `${titulo}: todavía no hay datos de este período.`;
  const mayor = tramos.reduce((a, b) => (b.cantidad > a.cantidad ? b : a));
  return `${titulo}: ${total} consultas resueltas. El tramo más frecuente es ${mayor.clave}, con ${mayor.cantidad} (${porcentaje(mayor.cantidad, total)} %).`;
}

export function resumenCalor(
  titulo: string,
  celdas: { dia: number; hora: number; cantidad: number }[],
): string {
  const total = celdas.reduce((s, c) => s + c.cantidad, 0);
  if (total === 0) return `${titulo}: todavía no hay datos de este período.`;
  const pico = celdas.reduce((a, b) => (b.cantidad > a.cantidad ? b : a));
  return `${titulo}: el pico es ${DIAS_SEMANA[pico.dia]} a las ${pico.hora} h con ${pico.cantidad} consultas (${total} en total).`;
}

/** "+12 %" / "−5 %" / "sin cambios"; null si no hay base (anterior = 0). */
export function variacion(actual: number, anterior: number): string | null {
  if (anterior === 0) return null;
  const v = Math.round(((actual - anterior) / anterior) * 100);
  if (v === 0) return 'sin cambios';
  return `${v > 0 ? '+' : '−'}${Math.abs(v)} %`;
}
