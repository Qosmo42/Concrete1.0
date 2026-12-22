// Generador pseudoaleatorio determinista: las semillas dan siempre los mismos datos.
export function crearAzar(semilla: number) {
  let estado = semilla >>> 0;
  const siguiente = () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    siguiente,
    entero: (minimo: number, maximo: number) =>
      minimo + Math.floor(siguiente() * (maximo - minimo + 1)),
  };
}

export function elegir<T>(lista: readonly T[], indice: number): T {
  const valor = lista[((indice % lista.length) + lista.length) % lista.length];
  if (valor === undefined) throw new Error('Lista vacía');
  return valor;
}

export const HORA_MS = 3_600_000;
export const DIA_MS = 24 * HORA_MS;

export function logoSvg(letra: string, color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="${color}"/><text x="32" y="43" font-size="32" text-anchor="middle" fill="#ffffff" font-family="sans-serif">${letra}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
