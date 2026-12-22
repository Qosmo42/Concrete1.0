import { t } from '../../textos/es-ar';
import { Anuncio, TooltipSvg, TXT, useActivo, useAncho } from './base';
import { nivelDeIntensidad } from './escalas';
import { Marco } from './marco';
import { DIAS_SEMANA, resumenCalor } from './resumen';

const HORAS = Array.from({ length: 24 }, (_, i) => i);
const NIVELES = 4;
const OPACIDAD = [0, 0.22, 0.45, 0.72, 1];
const ORDEN = [1, 2, 3, 4, 5, 6, 0]; // lunes a domingo
const CORTO = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MI = 34;
const MS = 18;

/** Mapa de calor día de semana × hora. Intensidad en pasos de tinta + cifra dentro de la celda si cabe. */
export function MapaCalor({
  id,
  titulo,
  celdas,
  selector,
}: {
  id: string;
  titulo: string;
  celdas: { dia: number; hora: number; cantidad: number }[];
  selector?: React.ReactNode;
}) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const mapa = new Map(celdas.map((c) => [`${c.dia}-${c.hora}`, c.cantidad]));
  const max = Math.max(0, ...celdas.map((c) => c.cantidad));
  const total = celdas.reduce((s, c) => s + c.cantidad, 0);
  const { activo, setActivo, propsTeclado } = useActivo(7 * 24, 24);
  const ancha = Math.max(8, (ancho - MI) / 24);
  const alta = Math.max(22, Math.min(30, ancha));
  const alto = MS + 7 * alta + 4;
  const resumen = resumenCalor(titulo, celdas);
  const aDia = activo === null ? null : (ORDEN[Math.floor(activo / 24)] as number);
  const aHora = activo === null ? null : activo % 24;
  const aCant = aDia === null || aHora === null ? 0 : (mapa.get(`${aDia}-${aHora}`) ?? 0);

  return (
    <Marco
      id={id}
      titulo={titulo}
      selector={selector}
      resumen={resumen}
      vacio={total === 0}
      leyenda={
        <ul className="folio mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-tinta">
          <li>{t.indicadores.menos}</li>
          {OPACIDAD.map((o, i) => (
            <li key={o} className="flex items-center gap-1">
              <svg width="14" height="14" aria-hidden="true">
                <rect
                  x=".5"
                  y=".5"
                  width="13"
                  height="13"
                  fill="var(--color-principal-texto)"
                  fillOpacity={o}
                  stroke="var(--tinta-suave)"
                />
              </svg>
              {i === 0
                ? '0'
                : `${Math.ceil(((i - 1) / NIVELES) * max) + 1}–${Math.ceil((i / NIVELES) * max)}`}
            </li>
          ))}
          <li>{t.indicadores.mas}</li>
        </ul>
      }
      tabla={{
        titulo,
        columnas: [t.indicadores.colDia, ...HORAS.map((h) => `${h} h`)],
        filas: ORDEN.map((d) => [
          DIAS_SEMANA[d] ?? '',
          ...HORAS.map((h) => mapa.get(`${d}-${h}`) ?? 0),
        ]),
      }}
    >
      <div ref={ref}>
        {ancho > 0 ? (
          <svg
            data-grafico
            width={ancho}
            height={alto}
            role="img"
            aria-label={resumen}
            className="block"
            {...propsTeclado}
          >
            {HORAS.map((h) =>
              h % (ancha >= 28 ? 1 : ancha >= 14 ? 2 : 4) === 0 ? (
                <text
                  key={`h${h}`}
                  x={MI + h * ancha + ancha / 2}
                  y={12}
                  textAnchor="middle"
                  style={TXT}
                >
                  {h}
                </text>
              ) : null,
            )}
            {ORDEN.map((d, fila) => (
              <g key={d}>
                <text x={0} y={MS + fila * alta + alta / 2 + 4} style={TXT}>
                  {CORTO[d]}
                </text>
                {HORAS.map((h) => {
                  const v = mapa.get(`${d}-${h}`) ?? 0;
                  const nivel = nivelDeIntensidad(v, max, NIVELES);
                  const idx = fila * 24 + h;
                  return (
                    <g
                      key={`c${d}-${h}`}
                      onPointerEnter={() => setActivo(idx)}
                      onPointerLeave={() => setActivo(null)}
                      onPointerDown={() => setActivo(idx)}
                    >
                      <rect
                        x={MI + h * ancha + 0.5}
                        y={MS + fila * alta + 0.5}
                        width={ancha - 1}
                        height={alta - 1}
                        fill="var(--color-principal-texto)"
                        fillOpacity={OPACIDAD[nivel]}
                        stroke={activo === idx ? 'var(--tinta)' : 'var(--linea)'}
                        strokeWidth={activo === idx ? 2 : 1}
                      />
                      {ancha >= 24 && v > 0 ? (
                        <text
                          x={MI + h * ancha + ancha / 2}
                          y={MS + fila * alta + alta / 2 + 4}
                          textAnchor="middle"
                          style={{ ...TXT, fill: nivel >= 3 ? 'var(--papel)' : 'var(--tinta)' }}
                        >
                          {v}
                        </text>
                      ) : null}
                    </g>
                  );
                })}
              </g>
            ))}
            {activo !== null && aDia !== null && aHora !== null ? (
              <TooltipSvg
                x={MI + aHora * ancha + ancha / 2}
                y={MS + Math.floor(activo / 24) * alta}
                ancho={ancho}
                alto={alto}
                lineas={[`${DIAS_SEMANA[aDia]} ${aHora} h`, `${aCant} consultas`]}
              />
            ) : null}
          </svg>
        ) : null}
        <Anuncio
          texto={
            activo !== null && aDia !== null ? `${DIAS_SEMANA[aDia]} ${aHora} h: ${aCant}` : ''
          }
        />
      </div>
    </Marco>
  );
}
