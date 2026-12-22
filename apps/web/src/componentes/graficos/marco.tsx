import './graficos.css';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import type { DatosReporte, TablaDatos } from '../../lib/exportar';
import { useSesion } from '../../lib/sesion';
import { t } from '../../textos/es-ar';
import { EstadoVacio } from '../ui/estados';
import { useContextoReporte } from './contexto';
import { accionesDeGrafico, MenuExportar } from './menu-exportar';

const numero = new Intl.NumberFormat('es-AR');

/** Tabla con los mismos datos que el gráfico, plegada pero accesible por teclado. Se arma al abrirla. */
export function TablaAlternativa({ tabla }: { tabla: TablaDatos }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <details
      className="group mt-3 text-[13px]"
      onToggle={(e) => setAbierta((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="folio inline-flex min-h-8 cursor-pointer items-center gap-2 text-tinta-suave hover:text-tinta">
        <span aria-hidden className="inline-block transition-transform group-open:rotate-90">
          ▸
        </span>
        {t.indicadores.verTabla}
      </summary>
      {abierta ? (
        <div className="mt-1 overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">{tabla.titulo}</caption>
            <thead className="sticky top-0 bg-papel">
              <tr className="border-b border-linea">
                {tabla.columnas.map((c, i) => (
                  <th
                    key={c}
                    scope="col"
                    className={`folio py-1 font-normal ${i > 0 ? 'text-right' : ''}`}
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tabla.filas.map((f, fila) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: hay filas idénticas; el orden es estable
                <tr key={`${fila}-${f.join('|')}`} className="border-b border-linea">
                  {f.map((c, i) => (
                    <td
                      key={tabla.columnas[i]}
                      className={i > 0 ? 'py-1 text-right font-mono tabular-nums' : 'py-1'}
                    >
                      {typeof c === 'number' ? numero.format(c) : (c ?? '—')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </details>
  );
}

/**
 * Marco de un gráfico: título con doble regla, selector de tipo y exportación, resumen en
 * texto, el gráfico, leyenda y tabla alternativa. Se registra para el export del reporte.
 */
export function Marco({
  id,
  titulo,
  resumen,
  tabla,
  vacio,
  selector,
  leyenda,
  children,
  className,
  sinTarjeta = false,
}: {
  id: string;
  titulo: string;
  resumen: string;
  tabla: TablaDatos;
  vacio: boolean;
  selector?: ReactNode;
  leyenda?: ReactNode;
  children: ReactNode;
  className?: string;
  /** El gráfico ya trae su propia tarjeta (Amicro): no se envuelve en otra. */
  sinTarjeta?: boolean;
}) {
  const figura = useRef<HTMLElement>(null);
  const { organizacion } = useSesion();
  const { filtros, registro } = useContextoReporte();
  const idTitulo = useId();

  useEffect(() => {
    registro.set(id, { titulo, tabla });
    return () => void registro.delete(id);
  });

  const datos = (imagen?: string): DatosReporte => ({
    organizacion: organizacion.nombre,
    titulo,
    filtros,
    secciones: [{ titulo, tabla, ...(imagen ? { imagen } : {}) }],
  });

  return (
    <figure
      ref={figura}
      data-grafico-id={id}
      aria-labelledby={idTitulo}
      className={`min-w-0 ${sinTarjeta ? '' : 'tarjeta p-4'} ${className ?? ''}`}
    >
      <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h3
          id={idTitulo}
          className="font-display text-[15px] font-semibold leading-tight text-tinta"
        >
          {titulo}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {selector}
          <MenuExportar acciones={accionesDeGrafico(titulo, datos, figura)} />
        </div>
      </figcaption>
      <p className="mb-3 max-w-[68ch] text-[13px] text-tinta-suave">{resumen}</p>
      {vacio ? (
        <EstadoVacio
          ilustracion="regla"
          titulo={t.vacio.sinDatos}
          className="border border-dashed border-linea py-8"
        />
      ) : (
        <>
          {children}
          {leyenda}
        </>
      )}
      <TablaAlternativa tabla={tabla} />
    </figure>
  );
}
