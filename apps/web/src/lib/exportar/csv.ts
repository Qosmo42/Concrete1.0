import type { Celda, TablaDatos } from './tabla';

const SEPARADOR = ';';

/** Una celda de texto que empieza con = + - @ (o tab/CR) se prefija con ' para que no ejecute fórmulas. */
export function neutralizarFormula(valor: Celda): string {
  if (valor === null) return '';
  if (typeof valor === 'number') return String(valor).replace('.', ',');
  return /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
}

function celda(valor: Celda): string {
  const s = neutralizarFormula(valor);
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const linea = (cs: Celda[]) => cs.map(celda).join(SEPARADOR);

/** CSV con BOM UTF-8, `;` como separador y coma decimal (Excel en es-AR). Varias tablas: separadas por una línea vacía. */
export function construirCsv(...tablas: TablaDatos[]): string {
  const cuerpo = tablas
    .map((t) =>
      [
        ...(tablas.length > 1 ? [celda(t.titulo)] : []),
        linea(t.columnas),
        ...t.filas.map(linea),
      ].join('\r\n'),
    )
    .join('\r\n\r\n');
  return `\uFEFF${cuerpo}\r\n`;
}
