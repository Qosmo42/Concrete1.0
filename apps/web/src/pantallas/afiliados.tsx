import type { EstadoConsulta } from '@plataforma/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, Check, PanelRight, Rows3, Search, X } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { Drawer } from 'vaul';
import { Boton } from '../componentes/ui/boton';
import { Casilla, Entrada, Selector } from '../componentes/ui/campos';
import { EncabezadoPanel } from '../componentes/ui/encabezado-panel';
import { Esqueleto, EstadoError, EstadoVacio } from '../componentes/ui/estados';
import { Folio } from '../componentes/ui/folio';
import { Etiqueta, InsigniaEstado } from '../componentes/ui/insignias';
import { Sello } from '../componentes/ui/sello';
import { dejarPasarAlerta } from '../lib/alertas';
import { api } from '../lib/api';
import { cn } from '../lib/clases';
import { useEtiquetas } from '../lib/etiquetas';
import { useSesion } from '../lib/sesion';
import { fechaCorta } from '../lib/tiempo';
import { t } from '../textos/es-ar';

const x = t.afiliadosPantalla;

// La API ya devuelve el DNI enmascarado (solo los últimos tres dígitos); acá solo se lo presenta.
const enmascarar = (dni: string | null | undefined): string =>
  dni ? dni.replace(/\*/g, '•') : '—';
const folioDeConsulta = (id: string) => id.replace(/-/g, '').slice(-4).toUpperCase();
const tonoAfiliado = (e: string) => (e === 'activo' ? 'ok' : 'neutro');

type Fila = {
  id: string;
  numero: string | null;
  nombre: string;
  empleador: string | null;
  zona: string | null;
  estado: string;
};
type Ficha = {
  afiliado: Fila & {
    dni: string;
    fechaAfiliacion: string | null;
    preferenciaContacto: string;
    email: string | null;
  };
  canales: { id: string; canal: keyof typeof t.canales; validado: boolean }[];
  permisos: { atencion: boolean; avisos: boolean };
  consentimientos: {
    id: string;
    tipo: string;
    accion: string;
    origen: string;
    versionTexto: number;
    creadoEn: string;
  }[];
  consultas: {
    id: string;
    conversacionId: string;
    estado: EstadoConsulta;
    prioridad: string;
    tema: string | null;
    creadoEn: string;
    reabiertaVeces: number;
  }[];
  avisos: { id: string; titulo: string; estado: string; creadoEn: string }[];
  historial: {
    id: string;
    campo: string;
    anterior: string | null;
    nuevo: string | null;
    creadoEn: string;
  }[];
};

const TH =
  'px-3 text-left align-middle text-[13px] font-normal text-tinta-suave first:rounded-l-[10px] last:rounded-r-[10px]';

export function Afiliados() {
  const { id } = useParams({ strict: false }) as { id?: string };
  // Se conserva la última ficha mientras el cajón sale, para que no se vacíe a mitad de la animación.
  const ultimoId = useRef(id);
  if (id) ultimoId.current = id;
  const idMostrado = id ?? ultimoId.current;
  const et = useEtiquetas();
  const navegar = useNavigate();
  const [q, setQ] = useState('');
  const [estado, setEstado] = useState('');
  const [vista, setVista] = useState<'cajon' | 'junto'>(() =>
    localStorage.getItem('afiliados-vista') === 'junto' ? 'junto' : 'cajon',
  );
  const junto = vista === 'junto';
  const elegirVista = (v: 'cajon' | 'junto') => {
    localStorage.setItem('afiliados-vista', v);
    setVista(v);
  };
  const lista = useQuery({
    queryKey: ['afiliados', q],
    queryFn: () => api<Fila[]>(`/afiliados?q=${encodeURIComponent(q)}`),
  });
  const todas = lista.data ?? [];
  const estados = [...new Set(todas.map((a) => a.estado))];
  const filas = estado ? todas.filter((a) => a.estado === estado) : todas;
  return (
    <div
      className={cn(
        'h-full bg-papel',
        junto
          ? 'grid grid-cols-1 lg:grid-cols-[minmax(24rem,36rem)_minmax(0,1fr)]'
          : 'overflow-auto',
      )}
    >
      <section
        aria-label={et.capitalizar(et.padron)}
        className={cn(
          'flex w-full flex-col px-4 pb-10 md:px-8',
          junto && 'min-h-0 overflow-auto lg:px-4',
          junto && id && 'max-lg:hidden',
        )}
      >
        <div className="pt-6 pb-3">
          <EncabezadoPanel
            titulo={et.capitalizar(et.padron)}
            meta={lista.isSuccess ? x.conteo(filas.length) : undefined}
            acciones={
              <fieldset className="pozo m-0 hidden gap-0.5 p-0.5 lg:inline-flex">
                <legend className="sr-only">{x.vista}</legend>
                {(
                  [
                    ['cajon', PanelRight, x.vistaCajon],
                    ['junto', Rows3, x.vistaJunto],
                  ] as const
                ).map(([v, Icono, texto]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={vista === v}
                    title={texto}
                    aria-label={texto}
                    onClick={() => elegirVista(v)}
                    className={cn(
                      'grid size-9 place-items-center rounded-control transition-colors',
                      vista === v ? 'bg-tinta text-papel' : 'text-tinta-suave hover:text-tinta',
                    )}
                  >
                    <Icono className="size-4" strokeWidth={1.6} aria-hidden />
                  </button>
                ))}
              </fieldset>
            }
            className="mb-5"
          />
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-48 flex-1">
              <Search
                className="absolute top-1/2 left-4 size-4 -translate-y-1/2 text-tinta-suave"
                strokeWidth={1.5}
                aria-hidden
              />
              <Entrada
                className="h-12 rounded-control pl-11"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={x.buscar}
                aria-label="Buscar"
              />
            </div>
            <Selector
              aria-label={x.filtroEstado}
              value={estado}
              onChange={(e) => setEstado(e.target.value)}
              className="h-12 w-auto min-w-40 rounded-control max-md:h-12"
            >
              <option value="">{`${x.filtroEstado}: ${x.todos}`}</option>
              {estados.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </Selector>
          </div>
        </div>
        <div className="mt-3">
          {lista.isPending ? (
            <div className="space-y-px px-4" role="status" aria-label={t.comun.cargando}>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Esqueleto key={i} className="h-10" />
              ))}
            </div>
          ) : null}
          {lista.isError ? <EstadoError alReintentar={() => void lista.refetch()} /> : null}
          {lista.isSuccess && filas.length > 0 ? (
            <ul className="md:hidden">
              {filas.map((a) => (
                <li key={a.id} className="mb-2 rounded-2xl bg-papel-2">
                  <Link
                    to="/afiliados/$id"
                    params={{ id: a.id }}
                    className="grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-3 px-4 py-2"
                  >
                    <span className="font-semibold text-tinta">{a.nombre}</span>
                    <Sello chico tono={tonoAfiliado(a.estado)}>
                      {a.estado}
                    </Sello>
                    <span className="folio col-span-2">
                      N.º {a.numero ?? '—'}
                      {a.empleador ? ` · ${a.empleador}` : ''}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          {lista.isSuccess && filas.length > 0 ? (
            <div className="tarjeta hidden overflow-hidden md:block">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="h-11 bg-papel-3/60">
                    <th scope="col" className={cn(TH, 'w-10')}>
                      <Casilla aria-label="Seleccionar todo" />
                    </th>
                    <th scope="col" className={cn(TH, 'w-20')}>
                      {x.colNumero}
                    </th>
                    <th scope="col" className={TH}>
                      {x.colNombre}
                    </th>
                    {id ? null : (
                      <th scope="col" className={cn(TH, 'hidden md:table-cell')}>
                        {et.capitalizar(et.empleador)}
                      </th>
                    )}
                    <th scope="col" className={TH}>
                      {x.colEstado}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((a) => (
                    <tr
                      key={a.id}
                      onClick={() => void navegar({ to: '/afiliados/$id', params: { id: a.id } })}
                      className={cn(
                        'h-16 cursor-pointer border-t border-linea transition-colors hover:bg-papel-3/50',
                        id === a.id && 'bg-papel-3/60',
                      )}
                    >
                      {/* biome-ignore lint/a11y/useKeyWithClickEvents: solo evita que la casilla abra la ficha */}
                      <td className="px-3 align-middle" onClick={(e) => e.stopPropagation()}>
                        <Casilla aria-label={`Seleccionar ${a.nombre}`} />
                      </td>
                      <td className="px-3 align-middle font-mono text-tinta-suave">
                        {a.numero ?? '—'}
                      </td>
                      <td className="px-3 align-middle">
                        <Link
                          to="/afiliados/$id"
                          params={{ id: a.id }}
                          aria-current={id === a.id ? 'page' : undefined}
                          className={cn(
                            'block font-semibold text-tinta',
                            id === a.id && 'text-principal-texto',
                          )}
                        >
                          {a.nombre}
                        </Link>
                      </td>
                      {id ? null : (
                        <td className="hidden px-3 align-middle text-tinta-suave md:table-cell">
                          {a.empleador ?? 'Sin dato'}
                        </td>
                      )}
                      <td className="px-3 align-middle">
                        <Sello chico tono={tonoAfiliado(a.estado)}>
                          {a.estado}
                        </Sello>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {lista.isSuccess && filas.length === 0 ? (
            <EstadoVacio ilustracion="ficha" titulo={x.elegirUno} />
          ) : null}
        </div>
      </section>
      {junto ? (
        id ? (
          <div className="min-h-0 p-3 lg:pl-0">
            <div className="h-full min-h-0 overflow-auto border border-linea bg-papel-2 px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              <Boton
                comoHijo
                variante="fantasma"
                tamano="sm"
                className="mb-4 -ml-3 min-h-11 lg:hidden"
              >
                <Link to="/afiliados">
                  <ArrowLeft className="size-4" strokeWidth={1.5} aria-hidden />
                  {et.capitalizar(et.padron)}
                </Link>
              </Boton>
              <FichaAfiliado id={id} />
            </div>
          </div>
        ) : (
          <div className="hidden min-h-0 p-3 lg:block lg:pl-0">
            <div className="grid h-full place-items-center rounded-control border border-linea bg-papel-2">
              <EstadoVacio ilustracion="ficha" titulo={x.elegirUno} />
            </div>
          </div>
        )
      ) : (
        <Drawer.Root
          open={Boolean(id)}
          direction="right"
          onOpenChange={(abierto) => {
            if (!abierto) void navegar({ to: '/afiliados' });
          }}
        >
          <Drawer.Portal>
            <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
            <Drawer.Content
              onInteractOutside={dejarPasarAlerta}
              className="fixed inset-y-0 right-0 z-50 flex w-[min(680px,calc(100vw-1.5rem))] flex-col overflow-hidden border-l border-linea bg-papel text-tinta outline-none"
            >
              <Drawer.Title className="sr-only">{et.capitalizar(et.padron)}</Drawer.Title>
              <Drawer.Description className="sr-only">
                {et.capitalizar(et.padron)}
              </Drawer.Description>
              <div className="h-full min-h-0 overflow-auto bg-papel px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
                {idMostrado ? <FichaAfiliado id={idMostrado} /> : null}
              </div>
            </Drawer.Content>
          </Drawer.Portal>
        </Drawer.Root>
      )}
    </div>
  );
}

const Permiso = ({ ok, texto }: { ok: boolean; texto: string }) => (
  <span className="flex items-center gap-1.5 text-sm">
    {ok ? (
      <Check className="size-4 text-ok" strokeWidth={1.5} aria-hidden />
    ) : (
      <X className="size-4 text-tinta-suave" strokeWidth={1.5} aria-hidden />
    )}
    {texto}: <strong>{ok ? 'Sí' : 'No'}</strong>
  </span>
);

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h3 className="mb-2 text-base font-semibold tracking-tight text-tinta">{titulo}</h3>
      {children}
    </section>
  );
}

const Vacio = ({ children }: { children: ReactNode }) => (
  <p className="border-b border-linea py-3 text-sm text-tinta-suave">{children}</p>
);

export function FichaAfiliado({ id }: { id: string }) {
  const { organizacion } = useSesion();
  const et = useEtiquetas();
  const ficha = useQuery({
    queryKey: ['ficha', id],
    queryFn: () => api<Ficha>(`/afiliados/${id}`),
  });
  if (ficha.isError) return <EstadoError alReintentar={() => void ficha.refetch()} />;
  if (!ficha.data)
    return (
      <div className="space-y-3" role="status" aria-label={t.comun.cargando}>
        <Esqueleto className="h-10 w-2/3" />
        <Esqueleto className="h-4 w-1/3" />
        <Esqueleto className="h-48" />
      </div>
    );
  const f = ficha.data;
  const a = f.afiliado;
  const fecha = (iso: string) => fechaCorta(iso, organizacion.zonaHoraria);
  const datos: [string, string | null][] = [
    ['Número', a.numero],
    ['DNI', enmascarar(a.dni)],
    [et.capitalizar(et.empleador), a.empleador],
    [et.capitalizar(et.delegacion), a.zona],
    ['Fecha de alta', a.fechaAfiliacion],
    ['Contacto preferido', a.preferenciaContacto],
  ];
  return (
    <div>
      <header className="pb-4">
        <h2 className="text-3xl font-semibold tracking-tight text-tinta">{a.nombre}</h2>
        <p className="folio mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>N.º {a.numero ?? '—'}</span>
          <span>DNI {enmascarar(a.dni)}</span>
          <Sello chico tono={tonoAfiliado(a.estado)}>
            {a.estado}
          </Sello>
        </p>
        <p className="mt-2 text-[13px] text-tinta-suave">{x.auditoria}</p>
      </header>

      <div className="@container">
        <div className="grid items-start gap-x-10 @3xl:grid-cols-2 @6xl:grid-cols-3">
          <div className="min-w-0">
            <Seccion titulo={x.datos}>
              <table className="w-full border-collapse text-sm">
                <tbody>
                  {datos.map(([k, v]) => (
                    <tr key={k} className="border-b border-linea">
                      <th
                        scope="row"
                        className="w-2/5 py-2 pr-4 text-left align-top text-[13px] font-normal text-tinta-suave"
                      >
                        {k}
                      </th>
                      <td className={cn('py-2 font-medium', k === 'DNI' && 'font-mono')}>
                        {v ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Seccion>

            <Seccion titulo={x.canales}>
              <div className="flex flex-wrap gap-2 py-3">
                {f.canales.map((c) => (
                  <Etiqueta key={c.id} tono={c.validado ? 'ok' : 'neutro'}>
                    {t.canales[c.canal]} · {c.validado ? 'validado' : 'sin validar'}
                  </Etiqueta>
                ))}
                {f.canales.length === 0 ? (
                  <span className="text-sm text-tinta-suave">{x.sinCanales}</span>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-1 border-y border-linea py-3">
                <Permiso ok={f.permisos.atencion} texto="Atención" />
                <Permiso ok={f.permisos.avisos} texto="Avisos" />
              </div>
            </Seccion>
          </div>
          <div className="min-w-0">
            <Seccion titulo={x.consultas}>
              <ul className="text-sm">
                {f.consultas.map((c) => (
                  <li
                    key={c.id}
                    className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 border-b border-linea py-2 sm:grid-cols-[6rem_5.5rem_8.5rem_1fr_auto]"
                  >
                    <span className="folio">{fecha(c.creadoEn)}</span>
                    <Folio numero={folioDeConsulta(c.conversacionId)} />
                    <span className="flex flex-wrap items-center gap-1.5">
                      <InsigniaEstado estado={c.estado} />
                      {c.reabiertaVeces > 0 ? (
                        <Etiqueta tono="aviso">{t.bandeja.reabierta}</Etiqueta>
                      ) : null}
                    </span>
                    <span className="col-span-3 min-w-0 truncate sm:col-span-1">
                      {c.tema ?? t.bandeja.sinTema}
                    </span>
                    <Link
                      to="/bandeja/$id"
                      params={{ id: c.conversacionId }}
                      className="col-start-3 row-start-1 inline-flex min-h-8 items-center font-medium text-principal-texto underline underline-offset-2 sm:col-start-5"
                    >
                      {x.abrir}
                    </Link>
                  </li>
                ))}
              </ul>
              {f.consultas.length === 0 ? <Vacio>{x.sinConsultas}</Vacio> : null}
            </Seccion>

            <Seccion titulo={x.avisos}>
              <ul className="text-sm">
                {f.avisos.map((v) => (
                  <li
                    key={`${v.id}-${v.creadoEn}`}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-linea py-2"
                  >
                    <span>{v.titulo}</span>
                    <span className="flex items-center gap-2">
                      <Sello chico>{v.estado}</Sello>
                      <span className="folio">{fecha(v.creadoEn)}</span>
                    </span>
                  </li>
                ))}
              </ul>
              {f.avisos.length === 0 ? <Vacio>{x.sinAvisos}</Vacio> : null}
            </Seccion>
          </div>
          <div className="min-w-0">
            <Seccion titulo={x.consentimientos}>
              {f.consentimientos.length === 0 ? <Vacio>{x.sinConsentimientos}</Vacio> : null}
              <ul className="text-sm">
                {f.consentimientos.map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-linea py-2"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <Sello chico tono={c.accion === 'alta' ? 'ok' : 'neutro'}>
                        {c.accion === 'alta' ? 'Alta' : 'Baja'}
                      </Sello>
                      <span>
                        {c.tipo === 'avisos' ? 'Avisos' : 'Atención'} ·{' '}
                        {c.accion === 'alta' ? 'dio permiso' : 'retiró el permiso'} ({c.origen},
                        texto v{c.versionTexto})
                      </span>
                    </span>
                    <span className="folio">{fecha(c.creadoEn)}</span>
                  </li>
                ))}
              </ul>
            </Seccion>
            {f.historial.length > 0 ? (
              <Seccion titulo={`Cambios en el ${et.padron}`}>
                <ul className="text-sm">
                  {f.historial.map((h) => (
                    <li key={h.id} className="border-b border-linea py-2">
                      {h.campo}: {h.anterior ?? '—'} → {h.nuevo ?? '—'}{' '}
                      <span className="folio">({fecha(h.creadoEn)})</span>
                    </li>
                  ))}
                </ul>
              </Seccion>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
