import { t } from '../../textos/es-ar';
import { type FilaBarra, porcentaje, resumenBarras } from './resumen';
import { TablaAlternativa } from './tabla-alternativa';
import { type TipoTrama, useTrama } from './trama';

export type FilaConTrama = FilaBarra & { trama?: TipoTrama };

function Barra({ fraccion, trama }: { fraccion: number; trama: TipoTrama }) {
  const { defs, relleno } = useTrama(trama);
  return (
    <svg width="100%" height="10" aria-hidden="true" className="block">
      <defs>{defs}</defs>
      <line x1="0" x2="100%" y1="9.5" y2="9.5" stroke="var(--linea)" strokeWidth="1" />
      {fraccion > 0 ? (
        <rect
          x="0"
          y="2"
          width={`${fraccion * 100}%`}
          height="6"
          fill={relleno}
          style={{
            transformBox: 'fill-box',
            transformOrigin: 'left',
            animation: 'dibujar 220ms cubic-bezier(0.2, 0, 0, 1) both',
          }}
        />
      ) : null}
    </svg>
  );
}

/**
 * Barras finas horizontales, sin degradado ni sombra. Etiqueta y cifra directas sobre cada barra,
 * resumen en texto y tabla alternativa.
 */
export function BarrasFinas({
  titulo,
  filas,
  className,
}: {
  titulo: string;
  filas: FilaConTrama[];
  className?: string;
}) {
  const max = Math.max(1, ...filas.map((f) => f.cantidad));
  const total = filas.reduce((s, f) => s + f.cantidad, 0);
  return (
    <figure className={className}>
      <figcaption className="doble-regla mb-3 pb-2">
        <h2 className="font-display text-[18px] leading-tight text-tinta">{titulo}</h2>
      </figcaption>
      <p className="mb-3 text-[13px] text-tinta-suave">{resumenBarras(titulo, filas)}</p>
      {total === 0 ? null : (
        <ul className="space-y-2.5">
          {filas.map((f) => (
            <li key={f.clave}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="min-w-0 break-words">{f.clave}</span>
                <span className="folio shrink-0 text-tinta">
                  {f.cantidad} · {porcentaje(f.cantidad, total)} %
                </span>
              </div>
              <Barra fraccion={f.cantidad / max} trama={f.trama ?? 'solida'} />
            </li>
          ))}
        </ul>
      )}
      <TablaAlternativa
        titulo={titulo}
        columnas={[
          t.indicadores.colCategoria,
          t.indicadores.colCantidad,
          t.indicadores.colPorcentaje,
        ]}
        filas={filas.map((f) => [f.clave, f.cantidad, `${porcentaje(f.cantidad, total)} %`])}
      />
    </figure>
  );
}
