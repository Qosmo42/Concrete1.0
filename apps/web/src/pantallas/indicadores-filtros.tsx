import type { ReactNode } from 'react';
import { Boton } from '../componentes/ui/boton';
import { Campo, Entrada, Interruptor, Selector } from '../componentes/ui/campos';
import { ATAJOS, type Atajo, rangoDeAtajo } from '../lib/reportes/fechas';
import type { Filtros } from '../lib/reportes/filtros';
import { t } from '../textos/es-ar';

export type Opcion = { id: string; nombre: string };

/** Panel de filtros del reporte: todo vive en la URL (se comparte y sobrevive a recargar). */
export function PanelFiltros({
  filtros,
  cambiar,
  limpiar,
  temas,
  areas,
  invalido,
  fila = false,
}: {
  filtros: Filtros;
  cambiar: (c: Partial<Filtros>) => void;
  limpiar: () => void;
  temas: Opcion[];
  areas: Opcion[];
  invalido: boolean;
  /** Barra compacta en una fila que se envuelve (escritorio) en vez de columna (hoja móvil). */
  fila?: boolean;
}) {
  const ti = t.indicadores;
  const sel = (
    clave: 'tema' | 'area' | 'canal' | 'estado' | 'prioridad',
    etiqueta: string,
    opciones: Opcion[],
  ): ReactNode => (
    <Campo etiqueta={etiqueta}>
      <Selector
        value={filtros[clave] ?? ''}
        onChange={(e) => cambiar({ [clave]: e.target.value || undefined })}
      >
        <option value="">{ti.todos}</option>
        {opciones.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nombre}
          </option>
        ))}
      </Selector>
    </Campo>
  );
  return (
    <form
      className={
        fila
          ? 'flex flex-wrap items-center gap-2 [&_label:has(select)]:text-[0px] [&_label:has(input[type=date])]:text-[0px] [&_label:has(select)]:gap-0 [&_select]:text-[13px] [&_input]:text-[13px] [&_select]:h-10 [&_input]:h-10 [&_select]:min-w-32'
          : 'grid content-start gap-4'
      }
      onSubmit={(e) => e.preventDefault()}
      aria-label={ti.filtrosTitulo}
    >
      <Campo etiqueta={ti.periodo}>
        <Selector
          value={filtros.atajo}
          onChange={(e) => {
            const a = e.target.value as Atajo;
            cambiar(
              a === 'personalizado' ? { atajo: a } : { atajo: a, ...rangoDeAtajo(a, new Date()) },
            );
          }}
        >
          {ATAJOS.map((a) => (
            <option key={a} value={a}>
              {ti.atajos[a]}
            </option>
          ))}
        </Selector>
      </Campo>
      <div className={fila ? 'flex gap-2' : 'grid grid-cols-2 gap-3'}>
        <Campo etiqueta={ti.desde}>
          <Entrada
            type="date"
            value={filtros.desde}
            max={filtros.hasta}
            onChange={(e) =>
              e.target.value && cambiar({ atajo: 'personalizado', desde: e.target.value })
            }
          />
        </Campo>
        <Campo etiqueta={ti.hasta}>
          <Entrada
            type="date"
            value={filtros.hasta}
            min={filtros.desde}
            onChange={(e) =>
              e.target.value && cambiar({ atajo: 'personalizado', hasta: e.target.value })
            }
          />
        </Campo>
      </div>
      {invalido ? (
        <p role="alert" className="text-xs font-medium text-peligro">
          {ti.rangoInvalido}
        </p>
      ) : null}
      {/* biome-ignore lint/a11y/noLabelWithoutControl: la casilla va dentro del label */}
      <label className="flex min-h-9 items-center gap-2 text-[13px] pointer-coarse:min-h-11">
        <Interruptor checked={filtros.comparar} onCheckedChange={(v) => cambiar({ comparar: v })} />
        {ti.comparar}
      </label>
      <Campo etiqueta={ti.agrupar}>
        <Selector
          value={filtros.agrupar}
          onChange={(e) => cambiar({ agrupar: e.target.value as Filtros['agrupar'] })}
        >
          {(['dia', 'semana', 'mes'] as const).map((a) => (
            <option key={a} value={a}>
              {ti.agruparOpciones[a]}
            </option>
          ))}
        </Selector>
      </Campo>
      <div className={fila ? 'contents' : 'grid gap-4 border-t border-linea pt-4'}>
        {sel('tema', ti.tema, temas)}
        {sel('area', ti.area, areas)}
        {sel(
          'canal',
          ti.canal,
          Object.entries(t.canales).map(([id, nombre]) => ({ id, nombre })),
        )}
        {sel(
          'estado',
          ti.estado,
          Object.entries(t.estados).map(([id, nombre]) => ({ id, nombre })),
        )}
        {sel(
          'prioridad',
          ti.prioridad,
          Object.entries(t.prioridades).map(([id, nombre]) => ({ id, nombre })),
        )}
      </div>
      <Boton
        type="button"
        variante="secundario"
        onClick={limpiar}
        className="pointer-coarse:min-h-11"
      >
        {ti.limpiar}
      </Boton>
    </form>
  );
}
