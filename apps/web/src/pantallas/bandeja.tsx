import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { type CSSProperties, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Drawer } from 'vaul';
import { ContadorVentana } from '../componentes/contador-ventana';
import { Entrada } from '../componentes/ui/campos';
import { Hoja } from '../componentes/ui/dialogo';
import { EncabezadoPanel } from '../componentes/ui/encabezado-panel';
import { Esqueleto, EstadoError, EstadoVacio } from '../componentes/ui/estados';
import { Folio } from '../componentes/ui/folio';
import { Sello } from '../componentes/ui/sello';
import { dejarPasarAlerta } from '../lib/alertas';
import { api } from '../lib/api';
import { cn } from '../lib/clases';
import { useSesion } from '../lib/sesion';
import { conectarSocket } from '../lib/socket';
import { horaCorta } from '../lib/tiempo';
import { t } from '../textos/es-ar';
import { folioDe, PlazoLinea, useAhora, useAnchoContenedor } from './atencion-piezas';
import { Conversacion } from './conversacion';
import { PanelContexto } from './panel-contexto';
import type { DetalleConversacion, ItemBandeja } from './tipos';

const FILTROS = [
  'todas',
  'sin_asignar',
  'urgentes',
  'esperando_area',
  'esperando_afiliado',
  'vencidas',
] as const;
type Filtro = (typeof FILTROS)[number];

const abierta = (estado: ItemBandeja['consulta']['estado']) =>
  estado !== 'resuelta' && estado !== 'cerrada';

// Mismas reglas que aplica la API, para contar sin pedir cada filtro por separado.
const CUMPLE: Record<Filtro, (i: ItemBandeja) => boolean> = {
  todas: () => true,
  sin_asignar: (i) => i.consulta.sinAsignar,
  urgentes: (i) => i.consulta.prioridad === 'urgente' && abierta(i.consulta.estado),
  esperando_area: (i) => i.consulta.estado === 'derivada' || i.consulta.estado === 'escalada',
  esperando_afiliado: (i) => i.consulta.estado === 'esperando_afiliado',
  vencidas: (i) => i.consulta.vencida,
};

function FilaEsqueleto() {
  return (
    <li className="flex min-h-14 flex-col justify-center gap-2 border-b border-dashed border-linea px-4 py-2.5">
      <div className="flex items-center gap-3">
        <Esqueleto className="h-3 w-10" />
        <Esqueleto className="h-3.5 w-32" />
        <Esqueleto className="ml-auto h-3 w-8" />
      </div>
      <div className="flex items-center gap-3">
        <Esqueleto className="h-3 flex-1" />
        <Esqueleto className="h-4 w-16" />
      </div>
    </li>
  );
}

function useMediaQuery(consulta: string) {
  const [coincide, setCoincide] = useState(() => window.matchMedia(consulta).matches);
  useEffect(() => {
    const m = window.matchMedia(consulta);
    const f = () => setCoincide(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [consulta]);
  return coincide;
}

type PropsFila = {
  item: ItemBandeja;
  elegida: boolean;
  ahora: number;
  zona: string;
  abrir: (id: string) => void;
};

// Memoizada: abrir una consulta o cambiar el ancho de la pantalla no redibuja las filas que no cambiaron.
const FilaBandeja = memo(function FilaBandeja({ item, elegida, ahora, zona, abrir }: PropsFila) {
  const sinResponder = item.ultimoEsEntrante && abierta(item.consulta.estado);
  const urgente = item.consulta.prioridad === 'urgente';
  const hayMeta =
    urgente ||
    item.consulta.reabierta ||
    item.consulta.plazoVenceEn !== null ||
    item.canal === 'whatsapp' ||
    item.ventana.venceEn !== null;
  return (
    <li>
      <button
        type="button"
        onClick={() => abrir(item.id)}
        aria-current={elegida || undefined}
        className={cn(
          'relative block min-h-16 w-full rounded-control border border-linea bg-papel px-5 py-3 text-left transition-colors hover:border-tinta-suave hover:bg-papel-2',
          elegida && 'border-tinta bg-papel-2',
        )}
      >
        <span className="flex items-baseline gap-2">
          {sinResponder ? (
            <>
              <span aria-hidden className="size-1.5 shrink-0 self-center bg-acento" />
              <span className="sr-only">{t.atencion.sinResponder}.</span>
            </>
          ) : null}
          <Folio numero={folioDe(item.consulta.id)} className="shrink-0" />
          <span
            className={cn(
              'truncate text-sm font-semibold',
              elegida ? 'text-principal-texto' : 'text-tinta',
            )}
          >
            {item.nombre}
          </span>
          <span className="ml-auto shrink-0 font-mono text-[11px] tabular-nums text-tinta-suave">
            {item.ultimoMensajeEn ? horaCorta(item.ultimoMensajeEn, zona) : ''}
          </span>
        </span>
        <span className="mt-1 flex items-center gap-2">
          <span
            className={cn(
              'min-w-0 flex-1 line-clamp-2 text-[13px]',
              sinResponder ? 'font-medium text-tinta' : 'text-tinta-suave',
            )}
          >
            {item.extracto || '—'}
          </span>
          <Sello estado={item.consulta.estado} chico className="shrink-0" />
        </span>
        {hayMeta ? (
          <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            {urgente ? (
              <Sello chico tono="peligro">
                {t.prioridades.urgente}
              </Sello>
            ) : null}
            {item.consulta.reabierta ? (
              <Sello chico tono="aviso">
                {t.bandeja.reabierta}
              </Sello>
            ) : null}
            {item.consulta.plazoVenceEn ? (
              <PlazoLinea vence={item.consulta.plazoVenceEn} urgente={urgente} ahora={ahora} />
            ) : null}
            <span className="font-mono text-[11px] text-tinta-suave uppercase">
              {t.canales[item.canal]}
            </span>
            {item.canal === 'whatsapp' || item.ventana.venceEn ? (
              <ContadorVentana
                restanteMs={item.ventana.restanteMs}
                nivel={item.ventana.nivel}
                compacto
              />
            ) : null}
          </span>
        ) : null}
        {item.consulta.tema === null ? null : (
          <span className="mt-0.5 block truncate text-[11px] text-tinta-suave">
            {item.consulta.tema}
          </span>
        )}
      </button>
    </li>
  );
});

export function Bandeja() {
  const { organizacion } = useSesion();
  const { id } = useParams({ strict: false }) as { id?: string };
  const navegar = useNavigate();
  // `navegar` cambia en cada ruta; una referencia mantiene `abrir` estable para no romper el memo de las filas.
  const navegarRef = useRef(navegar);
  navegarRef.current = navegar;
  const abrir = useCallback(
    (destino: string) => void navegarRef.current({ to: '/bandeja/$id', params: { id: destino } }),
    [],
  );
  const cliente = useQueryClient();
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [q, setQ] = useState('');
  const [fichaAbierta, setFichaAbierta] = useState(false);
  const [fichaLado, setFichaLado] = useState(
    () => localStorage.getItem('bandeja-ficha-lado') === '1',
  );
  const alternarFichaLado = () => {
    localStorage.setItem('bandeja-ficha-lado', fichaLado ? '0' : '1');
    setFichaLado(!fichaLado);
  };
  const buscador = useRef<HTMLInputElement>(null);
  const ahora = useAhora();
  const [raiz, medio] = useAnchoContenedor(720);
  const cabeAlLado = useMediaQuery('(min-width: 1000px)');
  const verFichaAlLado = cabeAlLado && fichaLado;

  const lista = useQuery({
    queryKey: ['bandeja', filtro, q],
    queryFn: () => api<ItemBandeja[]>(`/bandeja?filtro=${filtro}&q=${encodeURIComponent(q)}`),
  });
  const items = lista.data ?? [];

  // Para los conteos de los filtros: la bandeja completa, sin búsqueda.
  const todas = useQuery({
    queryKey: ['bandeja', 'todas', ''],
    queryFn: () => api<ItemBandeja[]>('/bandeja?filtro=todas&q='),
  });
  const conteos = useMemo(() => {
    const base = todas.data;
    if (!base) return null;
    return Object.fromEntries(FILTROS.map((f) => [f, base.filter(CUMPLE[f]).length])) as Record<
      Filtro,
      number
    >;
  }, [todas.data]);

  const detalle = useQuery({
    queryKey: ['conversacion', id],
    queryFn: () => api<DetalleConversacion>(`/conversaciones/${id}`),
    enabled: Boolean(id),
  });

  // Tiempo real: cualquier cambio de la organización refresca la bandeja y la conversación abierta.
  useEffect(() => {
    const socket = conectarSocket();
    const alCambiar = () => {
      void cliente.invalidateQueries({ queryKey: ['bandeja'] });
      void cliente.invalidateQueries({ queryKey: ['conversacion'] });
    };
    socket.on('bandeja:cambio', alCambiar);
    return () => {
      socket.off('bandeja:cambio', alCambiar);
    };
  }, [cliente]);

  // Atajos de teclado: J y K para moverse. Las demás teclas las atiende la conversación.
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      const destino = e.target as HTMLElement;
      if (
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(destino.tagName) ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      if (e.key !== 'j' && e.key !== 'k') return;
      const actual = items.findIndex((i) => i.id === id);
      const siguiente =
        items[e.key === 'j' ? Math.min(actual + 1, items.length - 1) : Math.max(actual - 1, 0)];
      if (siguiente) void navegar({ to: '/bandeja/$id', params: { id: siguiente.id } });
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [items, id, navegar]);

  const seleccionada = useMemo(() => items.find((i) => i.id === id), [items, id]);
  // Al cerrar el cajón se conserva lo último mostrado mientras sale, para que no cambie a mitad del deslizamiento.
  const ultimo = useRef<{
    id: string;
    data: NonNullable<typeof detalle.data>;
    item: typeof seleccionada;
  }>(null);
  if (id && detalle.data) ultimo.current = { id, data: detalle.data, item: seleccionada };
  const mostrado = id ? (detalle.data ? ultimo.current : null) : ultimo.current;

  // En pantallas angostas la lista y la conversación son vistas apiladas.
  const _verLista = medio || !id;
  const _verConversacion = medio || Boolean(id);

  const vacio = (() => {
    if (q.trim() !== '') return <EstadoVacio ilustracion="buscar" titulo={t.vacio.sinResultados} />;
    if (filtro === 'todas') return <EstadoVacio ilustracion="sobre" titulo={t.vacio.bandeja} />;
    return <EstadoVacio ilustracion="regla" titulo={t.bandeja.vacia} />;
  })();

  const panelConversacion = (
    <section className="h-full min-h-0 min-w-0 overflow-hidden rounded-control border border-linea bg-papel-2">
      {mostrado ? (
        <Conversacion
          key={mostrado.id}
          detalle={mostrado.data}
          item={mostrado.item}
          alVolver={medio ? undefined : () => void navegar({ to: '/bandeja' })}
          alVerFicha={() => setFichaAbierta(true)}
          fichaAlLado={cabeAlLado ? { activo: fichaLado, alternar: alternarFichaLado } : undefined}
        />
      ) : id && detalle.isError ? (
        <EstadoError
          className="h-full justify-center"
          titulo={t.atencion.cargaErrorConversacion}
          alReintentar={() => void detalle.refetch()}
        />
      ) : id && detalle.isPending ? (
        <div className="space-y-4 p-6" role="status" aria-label={t.comun.cargando}>
          <Esqueleto className="h-6 w-56" />
          <Esqueleto className="h-14 w-2/3" />
          <Esqueleto className="ml-auto h-14 w-1/2" />
          <Esqueleto className="h-14 w-3/5" />
        </div>
      ) : (
        <EstadoVacio
          className="h-full justify-center"
          ilustracion="ficha"
          titulo={t.atencion.sinSeleccionTitulo}
          descripcion={t.atencion.sinSeleccionDescripcion}
        />
      )}
    </section>
  );
  const panelFicha = verFichaAlLado ? (
    <aside
      aria-label={t.atencion.fichaTitulo}
      className="h-full min-h-0 overflow-auto rounded-control border border-linea bg-papel-2"
    >
      {mostrado ? <PanelContexto detalle={mostrado.data} /> : null}
    </aside>
  ) : null;

  return (
    <div ref={raiz} className="relative h-full min-h-0 w-full overflow-hidden bg-papel">
      <div className="h-full min-h-0 w-full">
        <section
          aria-label={t.bandeja.titulo}
          className="flex h-full min-h-0 w-full flex-col px-4 md:px-8"
        >
          <div className="pt-6 pb-2">
            <EncabezadoPanel
              titulo={t.bandeja.titulo}
              meta={
                <span aria-live="polite">
                  {lista.isPending ? '…' : t.atencion.conteo(items.length)}
                </span>
              }
              className="mb-2"
            />
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-tinta-suave"
                strokeWidth={1.6}
                aria-hidden
              />
              <Entrada
                ref={buscador}
                type="search"
                className="h-12 rounded-control pl-11 max-md:h-12"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t.bandeja.buscar}
                aria-label={t.bandeja.buscar}
              />
            </div>
            <fieldset className="mt-4 mb-2 flex flex-wrap gap-2" aria-label={t.atencion.filtros}>
              {FILTROS.map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filtro === f}
                  onClick={() => setFiltro(f)}
                  className={cn(
                    'inline-flex h-9 items-center gap-2 rounded-control border border-linea px-4 text-[13px] font-medium transition-all max-md:h-11',
                    filtro === f
                      ? 'bg-tinta text-papel'
                      : 'bg-papel-3 text-tinta-suave hover:text-tinta',
                  )}
                >
                  {t.bandeja.filtros[f]}
                  {conteos ? (
                    <span className="font-mono text-[11px] tabular-nums opacity-70">
                      {conteos[f]}
                    </span>
                  ) : null}
                </button>
              ))}
            </fieldset>
          </div>

          <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto pt-2 pb-8">
            {lista.isPending
              ? Array.from({ length: 7 }, (_, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: filas de carga decorativas
                  <FilaEsqueleto key={i} />
                ))
              : null}
            {lista.isError ? (
              <li>
                <EstadoError
                  titulo={t.atencion.cargaErrorLista}
                  alReintentar={() => void lista.refetch()}
                />
              </li>
            ) : null}
            {!lista.isPending && !lista.isError && items.length === 0 ? <li>{vacio}</li> : null}
            {items.map((item) => (
              <FilaBandeja
                key={item.id}
                item={item}
                elegida={item.id === id}
                ahora={ahora}
                zona={organizacion.zonaHoraria}
                abrir={abrir}
              />
            ))}
          </ul>
        </section>
      </div>

      {
        <Drawer.Root
          open={Boolean(id)}
          onOpenChange={(abierto) => {
            if (!abierto) void navegar({ to: '/bandeja' });
          }}
          direction="right"
        >
          <Drawer.Portal>
            <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
            <Drawer.Content
              onInteractOutside={dejarPasarAlerta}
              style={{ '--ancho-cajon': verFichaAlLado ? '1180px' : '860px' } as CSSProperties}
              className="fixed inset-y-0 right-0 z-50 flex w-[min(var(--ancho-cajon),calc(100vw-1.5rem))] flex-col overflow-hidden border-l border-linea bg-papel text-tinta outline-none"
            >
              <Drawer.Title className="sr-only">{t.bandeja.titulo}</Drawer.Title>
              <Drawer.Description className="sr-only">{t.atencion.fichaTitulo}</Drawer.Description>
              <div
                className={cn(
                  'grid min-h-0 flex-1 gap-3',
                  verFichaAlLado ? 'grid-cols-[minmax(0,1fr)_22rem]' : 'grid-cols-1',
                )}
              >
                {panelConversacion}
                {panelFicha}
              </div>
            </Drawer.Content>
          </Drawer.Portal>
        </Drawer.Root>
      }

      {mostrado && !verFichaAlLado ? (
        <Hoja
          abierto={fichaAbierta}
          alCambiar={setFichaAbierta}
          titulo={t.atencion.fichaTitulo}
          ancho="24rem"
        >
          <PanelContexto
            detalle={mostrado.data}
            sinEncabezado
            alCerrarCompleta={() => setFichaAbierta(false)}
          />
        </Hoja>
      ) : null}
    </div>
  );
}
