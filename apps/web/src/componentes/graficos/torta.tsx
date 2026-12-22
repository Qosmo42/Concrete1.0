import { t } from '../../textos/es-ar';
import {
  Anuncio,
  Leyenda,
  Patrones,
  rellenoDe,
  TXT,
  TXT_TINTA,
  useActivo,
  useAncho,
  useIdSvg,
} from './base';
import { agruparResto, angulos, fmt } from './escalas';
import { Marco } from './marco';
import { type FilaBarra, porcentaje, resumenBarras } from './resumen';

const polar = (cx: number, cy: number, r: number, a: number): [number, number] => [
  cx + r * Math.sin(a),
  cy - r * Math.cos(a),
];

function arco(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number) {
  const g = a1 - a0 >= Math.PI * 2 - 1e-6 ? a0 + Math.PI * 2 - 0.0001 : a1;
  const grande = g - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = polar(cx, cy, r1, a0);
  const [x1, y1] = polar(cx, cy, r1, g);
  if (r0 <= 0) return `M${cx} ${cy}L${x0} ${y0}A${r1} ${r1} 0 ${grande} 1 ${x1} ${y1}Z`;
  const [x2, y2] = polar(cx, cy, r0, g);
  const [x3, y3] = polar(cx, cy, r0, a0);
  return `M${x0} ${y0}A${r1} ${r1} 0 ${grande} 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 ${grande} 0 ${x3} ${y3}Z`;
}

/** Torta o dona con tramas, etiquetas directas con porcentaje y leyenda con cifras en texto. */
export function Torta({
  id,
  titulo,
  filas: filasBrutas,
  dona = false,
  selector,
}: {
  id: string;
  titulo: string;
  filas: FilaBarra[];
  dona?: boolean;
  selector?: React.ReactNode;
}) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const uid = useIdSvg();
  const filas = agruparResto(
    filasBrutas.filter((f) => f.cantidad > 0),
    6,
    t.indicadores.otros,
  );
  const total = filas.reduce((s, f) => s + f.cantidad, 0);
  const arcos = angulos(filas.map((f) => f.cantidad));
  const { activo, setActivo, propsTeclado } = useActivo(filas.length);
  const ancha = ancho >= 460;
  const alto = ancha ? 260 : Math.max(180, Math.min(ancho, 260));
  const cx = ancho / 2;
  const cy = alto / 2;
  const r = Math.max(40, Math.min(alto / 2 - 8, ancha ? alto / 2 - 28 : ancho / 2 - 8, 110));
  const a = activo === null ? null : filas[activo];

  return (
    <Marco
      id={id}
      titulo={titulo}
      selector={selector}
      resumen={resumenBarras(titulo, filas)}
      vacio={total === 0}
      leyenda={
        <ul className="mt-2 grid gap-1 text-[13px]">
          {filas.map((f, i) => (
            <li key={f.clave} className="flex items-center gap-2">
              <Leyenda tipo="barra" items={[{ nombre: '', indice: i }]} />
              <span className="min-w-0 flex-1 break-words">{f.clave}</span>
              <span className="folio shrink-0 text-tinta">
                {fmt(f.cantidad)} · {porcentaje(f.cantidad, total)} %
              </span>
            </li>
          ))}
        </ul>
      }
      tabla={{
        titulo,
        columnas: [
          t.indicadores.colCategoria,
          t.indicadores.colCantidad,
          t.indicadores.colPorcentaje,
        ],
        filas: filas.map((f) => [f.clave, f.cantidad, `${porcentaje(f.cantidad, total)} %`]),
      }}
    >
      <div ref={ref}>
        {ancho > 0 ? (
          <svg
            data-grafico
            width={ancho}
            height={alto}
            role="img"
            aria-label={resumenBarras(titulo, filas)}
            className="block"
            {...propsTeclado}
          >
            <Patrones id={uid} />
            {arcos.map((g, i) => {
              const f = filas[i];
              if (!f) return null;
              const medio = (g.inicio + g.fin) / 2;
              const [lx, ly] = polar(cx, cy, r + 14, medio);
              const [px, py] = polar(cx, cy, r + 3, medio);
              const derecha = Math.sin(medio) >= 0;
              const pct = porcentaje(f.cantidad, total);
              const d = arco(
                cx,
                cy,
                dona ? r * 0.58 : 0,
                activo === i ? r + 4 : r,
                g.inicio,
                g.fin,
              );
              return (
                <g
                  key={f.clave}
                  onPointerEnter={() => setActivo(i)}
                  onPointerLeave={() => setActivo(null)}
                  onPointerDown={() => setActivo(i)}
                >
                  <path d={d} fill={rellenoDe(uid, i)} stroke="var(--papel)" strokeWidth="2" />
                  <path d={d} fill="none" stroke="var(--tinta)" strokeWidth="1" />
                  {ancha && pct >= 4 ? (
                    <>
                      <line
                        x1={px}
                        y1={py}
                        x2={lx}
                        y2={ly}
                        stroke="var(--tinta-suave)"
                        strokeWidth="1"
                      />
                      <text
                        x={lx + (derecha ? 4 : -4)}
                        y={ly + 4}
                        textAnchor={derecha ? 'start' : 'end'}
                        style={TXT_TINTA}
                      >
                        {f.clave.length > 18 ? `${f.clave.slice(0, 17)}…` : f.clave} {pct} %
                      </text>
                    </>
                  ) : null}
                </g>
              );
            })}
            {dona ? (
              <g>
                <text
                  x={cx}
                  y={cy + 2}
                  textAnchor="middle"
                  style={{ ...TXT_TINTA, fontFamily: 'var(--font-display)', fontSize: 24 }}
                >
                  {a ? `${porcentaje(a.cantidad, total)} %` : fmt(total)}
                </text>
                <text x={cx} y={cy + 20} textAnchor="middle" style={TXT}>
                  {a
                    ? a.clave.length > 14
                      ? `${a.clave.slice(0, 13)}…`
                      : a.clave
                    : t.indicadores.enTotal}
                </text>
              </g>
            ) : null}
          </svg>
        ) : null}
        <Anuncio
          texto={a ? `${a.clave}: ${a.cantidad} (${porcentaje(a.cantidad, total)} %)` : ''}
        />
      </div>
    </Marco>
  );
}
