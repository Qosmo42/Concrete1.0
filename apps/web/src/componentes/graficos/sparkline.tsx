/**
 * Micro-gráfico en matriz de puntos: una columna de cuadraditos por valor, hasta `ancho` px.
 * El último valor va en el color de marca; los anteriores, en tinta suave. Va con su valor en texto al lado.
 */
export function Sparkline({
  valores,
  etiqueta,
  ancho = 96,
  alto = 28,
}: {
  valores: number[];
  etiqueta: string;
  ancho?: number;
  alto?: number;
}) {
  if (valores.length < 2) return null;
  const celda = 4;
  const hueco = 1.5;
  const paso = celda + hueco;
  const maxColumnas = Math.max(2, Math.floor(ancho / paso));
  // Si hay más períodos que columnas, se agrupan sumando para que entren.
  const tam = Math.ceil(valores.length / maxColumnas);
  const col: number[] = [];
  for (let i = 0; i < valores.length; i += tam)
    col.push(valores.slice(i, i + tam).reduce((s, v) => s + v, 0));
  const max = Math.max(...col, 1);
  const filasMax = Math.max(2, Math.floor(alto / paso));
  const w = col.length * paso - hueco;
  return (
    <svg
      width={w}
      height={filasMax * paso - hueco}
      role="img"
      aria-label={etiqueta}
      className="shrink-0"
    >
      {col.map((v, c) => {
        const n = v <= 0 ? 0 : Math.max(1, Math.round((v / max) * filasMax));
        const ultima = c === col.length - 1;
        return Array.from({ length: Math.max(n, 1) }, (_, f) => (
          <rect
            // biome-ignore lint/suspicious/noArrayIndexKey: posiciones fijas de una grilla
            key={`${c}-${f}`}
            x={c * paso}
            y={filasMax * paso - hueco - (f + 1) * paso + hueco}
            width={celda}
            height={celda}
            rx="0.8"
            fill={ultima ? 'var(--color-principal)' : 'var(--tinta-suave)'}
            opacity={n === 0 ? 0.25 : ultima ? 1 : 0.55}
          />
        ));
      })}
    </svg>
  );
}
