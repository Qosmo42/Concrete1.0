export type Atajo =
  'hoy' | '7d' | '30d' | 'mes' | 'mes-anterior' | 'trimestre' | 'anio' | 'personalizado';
export type Agrupar = 'dia' | 'semana' | 'mes';
export type Rango = { desde: string; hasta: string };

export const ATAJOS: Atajo[] = [
  'hoy',
  '7d',
  '30d',
  'mes',
  'mes-anterior',
  'trimestre',
  'anio',
  'personalizado',
];

const dos = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const aFecha = (s: string) => {
  const [a = 0, m = 1, d = 1] = s.split('-').map(Number);
  return new Date(a, m - 1, d);
};
const sumarDias = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function esFechaIso(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return iso(aFecha(s)) === s;
}

export function rangoDeAtajo(atajo: Exclude<Atajo, 'personalizado'>, hoy: Date): Rango {
  const fin = iso(hoy);
  switch (atajo) {
    case 'hoy':
      return { desde: fin, hasta: fin };
    case '7d':
      return { desde: iso(sumarDias(hoy, -6)), hasta: fin };
    case '30d':
      return { desde: iso(sumarDias(hoy, -29)), hasta: fin };
    case 'mes':
      return { desde: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), hasta: fin };
    case 'mes-anterior':
      return {
        desde: iso(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)),
        hasta: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 0)),
      };
    case 'trimestre':
      return {
        desde: iso(new Date(hoy.getFullYear(), Math.floor(hoy.getMonth() / 3) * 3, 1)),
        hasta: fin,
      };
    case 'anio':
      return { desde: iso(new Date(hoy.getFullYear(), 0, 1)), hasta: fin };
  }
}

export function periodoAnterior({ desde, hasta }: Rango): Rango {
  const dias = Math.round((aFecha(hasta).getTime() - aFecha(desde).getTime()) / 86_400_000) + 1;
  return { desde: iso(sumarDias(aFecha(desde), -dias)), hasta: iso(sumarDias(aFecha(desde), -1)) };
}

export function agruparPeriodo(fecha: string, agrupar: Agrupar): string {
  if (agrupar === 'dia') return fecha;
  if (agrupar === 'mes') return fecha.slice(0, 7);
  const d = aFecha(fecha);
  return iso(sumarDias(d, -((d.getDay() + 6) % 7)));
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** Etiqueta corta de un período agrupado: "20 may", "sem. 18 may", "may 2026". */
export function etiquetaPeriodo(clave: string, agrupar: Agrupar): string {
  if (agrupar === 'mes') {
    const [a = '', m = '1'] = clave.split('-');
    return `${MESES[Number(m) - 1]} ${a}`;
  }
  const d = aFecha(clave);
  const base = `${d.getDate()} ${MESES[d.getMonth()]}`;
  return agrupar === 'semana' ? `sem. ${base}` : base;
}
