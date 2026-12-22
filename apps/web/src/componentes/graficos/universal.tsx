import { type ReactNode, useState } from 'react';
import { useTurno } from '../../lib/turnos';
import { t } from '../../textos/es-ar';
import { BarrasHorizontales } from './barras-horizontales';
import { BarrasVerticales, Dispersion, LineaSerie, Torta } from './index';
import { SelectorTipo } from './selector-tipo';

/** Todos los tipos de gráfico: cualquier medida se puede ver de cualquier forma. */
export const TIPOS_GRAFICO_TODOS = [
  'barras',
  'horizontales',
  'linea',
  'area',
  'apiladas',
  'puntos',
  'dona',
  'torta',
  'dispersion',
] as const;
export type TipoGrafico = (typeof TIPOS_GRAFICO_TODOS)[number];

type Fila = { clave: string; cantidad: number };
type SerieNum = { nombre: string; valores: number[] };
type SeriePuntos = { nombre: string; puntos: { x: number; y: number }[] };

/** Los tres "moldes" de datos que salen del reporte. */
export type DatosGrafico =
  | { clase: 'categorias'; filas: Fila[]; destacar?: string }
  | { clase: 'serie'; periodos: string[]; series: SerieNum[] }
  | { clase: 'dispersion'; ejeX: string; ejeY: string; series: SeriePuntos[] };

const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function comoSerie(d: DatosGrafico): { periodos: string[]; series: SerieNum[] } {
  if (d.clase === 'serie') return d;
  if (d.clase === 'categorias')
    return {
      periodos: d.filas.map((f) => f.clave),
      series: [{ nombre: t.indicadores.colCantidad, valores: d.filas.map((f) => f.cantidad) }],
    };
  const n = Math.max(0, ...d.series.map((s) => s.puntos.length));
  return {
    periodos: Array.from({ length: n }, (_, i) => String(i + 1)),
    series: d.series.map((s) => ({ nombre: s.nombre, valores: s.puntos.map((p) => p.y) })),
  };
}

function comoFilas(d: DatosGrafico): Fila[] {
  if (d.clase === 'categorias') return d.filas;
  if (d.clase === 'dispersion')
    return d.series.map((s) => ({ clave: s.nombre, cantidad: s.puntos.length }));
  if (d.series.length > 1)
    return d.series.map((s) => ({ clave: s.nombre, cantidad: suma(s.valores) }));
  const unica = d.series[0];
  return d.periodos.map((p, i) => ({ clave: p, cantidad: unica?.valores[i] ?? 0 }));
}

function comoPuntos(d: DatosGrafico): { ejeX: string; ejeY: string; series: SeriePuntos[] } {
  if (d.clase === 'dispersion') return d;
  const s = comoSerie(d);
  return {
    ejeX: '',
    ejeY: t.indicadores.colCantidad,
    series: s.series.map((x) => ({
      nombre: x.nombre,
      puntos: x.valores.map((y, i) => ({ x: i + 1, y })),
    })),
  };
}

export function GraficoUniversal({
  id,
  titulo,
  datos,
  inicial,
  tipo,
  selector,
  resumen,
}: {
  id: string;
  titulo: string;
  datos: DatosGrafico;
  /** Tipo con el que arranca cuando la persona puede cambiarlo. */
  inicial: TipoGrafico;
  /** Si viene, el tipo queda fijo (gráficos guardados) y no se muestra el selector. */
  tipo?: TipoGrafico;
  /** Contenido propio del encabezado (acciones) cuando el tipo es fijo. */
  selector?: ReactNode;
  resumen?: string;
}) {
  const [elegido, setElegido] = useState<TipoGrafico>(inicial);
  const turno = useTurno();
  const actual = tipo ?? elegido;
  const control =
    tipo === undefined ? (
      <SelectorTipo valor={elegido} opciones={TIPOS_GRAFICO_TODOS} alCambiar={setElegido} />
    ) : (
      selector
    );
  if (!turno)
    return (
      <div aria-busy className="tarjeta min-h-[22rem]">
        <span className="sr-only">{titulo}</span>
      </div>
    );
  const filas = comoFilas(datos);
  const total = suma(filas.map((f) => f.cantidad));
  const texto = resumen ?? `${titulo}: ${total} en total.`;

  if (actual === 'dona' || actual === 'torta')
    return (
      <Torta id={id} titulo={titulo} filas={filas} dona={actual === 'dona'} selector={control} />
    );
  if (actual === 'horizontales')
    return (
      <BarrasHorizontales
        id={id}
        titulo={titulo}
        filas={filas}
        selector={control}
        destacar={datos.clase === 'categorias' ? datos.destacar : undefined}
      />
    );
  if (actual === 'dispersion') {
    const p = comoPuntos(datos);
    return (
      <Dispersion
        id={id}
        titulo={titulo}
        ejeX={p.ejeX || t.indicadores.ejePosicion}
        ejeY={p.ejeY}
        series={p.series}
        selector={control}
        resumen={texto}
      />
    );
  }
  const s = comoSerie(datos);
  if (actual === 'linea' || actual === 'area')
    return (
      <LineaSerie
        id={id}
        titulo={titulo}
        periodos={s.periodos}
        series={s.series}
        area={actual === 'area'}
        selector={control}
        resumen={texto}
      />
    );
  return (
    <BarrasVerticales
      id={id}
      titulo={titulo}
      categorias={s.periodos}
      series={s.series}
      puntos={actual === 'puntos'}
      modo={actual === 'apiladas' ? 'apilado' : 'agrupado'}
      selector={control}
      resumen={texto}
    />
  );
}
