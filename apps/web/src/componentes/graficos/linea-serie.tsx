import { t } from '../../textos/es-ar';
import { Anuncio, estilo, Leyenda, Marcador, TooltipSvg, TXT, useActivo, useAncho } from './base';
import { escalaLineal, fmt, ticksBonitos } from './escalas';
import { Marco } from './marco';

export type SerieLinea = { nombre: string; valores: number[]; punteada?: boolean };
const ALTO = 260;
const M = { i: 36, d: 12, s: 14, b: 28 };

/**
 * Serie temporal con línea fina de 2px. `area` agrega filetes verticales hasta la base
 * (trazo, sin relleno ni degradado). Cada serie lleva guion y marcador propios.
 */
export function LineaSerie({
  id,
  titulo,
  periodos,
  series,
  area = false,
  selector,
  resumen,
  unidad = '',
}: {
  id: string;
  titulo: string;
  periodos: string[];
  series: SerieLinea[];
  area?: boolean;
  selector?: React.ReactNode;
  resumen: string;
  unidad?: string;
}) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const n = periodos.length;
  const { activo, setActivo, propsTeclado } = useActivo(n);
  const maxVal = Math.max(0, ...series.flatMap((s) => s.valores));
  const ticks = ticksBonitos(maxVal, 4);
  const yEsc = escalaLineal([0, ticks.at(-1) ?? 1], [ALTO - M.b, M.s]);
  const plotW = Math.max(10, ancho - M.i - M.d);
  const xEsc = (i: number) => M.i + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const cadaK = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 64))));
  const conMarcas = n <= 31;
  const total = series.reduce((s, x) => s + x.valores.reduce((a, b) => a + b, 0), 0);
  const nombresFinales = ancho >= 520 && series.length > 1;

  return (
    <Marco
      id={id}
      titulo={titulo}
      selector={selector}
      resumen={resumen}
      vacio={n === 0 || total === 0}
      leyenda={
        series.length > 1 ? (
          <Leyenda tipo="linea" items={series.map((s, i) => ({ nombre: s.nombre, indice: i }))} />
        ) : null
      }
      tabla={{
        titulo,
        columnas: [t.indicadores.colPeriodo, ...series.map((s) => s.nombre)],
        filas: periodos.map((p, i) => [p, ...series.map((s) => s.valores[i] ?? 0)]),
      }}
    >
      <div ref={ref}>
        {ancho > 0 ? (
          <svg
            data-grafico
            width={ancho}
            height={ALTO}
            role="img"
            aria-label={resumen}
            className="block touch-pan-y"
            onPointerLeave={() => setActivo(null)}
            onPointerMove={(e) => {
              const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
              setActivo(Math.min(n - 1, Math.max(0, Math.round(((x - M.i) / plotW) * (n - 1)))));
            }}
            {...propsTeclado}
          >
            {ticks.map((v) => (
              <g key={v}>
                <line
                  x1={M.i}
                  x2={ancho - M.d}
                  y1={yEsc(v)}
                  y2={yEsc(v)}
                  stroke="var(--linea)"
                  strokeWidth="1"
                />
                <text x={M.i - 6} y={yEsc(v) + 4} textAnchor="end" style={TXT}>
                  {fmt(v)}
                </text>
              </g>
            ))}
            <line
              x1={M.i}
              x2={ancho - M.d}
              y1={yEsc(0)}
              y2={yEsc(0)}
              stroke="var(--tinta)"
              strokeWidth="1"
            />
            {area
              ? periodos.map((p, i) => (
                  <line
                    key={p}
                    x1={xEsc(i)}
                    x2={xEsc(i)}
                    y1={yEsc(Math.max(...series.map((s) => s.valores[i] ?? 0)))}
                    y2={yEsc(0)}
                    stroke="var(--linea)"
                    strokeWidth="1"
                  />
                ))
              : null}
            {periodos.map((p, i) =>
              i % cadaK === 0 ? (
                <text key={p} x={xEsc(i)} y={ALTO - 10} textAnchor="middle" style={TXT}>
                  {p}
                </text>
              ) : null,
            )}
            {activo !== null ? (
              <line
                x1={xEsc(activo)}
                x2={xEsc(activo)}
                y1={M.s}
                y2={yEsc(0)}
                stroke="var(--tinta)"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
            ) : null}
            {series.map((s, k) => {
              const e = estilo(k);
              const d = s.valores.map((v, i) => `${i ? 'L' : 'M'}${xEsc(i)} ${yEsc(v)}`).join('');
              return (
                <g key={s.nombre}>
                  <path
                    d={d}
                    fill="none"
                    stroke={e.color}
                    strokeWidth="2"
                    strokeDasharray={s.punteada ? '3 3' : e.guion}
                    strokeLinejoin="round"
                    opacity={s.punteada ? 0.7 : 1}
                  />
                  {conMarcas ? (
                    s.valores.map((v, i) => (
                      <Marcador
                        key={`${s.nombre}-${periodos[i]}`}
                        forma={e.forma}
                        x={xEsc(i)}
                        y={yEsc(v)}
                        r={3.5}
                        color={e.color}
                      />
                    ))
                  ) : activo !== null ? (
                    <Marcador
                      forma={e.forma}
                      x={xEsc(activo)}
                      y={yEsc(s.valores[activo] ?? 0)}
                      r={4}
                      color={e.color}
                    />
                  ) : null}
                  {nombresFinales && n > 0 ? (
                    <text
                      x={ancho - M.d}
                      y={yEsc(s.valores.at(-1) ?? 0) - 9}
                      textAnchor="end"
                      style={{ ...TXT, fill: 'var(--tinta)' }}
                    >
                      {s.nombre}
                    </text>
                  ) : null}
                </g>
              );
            })}
            {activo !== null && periodos[activo] !== undefined ? (
              <TooltipSvg
                x={xEsc(activo)}
                y={M.s + 24}
                ancho={ancho}
                alto={ALTO}
                lineas={[
                  periodos[activo] as string,
                  ...series.map((s) => `${s.nombre}: ${fmt(s.valores[activo] ?? 0)}${unidad}`),
                ]}
              />
            ) : null}
          </svg>
        ) : null}
        <Anuncio
          texto={
            activo !== null
              ? `${periodos[activo]}: ${series.map((s) => `${s.nombre} ${s.valores[activo] ?? 0}`).join(', ')}`
              : ''
          }
        />
      </div>
    </Marco>
  );
}
