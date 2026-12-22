// Lógica pura de los gráficos (sin DOM): escalas, agrupación y geometría.
export const escalaLineal = ([d0, d1]: [number, number], [r0, r1]: [number, number]) => {
  const span = d1 - d0;
  return (v: number) => (span === 0 ? r0 : r0 + ((v - d0) / span) * (r1 - r0));
};

/** Marcas del eje con pasos 1-2-5 (de 0 hasta un múltiplo que cubre `max`). */
export function ticksBonitos(max: number, objetivo = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const bruto = max / objetivo;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const f = bruto / potencia;
  const paso = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * potencia;
  const ticks: number[] = [];
  for (let v = 0; v < max + paso * 0.999; v += paso) ticks.push(Math.round(v * 1e6) / 1e6);
  if ((ticks.at(-1) ?? 0) < max) ticks.push((ticks.at(-1) ?? 0) + paso);
  return ticks;
}

/** Deja las `max - 1` mayores y pliega el resto en una fila final (nunca se inventan más tramas). */
export function agruparResto<T extends { clave: string; cantidad: number }>(
  filas: T[],
  max: number,
  etiquetaResto: string,
): { clave: string; cantidad: number }[] {
  if (filas.length <= max) return filas.map(({ clave, cantidad }) => ({ clave, cantidad }));
  const orden = [...filas].sort((a, b) => b.cantidad - a.cantidad);
  const cabeza = orden.slice(0, max - 1).map(({ clave, cantidad }) => ({ clave, cantidad }));
  const resto = orden.slice(max - 1).reduce((s, f) => s + f.cantidad, 0);
  return [...cabeza, { clave: etiquetaResto, cantidad: resto }];
}

/** Ángulos (radianes, desde las 12 en sentido horario) de cada parte; vacío si el total es 0. */
export function angulos(valores: number[]): { inicio: number; fin: number }[] {
  const total = valores.reduce((s, v) => s + v, 0);
  if (total <= 0) return [];
  let acum = 0;
  return valores.map((v) => {
    const inicio = acum;
    acum += (v / total) * Math.PI * 2;
    return { inicio, fin: acum };
  });
}

/** Nivel 0..niveles; 0 solo si el valor es 0 (todo lo demás se ve). */
export function nivelDeIntensidad(valor: number, max: number, niveles: number): number {
  if (valor <= 0 || max <= 0) return 0;
  return Math.max(1, Math.ceil((valor / max) * niveles));
}

export const fmt = (n: number, dec = 0) =>
  new Intl.NumberFormat('es-AR', { maximumFractionDigits: dec }).format(n);
