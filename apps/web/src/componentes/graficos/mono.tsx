import { type ReactNode, useEffect, useState } from 'react';
import { t } from '../../textos/es-ar';
import { MonoRoundedAreaChart } from '../../vendor/amicro/mono-charts/MonoRoundedAreaChart';
import { MonoRoundedBarChart } from '../../vendor/amicro/mono-charts/MonoRoundedBarChart';
import { MonoRoundedDonutChart } from '../../vendor/amicro/mono-charts/MonoRoundedDonutChart';
import { MonoRoundedLineChart } from '../../vendor/amicro/mono-charts/MonoRoundedLineChart';
import { MonoRoundedScatterChart } from '../../vendor/amicro/mono-charts/MonoRoundedScatterChart';
import { MonoRoundedStackedBarChart } from '../../vendor/amicro/mono-charts/MonoRoundedStackedBarChart';
import { BarrasVerticales as BarrasMatriz } from './barras-verticales';
import { agruparResto } from './escalas';
import { Marco } from './marco';
import { type FilaBarra, porcentaje, resumenBarras } from './resumen';

/** Da altura definida a la tarjeta de Amicro para que Recharts pueda medir su área. */
export const AlturaFija = ({ children }: { children: ReactNode }) => (
  <div className="[&>div]:h-[340px]">{children}</div>
);

/** Junta puntos repetidos (misma serie, x e y) en uno más grande: Recharts los usa como clave. */
function juntarPuntos(todos: { x: number; y: number; serie: string }[]) {
  const m = new Map<string, { x: number; y: number; z: number; name: string; n: number }>();
  for (const p of todos) {
    const k = `${p.serie}|${p.x}|${p.y}`;
    const a = m.get(k);
    if (a) a.n += 1;
    else m.set(k, { x: p.x, y: p.y, z: 120, name: p.serie, n: 1 });
  }
  return [...m.values()].map((v) => ({
    ...v,
    z: 120 + v.n * 50,
    name: v.n > 1 ? `${v.name} (${v.n})` : v.name,
  }));
}

const leerTema = (): 'dark' | 'light' =>
  document.documentElement.dataset.tema === 'oscuro' ? 'dark' : 'light';

/** Modo claro/oscuro actual, para los gráficos de Amicro (que traen sus propios colores). */
export function useTemaAmicro(): 'dark' | 'light' {
  const [tema, setTema] = useState<'dark' | 'light'>(leerTema);
  useEffect(() => {
    const o = new MutationObserver(() => setTema(leerTema()));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
    return () => o.disconnect();
  }, []);
  return tema;
}

const COLORES = [
  'var(--color-principal)',
  'var(--tinta)',
  'color-mix(in oklab, var(--tinta) 45%, transparent)',
  'color-mix(in oklab, var(--color-principal) 45%, transparent)',
  'color-mix(in oklab, var(--tinta) 22%, transparent)',
  'var(--color-acento)',
];
const color = (i: number) => COLORES[i % COLORES.length] as string;
const _TICK = { fontSize: 10, fill: 'var(--tinta-suave)', fontFamily: 'var(--font-mono)' };
const _ALTO = 260;

type Fila = { nombre?: string; valor?: unknown; color?: string; name?: string; value?: unknown };
function _Tip({ active, payload, label }: { active?: boolean; payload?: Fila[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="tarjeta px-2.5 py-1.5 text-xs">
      {label ? <p className="mb-1 font-medium text-tinta">{label}</p> : null}
      {payload.map((p) => (
        <p key={String(p.name)} className="flex items-center gap-2 text-tinta-suave">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          {p.name}
          <b className="ml-auto pl-3 font-mono font-medium text-tinta">{String(p.value)}</b>
        </p>
      ))}
    </div>
  );
}

const _Leyenda = ({ items }: { items: string[] }) =>
  items.length > 1 ? (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-tinta-suave">
      {items.map((n, i) => (
        <li key={n} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: color(i) }} />
          {n}
        </li>
      ))}
    </ul>
  ) : null;

/** Barras: la matriz de puntos conserva su dibujo propio; el resto va con Recharts. */
export function MonoBarras(p: PropsBarras) {
  return p.puntos ? <BarrasMatriz {...p} /> : <BarrasRedondas {...p} />;
}

type PropsBarras = Parameters<typeof BarrasRedondas>[0] & { puntos?: boolean; unidad?: string };

function BarrasRedondas({
  id,
  titulo,
  categorias,
  series,
  modo = 'agrupado',
  selector,
  resumen,
}: {
  id: string;
  titulo: string;
  categorias: string[];
  series: { nombre: string; valores: number[] }[];
  modo?: 'agrupado' | 'apilado';
  selector?: ReactNode;
  resumen: string;
}) {
  const tema = useTemaAmicro();
  const _datos = categorias.map((c, i) => ({
    c,
    ...Object.fromEntries(series.map((s) => [s.nombre, s.valores[i] ?? 0])),
  }));
  const total = series.reduce((a, s) => a + s.valores.reduce((x, y) => x + y, 0), 0);
  return (
    <Marco
      sinTarjeta
      id={id}
      titulo={titulo}
      selector={selector}
      resumen={resumen}
      vacio={total === 0}
      tabla={{
        titulo,
        columnas: [t.indicadores.colPeriodo, ...series.map((s) => s.nombre)],
        filas: categorias.map((c, i) => [c, ...series.map((s) => s.valores[i] ?? 0)]),
      }}
    >
      {modo === 'apilado' ? (
        <AlturaFija>
          <MonoRoundedStackedBarChart
            theme={tema}
            unidad=""
            nombres={[series[0]?.nombre ?? '', series[1]?.nombre ?? '', series[2]?.nombre]}
            datos={categorias.map((c, i) => ({
              label: c,
              defi: series[0]?.valores[i] ?? 0,
              transfers: series[1]?.valores[i] ?? 0,
              oracles: series[2]?.valores[i] ?? 0,
            }))}
          />
        </AlturaFija>
      ) : (
        <AlturaFija>
          <MonoRoundedBarChart
            theme={tema}
            unidad=""
            nombres={[series[0]?.nombre ?? '', series[1]?.nombre]}
            datos={categorias.map((c, i) => ({
              label: c,
              primary: series[0]?.valores[i] ?? 0,
              secondary: series[1]?.valores[i] ?? 0,
            }))}
          />
        </AlturaFija>
      )}
    </Marco>
  );
}

export function MonoLinea({
  id,
  titulo,
  periodos,
  series,
  area = false,
  selector,
  resumen,
}: {
  id: string;
  titulo: string;
  periodos: string[];
  series: { nombre: string; valores: number[] }[];
  area?: boolean;
  selector?: ReactNode;
  resumen: string;
  unidad?: string;
}) {
  const tema = useTemaAmicro();
  const _datos = periodos.map((p, i) => ({
    p,
    ...Object.fromEntries(series.map((s) => [s.nombre, s.valores[i] ?? 0])),
  }));
  const total = series.reduce((a, s) => a + s.valores.reduce((x, y) => x + y, 0), 0);
  return (
    <Marco
      sinTarjeta
      id={id}
      titulo={titulo}
      selector={selector}
      resumen={resumen}
      vacio={periodos.length === 0 || total === 0}
      tabla={{
        titulo,
        columnas: [t.indicadores.colPeriodo, ...series.map((s) => s.nombre)],
        filas: periodos.map((p, i) => [p, ...series.map((s) => s.valores[i] ?? 0)]),
      }}
    >
      {area ? (
        <AlturaFija>
          <MonoRoundedAreaChart
            theme={tema}
            nombre={series[0]?.nombre}
            unidad=""
            datos={periodos.map((p, i) => ({ time: p, volume: series[0]?.valores[i] ?? 0 }))}
          />
        </AlturaFija>
      ) : (
        <AlturaFija>
          <MonoRoundedLineChart
            theme={tema}
            nombres={[series[0]?.nombre ?? '', series[1]?.nombre]}
            unidad=""
            datos={periodos.map((p, i) => ({
              label: p,
              value: series[0]?.valores[i] ?? 0,
              secondary: series[1]?.valores[i] ?? 0,
            }))}
          />
        </AlturaFija>
      )}
    </Marco>
  );
}

export function MonoDona({
  id,
  titulo,
  filas: brutas,
  dona = false,
  selector,
}: {
  id: string;
  titulo: string;
  filas: FilaBarra[];
  dona?: boolean;
  selector?: ReactNode;
}) {
  const tema = useTemaAmicro();
  const filas = agruparResto(
    brutas.filter((f) => f.cantidad > 0),
    6,
    t.indicadores.otros,
  );
  const total = filas.reduce((s, f) => s + f.cantidad, 0);
  return (
    <Marco
      sinTarjeta
      id={id}
      titulo={titulo}
      selector={selector}
      resumen={resumenBarras(titulo, filas)}
      vacio={total === 0}
      leyenda={
        <ul className="mt-3 grid gap-y-1.5 text-xs text-tinta-suave">
          {filas.map((f, i) => (
            <li key={f.clave} className="flex items-center gap-1.5">
              <span
                className="size-2.5 shrink-0 rounded-[3px]"
                style={{
                  background: 'var(--color-principal)',
                  opacity: [1, 0.72, 0.42, 0.2][i] ?? 0.2,
                }}
              />
              <span className="truncate">{f.clave}</span>
              <b className="ml-auto font-mono font-medium text-tinta">
                {f.cantidad} · {porcentaje(f.cantidad, total)} %
              </b>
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
      <AlturaFija>
        <MonoRoundedDonutChart
          theme={tema}
          unidad=""
          rellena={!dona}
          etiqueta={t.indicadores.colCantidad}
          total={String(total)}
          datos={filas.map((f) => ({
            name: f.clave,
            value: f.cantidad,
            amount: String(f.cantidad),
          }))}
        />
      </AlturaFija>
    </Marco>
  );
}

export function MonoDispersion({
  id,
  titulo,
  series,
  ejeX,
  ejeY: nombreY,
  resumen,
  selector,
}: {
  id: string;
  titulo: string;
  series: { nombre: string; puntos: { x: number; y: number }[] }[];
  ejeX: string;
  ejeY: string;
  resumen: string;
  selector?: ReactNode;
}) {
  const tema = useTemaAmicro();
  const todos = series.flatMap((s) => s.puntos.map((p) => ({ ...p, serie: s.nombre })));
  return (
    <Marco
      sinTarjeta
      id={id}
      titulo={titulo}
      selector={selector}
      resumen={resumen}
      vacio={todos.length === 0}
      tabla={{
        titulo,
        columnas: [t.indicadores.colSerie, ejeX, nombreY],
        filas: todos.map((p) => [p.serie, p.x, Math.round(p.y * 10) / 10]),
      }}
    >
      <AlturaFija>
        <MonoRoundedScatterChart
          theme={tema}
          ejeX={ejeX}
          ejeY={nombreY}
          nombre={`${todos.length}`}
          datos={juntarPuntos(todos)}
        />
      </AlturaFija>
    </Marco>
  );
}
