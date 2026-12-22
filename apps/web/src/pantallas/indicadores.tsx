import type { RespuestaReporte } from '@plataforma/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { SlidersHorizontal } from 'lucide-react';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BarrasHorizontales,
  BarrasVerticales,
  ContextoDeReporte,
  MapaCalor,
  MenuExportar,
  Sparkline,
} from '../componentes/graficos';
import { mediana, resumenSerie, variacion } from '../componentes/graficos/resumen';
import { GraficoUniversal } from '../componentes/graficos/universal';
import { Boton } from '../componentes/ui/boton';
import { Hoja } from '../componentes/ui/dialogo';
import { EncabezadoPanel } from '../componentes/ui/encabezado-panel';
import { Esqueleto, EstadoError } from '../componentes/ui/estados';
import { NumeroGrande } from '../componentes/ui/numero-grande';
import { api } from '../lib/api';
import { type Agrupar, etiquetaPeriodo } from '../lib/reportes/fechas';
import { aSearch, type Filtros, leerFiltros } from '../lib/reportes/filtros';
import { useReporte } from '../lib/reportes/use-reporte';
import { useSesion } from '../lib/sesion';
import { t } from '../textos/es-ar';
import { MisGraficos } from './indicadores-constructor';
import { exportarReporte, filtrosComoTexto, reunirReporte } from './indicadores-exportar';
import { PanelFiltros } from './indicadores-filtros';

const ti = t.indicadores;
const GRILLA = 'grid gap-x-8 gap-y-10 grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))]';
const fmtN = (n: number) => new Intl.NumberFormat('es-AR').format(n);
const horas = (h: number | null) =>
  h === null
    ? ti.sinDato
    : h < 1
      ? `${Math.round(h * 60)} min`
      : `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(h)} h`;

function Cifra({
  etiqueta,
  valor,
  actual,
  anterior,
  grande = false,
  clave,
  extra,
  periodo,
}: {
  etiqueta: string;
  valor: number | string;
  actual?: number | null;
  anterior?: number | null;
  grande?: boolean;
  clave: string;
  extra?: ReactNode;
  periodo?: string;
}) {
  const v = actual != null && anterior != null ? variacion(actual, anterior) : null;
  return (
    <div className="tarjeta min-w-0 p-4">
      <p className="mb-3 text-xs text-tinta-suave">{etiqueta}</p>
      <div className="flex items-end gap-4">
        <NumeroGrande
          valor={valor}
          clave={`ind-${clave}`}
          tamano={grande ? 56 : 36}
          formato={fmtN}
        />
        {extra}
      </div>
      {periodo ? <p className="mt-2.5 text-[11px] text-tinta-suave">{periodo}</p> : null}
      {anterior != null ? (
        <p className="mt-1 text-xs text-tinta-suave">
          {v ? ti.vsAnterior(v, anterior) : ti.sinComparacion}
        </p>
      ) : null}
    </div>
  );
}

// Las secciones se montan de a una, un cuadro de pantalla cada una: entrar a Indicadores no bloquea
// la pantalla armando 15 gráficos de golpe.
const EtapaContexto = createContext(Number.POSITIVE_INFINITY);
const ETAPAS = 7;

function useEtapas(total: number) {
  const [etapa, setEtapa] = useState(1);
  useEffect(() => {
    if (etapa >= total) return;
    let t = 0;
    const r = requestAnimationFrame(() => {
      t = window.setTimeout(() => setEtapa((e) => e + 1), 0);
    });
    return () => {
      cancelAnimationFrame(r);
      clearTimeout(t);
    };
  }, [etapa, total]);
  return etapa;
}

function Seccion({ n, titulo, children }: { n: string; titulo: string; children: ReactNode }) {
  const etapa = useContext(EtapaContexto);
  const lista = etapa >= Number(n);
  return (
    <section aria-labelledby={`sec-${n}`} className="pt-4">
      <h2
        id={`sec-${n}`}
        className="mb-4 flex items-center gap-3 text-xl font-semibold tracking-tight text-tinta"
      >
        <span className="grid size-7 place-items-center rounded-control bg-principal-suave text-xs text-principal-texto">
          {n}
        </span>
        {titulo}
      </h2>
      {lista ? children : <div aria-hidden className="min-h-64" />}
    </section>
  );
}

function Categorias({
  id,
  titulo,
  filas,
  destacar,
}: {
  id: string;
  titulo: string;
  filas: { clave: string; cantidad: number }[];
  destacar?: string;
}) {
  return (
    <GraficoUniversal
      id={id}
      titulo={titulo}
      datos={{ clase: 'categorias', filas, destacar }}
      inicial="horizontales"
    />
  );
}

function Serie({ d, agrupar }: { d: RespuestaReporte; agrupar: Agrupar }) {
  const periodos = d.serie.map((p) => etiquetaPeriodo(p.periodo, agrupar));
  const creadas = d.serie.map((p) => p.creadas);
  return (
    <GraficoUniversal
      id="serie"
      titulo={ti.graficos.serie}
      datos={{
        clase: 'serie',
        periodos,
        series: [
          { nombre: ti.creadas, valores: creadas },
          { nombre: ti.resueltas, valores: d.serie.map((p) => p.resueltas) },
        ],
      }}
      inicial="puntos"
      resumen={resumenSerie(ti.graficos.serie, periodos, creadas, 'consultas creadas')}
    />
  );
}

function Altas({ d, agrupar }: { d: RespuestaReporte; agrupar: Agrupar }) {
  const periodos = d.altas.map((p) => etiquetaPeriodo(p.periodo, agrupar));
  const valores = d.altas.map((p) => p.cantidad);
  return (
    <GraficoUniversal
      id="altas"
      titulo={ti.graficos.altas}
      datos={{ clase: 'serie', periodos, series: [{ nombre: ti.graficos.altas, valores }] }}
      inicial="barras"
      resumen={resumenSerie(ti.graficos.altas, periodos, valores, 'altas')}
    />
  );
}

function Cuerpo({ d, f }: { d: RespuestaReporte; f: Filtros }) {
  const etapa = useEtapas(ETAPAS);
  const r = d.resumen;
  const a = d.anterior?.resumen;
  const sub = (k: keyof typeof r) => a?.[k] ?? null;
  const filasEstado = d.porEstado.map((e) => ({
    clave: (t.estados as Record<string, string>)[e.clave] ?? e.etiqueta,
    cantidad: e.cantidad,
  }));
  const filasCanal = d.porCanal.map((e) => ({
    clave: (t.canales as Record<string, string>)[e.clave] ?? e.etiqueta,
    cantidad: e.cantidad,
  }));
  const filasPrioridad = d.porPrioridad.map((e) => ({
    clave: (t.prioridades as Record<string, string>)[e.clave] ?? e.etiqueta,
    cantidad: e.cantidad,
  }));
  const prioridades = [...new Set(d.dispersion.map((p) => p.prioridad))];
  const horasRes = d.dispersion.map((p) => p.horas);
  const medDisp = mediana(horasRes);
  const corta = (iso: string) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
  const periodo = `${corta(f.desde)} – ${corta(f.hasta)}`;
  return (
    <EtapaContexto.Provider value={etapa}>
      <div className="space-y-8">
        <section
          aria-label="Resumen"
          className="grid grid-cols-2 gap-3 @3xl:grid-cols-3 @6xl:grid-cols-5"
        >
          <Cifra
            periodo={periodo}
            clave="creadas"
            etiqueta={ti.creadas}
            valor={r.creadas}
            actual={r.creadas}
            anterior={sub('creadas')}
            extra={
              d.serie.length > 1 ? (
                <Sparkline
                  valores={d.serie.map((p) => p.creadas)}
                  etiqueta={resumenSerie(
                    ti.graficos.serie,
                    d.serie.map((p) => p.periodo),
                    d.serie.map((p) => p.creadas),
                    'consultas',
                  )}
                  ancho={72}
                  alto={28}
                />
              ) : null
            }
          />
          <Cifra
            periodo={periodo}
            clave="resueltas"
            etiqueta={ti.resueltas}
            valor={r.resueltas}
            actual={r.resueltas}
            anterior={sub('resueltas')}
          />
          <Cifra
            periodo={periodo}
            clave="abiertas"
            etiqueta={ti.abiertas}
            valor={r.abiertas}
            actual={r.abiertas}
            anterior={sub('abiertas')}
          />
          <Cifra
            periodo={periodo}
            clave="primera"
            etiqueta={ti.primeraRespuesta}
            valor={horas(r.medianaPrimeraRespuestaHoras)}
          />
          <Cifra
            periodo={periodo}
            clave="resolucion"
            etiqueta={ti.resolucion}
            valor={horas(r.medianaResolucionHoras)}
          />
        </section>
        <dl className="flex flex-wrap gap-2 text-xs text-tinta-suave">
          {[
            [ti.vencidas, fmtN(r.vencidas)],
            [ti.escaladas, fmtN(r.escaladas)],
            [ti.reabiertas, fmtN(r.reabiertas)],
            [
              ti.cumplimiento,
              r.cumplimientoPlazoPct === null
                ? ti.sinDato
                : `${new Intl.NumberFormat('es-AR').format(r.cumplimientoPlazoPct)} %`,
            ],
          ].map(([k, v]) => (
            <div key={k} className="tarjeta flex gap-2 px-2.5 py-1">
              <dt>{k}</dt>
              <dd className="font-medium text-tinta">{v}</dd>
            </div>
          ))}
        </dl>

        <Seccion n="01" titulo={ti.secciones.volumen}>
          <div className={GRILLA}>
            <div className="[grid-column:1/-1]">
              <Serie d={d} agrupar={f.agrupar} />
            </div>
            <div className="[grid-column:1/-1]">
              <MapaCalor id="calor" titulo={ti.graficos.calor} celdas={d.mapaCalor} />
            </div>
          </div>
        </Seccion>

        <Seccion n="02" titulo={ti.secciones.tiempos}>
          <div className={GRILLA}>
            <GraficoUniversal
              id="histograma"
              titulo={ti.graficos.histograma}
              datos={{
                clase: 'categorias',
                filas: d.histograma.map((h) => ({ clave: h.tramo, cantidad: h.cantidad })),
              }}
              inicial="barras"
            />
            <GraficoUniversal
              id="dispersion"
              titulo={ti.graficos.dispersion}
              inicial="dispersion"
              datos={{
                clase: 'dispersion',
                ejeX: ti.ejeMensajes,
                ejeY: ti.ejeHoras,
                series: prioridades.map((p) => ({
                  nombre: (t.prioridades as Record<string, string>)[p] ?? p,
                  puntos: d.dispersion
                    .filter((x) => x.prioridad === p)
                    .map((x) => ({ x: x.mensajes, y: x.horas })),
                })),
              }}
              resumen={
                medDisp === null
                  ? `${ti.graficos.dispersion}: todavía no hay datos de este período.`
                  : `${ti.graficos.dispersion}: ${d.dispersion.length} consultas resueltas; mediana de ${horas(medDisp)}.`
              }
            />
          </div>
        </Seccion>

        <Seccion n="03" titulo={ti.secciones.plazos}>
          <div className={GRILLA}>
            <BarrasHorizontales
              id="plazos"
              titulo={ti.graficos.plazos}
              destacar={ti.vencidas}
              filas={[
                { clave: ti.vencidas, cantidad: r.vencidas },
                { clave: ti.escaladas, cantidad: r.escaladas },
                { clave: ti.reabiertas, cantidad: r.reabiertas },
              ]}
            />
            <Categorias
              id="porPrioridad"
              titulo={ti.graficos.porPrioridad}
              filas={filasPrioridad}
            />
          </div>
        </Seccion>

        <Seccion n="04" titulo={ti.secciones.carga}>
          <div className={GRILLA}>
            <Categorias
              id="porArea"
              titulo={ti.graficos.porArea}
              filas={d.porArea.map((x) => ({ clave: x.etiqueta, cantidad: x.cantidad }))}
            />
            <BarrasVerticales
              id="porOperadora"
              titulo={ti.graficos.porOperadora}
              categorias={d.porOperadora.map((o) => o.etiqueta)}
              series={[
                { nombre: ti.asignadas, valores: d.porOperadora.map((o) => o.cantidad) },
                { nombre: ti.resueltas, valores: d.porOperadora.map((o) => o.resueltas) },
              ]}
              resumen={`${ti.graficos.porOperadora}: ${d.porOperadora.length} operadoras con consultas asignadas.`}
            />
          </div>
        </Seccion>

        <Seccion n="05" titulo={ti.secciones.canalesTemas}>
          <div className={GRILLA}>
            <Categorias id="porCanal" titulo={ti.graficos.porCanal} filas={filasCanal} />
            <Categorias
              id="porTema"
              titulo={ti.graficos.porTema}
              filas={d.porTema.map((x) => ({ clave: x.etiqueta, cantidad: x.cantidad }))}
            />
            <Categorias id="porEstado" titulo={ti.graficos.porEstado} filas={filasEstado} />
          </div>
        </Seccion>

        <Seccion n="06" titulo={ti.secciones.avisosAltas}>
          <div className={GRILLA}>
            <BarrasHorizontales
              id="avisos"
              titulo={ti.graficos.avisos}
              filas={d.avisos.porEstado.map((e) => ({ clave: e.estado, cantidad: e.cantidad }))}
            />
            <Altas d={d} agrupar={f.agrupar} />
          </div>
          <p className="folio mt-4 normal-case">{ti.avisosTotal(d.avisos.total)}</p>
        </Seccion>
        <Seccion n="07" titulo={ti.secciones.misGraficos}>
          <MisGraficos d={d} agrupar={f.agrupar} />
        </Seccion>
        <p className="max-w-[68ch] text-[13px] text-tinta-suave">{ti.nota}</p>
      </div>
    </EtapaContexto.Provider>
  );
}

function Cargando() {
  return (
    <div className="space-y-8" aria-busy>
      <div className="grid gap-8 @3xl:grid-cols-[1.7fr_1fr_1fr]">
        <Esqueleto className="h-24" />
        <Esqueleto className="h-24" />
        <Esqueleto className="h-24" />
      </div>
      <div className={GRILLA}>
        <Esqueleto className="h-56" />
        <Esqueleto className="h-56" />
      </div>
    </div>
  );
}

// Indicadores agregados: sin nombres ni mensajes. Los filtros viven en la URL.
export function Indicadores() {
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const navegar = useNavigate();
  const { organizacion } = useSesion();
  const claveSearch = JSON.stringify(search);
  // biome-ignore lint/correctness/useExhaustiveDependencies: la clave serializada representa a `search`
  const filtros = useMemo(() => leerFiltros(search), [claveSearch]);
  const dias = (Date.parse(filtros.hasta) - Date.parse(filtros.desde)) / 86_400_000 + 1;
  const invalido = !(dias >= 1 && dias <= 366);
  const q = useReporte(filtros, !invalido);
  const conf = useQuery({
    queryKey: ['configuracion'],
    queryFn: () =>
      api<{ temas: { id: string; nombre: string }[]; areas: { id: string; nombre: string }[] }>(
        '/configuracion',
      ),
    retry: false,
  });
  const [hoja, setHoja] = useState(false);
  const registro = useRef(new Map()).current;
  const temas = conf.data?.temas ?? [];
  const areas = conf.data?.areas ?? [];
  const textoFiltros = filtrosComoTexto(filtros, {
    tema: temas.find((x) => x.id === filtros.tema)?.nombre,
    area: areas.find((x) => x.id === filtros.area)?.nombre,
  });

  const ir = (f: Filtros) =>
    void navegar({ to: '/indicadores', search: aSearch(f) as never, replace: true });
  const cambiar = (c: Partial<Filtros>) => ir({ ...filtros, ...c });
  const limpiar = () => ir(leerFiltros({}));
  const panel = (
    <PanelFiltros
      filtros={filtros}
      cambiar={cambiar}
      limpiar={limpiar}
      temas={temas}
      areas={areas}
      invalido={invalido}
    />
  );

  const accionesReporte = (() => {
    const correr = (formato: 'csv' | 'xlsx' | 'pdf') => async () => {
      if (!q.data) return;
      const datos = await reunirReporte(
        organizacion.nombre,
        q.data,
        textoFiltros,
        registro,
        formato === 'pdf',
      );
      await exportarReporte(formato, datos);
    };
    return { nombre: ti.titulo, csv: correr('csv'), xlsx: correr('xlsx'), pdf: correr('pdf') };
  })();

  return (
    <ContextoDeReporte.Provider value={{ filtros: textoFiltros, registro }}>
      <div className="flex h-full w-full min-w-0 flex-col">
        <div className="shrink-0 px-4 pt-6 md:px-8">
          <EncabezadoPanel
            titulo={ti.titulo}
            descripcion={ti.descripcion}
            acciones={
              <>
                <Boton
                  variante="secundario"
                  tamano="sm"
                  className="lg:hidden pointer-coarse:min-h-11"
                  onClick={() => setHoja(true)}
                >
                  <SlidersHorizontal className="size-4" strokeWidth={1.5} aria-hidden />
                  {ti.filtros}
                </Boton>
                {q.data ? (
                  <MenuExportar acciones={accionesReporte} etiqueta={ti.exportarReporte} />
                ) : null}
              </>
            }
          />
        </div>
        <div className="hidden shrink-0 px-4 pb-3 md:px-8 lg:block">
          <PanelFiltros
            fila
            filtros={filtros}
            cambiar={cambiar}
            limpiar={limpiar}
            temas={temas}
            areas={areas}
            invalido={invalido}
          />
        </div>
        <div className="flex min-h-0 flex-1">
          <div className="min-h-0 min-w-0 flex-1 overflow-auto px-4 py-4 md:px-8">
            {q.isPending ? (
              <Cargando />
            ) : q.isError || !q.data ? (
              <EstadoError alReintentar={() => void q.refetch()} />
            ) : (
              <div className={q.isPlaceholderData ? 'opacity-60 transition-opacity' : ''}>
                <Cuerpo d={q.data} f={filtros} />
              </div>
            )}
          </div>
        </div>
      </div>
      <Hoja
        abierto={hoja}
        alCambiar={setHoja}
        titulo={ti.filtrosTitulo}
        descripcion={ti.filtrosDescripcion}
      >
        {panel}
      </Hoja>
    </ContextoDeReporte.Provider>
  );
}
