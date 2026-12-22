import { t } from '../../textos/es-ar';
import { Anuncio, estilo, Leyenda, Marcador, TooltipSvg, TXT, useActivo, useAncho } from './base';
import { escalaLineal, fmt, ticksBonitos } from './escalas';
import { Marco } from './marco';

export type SerieDispersion = { nombre: string; puntos: { x: number; y: number }[] };
const ALTO = 280;
const M = { i: 44, d: 12, s: 12, b: 42 };

/** Dispersión con ejes rotulados; cada serie con forma de punto distinta. */
export function Dispersion({
  id,
  titulo,
  series,
  ejeX,
  ejeY,
  resumen,
  selector,
}: {
  id: string;
  titulo: string;
  series: SerieDispersion[];
  ejeX: string;
  ejeY: string;
  resumen: string;
  selector?: React.ReactNode;
}) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const todos = series.flatMap((s, k) => s.puntos.map((p) => ({ ...p, k, serie: s.nombre })));
  const { activo, setActivo, propsTeclado } = useActivo(todos.length);
  const tx = ticksBonitos(Math.max(0, ...todos.map((p) => p.x)), 5);
  const ty = ticksBonitos(Math.max(0, ...todos.map((p) => p.y)), 4);
  const xe = escalaLineal([0, tx.at(-1) ?? 1], [M.i, ancho - M.d]);
  const ye = escalaLineal([0, ty.at(-1) ?? 1], [ALTO - M.b, M.s]);
  const a = activo === null ? null : todos[activo];

  return (
    <Marco
      id={id}
      titulo={titulo}
      selector={selector}
      resumen={resumen}
      vacio={todos.length === 0}
      leyenda={
        <Leyenda tipo="punto" items={series.map((s, i) => ({ nombre: s.nombre, indice: i }))} />
      }
      tabla={{
        titulo,
        columnas: [t.indicadores.colSerie, ejeX, ejeY],
        filas: todos.map((p) => [p.serie, p.x, Math.round(p.y * 10) / 10]),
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
            className="block"
            {...propsTeclado}
          >
            {ty.map((v) => (
              <g key={`y${v}`}>
                <line x1={M.i} x2={ancho - M.d} y1={ye(v)} y2={ye(v)} stroke="var(--linea)" />
                <text x={M.i - 6} y={ye(v) + 4} textAnchor="end" style={TXT}>
                  {fmt(v)}
                </text>
              </g>
            ))}
            {tx.map((v) => (
              <text key={`x${v}`} x={xe(v)} y={ALTO - M.b + 16} textAnchor="middle" style={TXT}>
                {fmt(v)}
              </text>
            ))}
            <line x1={M.i} x2={ancho - M.d} y1={ye(0)} y2={ye(0)} stroke="var(--tinta)" />
            <line x1={M.i} x2={M.i} y1={M.s} y2={ye(0)} stroke="var(--tinta)" />
            <text x={(M.i + ancho - M.d) / 2} y={ALTO - 6} textAnchor="middle" style={TXT}>
              {ejeX}
            </text>
            <text x={M.s} y={M.s - 2} style={TXT}>
              {ejeY}
            </text>
            {todos.map((p, i) => {
              const e = estilo(p.k);
              return (
                <g
                  // biome-ignore lint/suspicious/noArrayIndexKey: puntos sin identidad propia
                  key={i}
                  onPointerEnter={() => setActivo(i)}
                  onPointerLeave={() => setActivo(null)}
                  onPointerDown={() => setActivo(i)}
                  opacity={activo === null || activo === i ? 1 : 0.6}
                >
                  <circle cx={xe(p.x)} cy={ye(p.y)} r="12" fill="transparent" />
                  <Marcador
                    forma={e.forma}
                    x={xe(p.x)}
                    y={ye(p.y)}
                    r={activo === i ? 5.5 : 4}
                    color={e.color}
                  />
                </g>
              );
            })}
            {a ? (
              <TooltipSvg
                x={xe(a.x)}
                y={ye(a.y)}
                ancho={ancho}
                alto={ALTO}
                lineas={[a.serie, `${ejeX}: ${fmt(a.x)}`, `${ejeY}: ${fmt(a.y, 1)}`]}
              />
            ) : null}
          </svg>
        ) : null}
        <Anuncio
          texto={a ? `${a.serie}: ${ejeX} ${a.x}, ${ejeY} ${Math.round(a.y * 10) / 10}` : ''}
        />
      </div>
    </Marco>
  );
}
