import { t } from '../../textos/es-ar';
import { porcentaje, resumenProporcion } from './resumen';
import { TablaAlternativa } from './tabla-alternativa';
import { MuestraTrama, useTrama } from './trama';

/** Una parte sobre el total: parte en tinta de marca lisa, resto con rayas; leyenda con muestras. */
export function ProporcionFina({
  titulo,
  parte,
  total,
  etiquetaParte,
  etiquetaResto,
}: {
  titulo: string;
  parte: number;
  total: number;
  etiquetaParte: string;
  etiquetaResto: string;
}) {
  const a = useTrama('solida', 'var(--color-principal-texto)');
  const b = useTrama('rayas', 'var(--tinta-suave)');
  const fr = total > 0 ? parte / total : 0;
  return (
    <figure>
      <figcaption className="doble-regla mb-3 pb-2">
        <h2 className="font-display text-[18px] leading-tight text-tinta">{titulo}</h2>
      </figcaption>
      <p className="mb-3 text-[13px] text-tinta-suave">{resumenProporcion(titulo, parte, total)}</p>
      <svg width="100%" height="14" aria-hidden="true" className="block">
        <defs>{b.defs}</defs>
        <rect
          x="0"
          y="1"
          width="100%"
          height="12"
          fill={b.relleno}
          stroke="var(--tinta-suave)"
          strokeWidth="1"
        />
        {fr > 0 ? <rect x="0" y="1" width={`${fr * 100}%`} height="12" fill={a.relleno} /> : null}
      </svg>
      <ul className="folio mt-2 flex flex-wrap gap-x-4 gap-y-1 text-tinta">
        <li className="flex items-center gap-1.5">
          <MuestraTrama tipo="solida" color="var(--color-principal-texto)" />
          {etiquetaParte} · {parte}
        </li>
        <li className="flex items-center gap-1.5">
          <MuestraTrama tipo="rayas" color="var(--tinta-suave)" />
          {etiquetaResto} · {Math.max(0, total - parte)}
        </li>
      </ul>
      <TablaAlternativa
        titulo={titulo}
        columnas={[
          t.indicadores.colCategoria,
          t.indicadores.colCantidad,
          t.indicadores.colPorcentaje,
        ]}
        filas={[
          [etiquetaParte, parte, `${porcentaje(parte, total)} %`],
          [etiquetaResto, Math.max(0, total - parte), `${porcentaje(total - parte, total)} %`],
        ]}
      />
    </figure>
  );
}
