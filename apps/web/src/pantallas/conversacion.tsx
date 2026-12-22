import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Columns2, PanelRight, PanelRightClose, Send } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ContadorVentana } from '../componentes/contador-ventana';
import { Boton } from '../componentes/ui/boton';
import { Folio } from '../componentes/ui/folio';
import { Sello } from '../componentes/ui/sello';
import { avisoBreve, confirmar, mostrarError } from '../lib/alertas';
import { api } from '../lib/api';
import { cn } from '../lib/clases';
import { useSesion } from '../lib/sesion';
import { fechaCorta, horaCorta } from '../lib/tiempo';
import { t } from '../textos/es-ar';
import { DialogoDerivar, PanelRevision, useRefrescar, useResolver } from './acciones-consulta';
import { folioDe } from './atencion-piezas';
import type { DetalleConversacion, ItemBandeja, RespuestaRapida } from './tipos';

type Entrada =
  | { tipo: 'mensaje'; clave: string; en: string; datos: DetalleConversacion['mensajes'][number] }
  | { tipo: 'nota'; clave: string; en: string; datos: DetalleConversacion['notas'][number] }
  | {
      tipo: 'area';
      clave: string;
      en: string;
      datos: { texto: string; area: string | null; folio: number };
    };

const Kbd = ({ children }: { children: React.ReactNode }) => <kbd className="kbd">{children}</kbd>;
const TACTIL = 'max-md:h-11 max-md:min-w-11';

export function Conversacion({
  detalle,
  item,
  alVolver,
  alVerFicha,
  fichaAlLado,
}: {
  detalle: DetalleConversacion;
  item?: ItemBandeja;
  alVolver?: () => void;
  alVerFicha?: () => void;
  /** Si se pasa, aparece el botón para fijar la ficha al lado de la consulta. */
  fichaAlLado?: { activo: boolean; alternar: () => void };
}) {
  const { organizacion, usuario } = useSesion();
  const zona = organizacion.zonaHoraria;
  const cliente = useQueryClient();
  const [texto, setTexto] = useState('');
  const [modoNota, setModoNota] = useState(false);
  const [derivando, setDerivando] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const fin = useRef<HTMLDivElement>(null);
  const rapidas = useQuery({
    queryKey: ['rapidas'],
    queryFn: () => api<RespuestaRapida[]>('/respuestas-rapidas'),
  });

  const entradas = useMemo<Entrada[]>(
    () =>
      [
        ...detalle.mensajes.map(
          (m): Entrada => ({ tipo: 'mensaje', clave: m.id, en: m.creadoEn, datos: m }),
        ),
        ...detalle.notas.map(
          (n): Entrada => ({ tipo: 'nota', clave: n.id, en: n.creadoEn, datos: n }),
        ),
        ...detalle.consultas.flatMap((c): Entrada[] =>
          c.derivacion?.respuesta && c.derivacion.respondidaEn
            ? [
                {
                  tipo: 'area',
                  clave: `area-${c.derivacion.id}`,
                  en: c.derivacion.respondidaEn,
                  datos: { texto: c.derivacion.respuesta, area: c.area, folio: folioDe(c.id) },
                },
              ]
            : [],
        ),
      ].sort((a, b) => a.en.localeCompare(b.en)),
    [detalle.mensajes, detalle.notas, detalle.consultas],
  );

  // Lo que ya estaba al abrir no se anima; lo que llega después se asienta.
  const iniciales = useRef<Set<string>>(new Set(entradas.map((e) => e.clave)));

  const cantidad = entradas.length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: baja al final cuando cambia la cantidad de entradas
  useEffect(() => {
    fin.current?.scrollIntoView({ block: 'end' });
  }, [cantidad]);

  const opciones = detalle.ventana.ofrece;
  const puedeEscribir = opciones.includes('texto') || opciones.includes('etiqueta_human_agent');
  const activa = [...detalle.consultas]
    .reverse()
    .find((c) => c.estado !== 'cerrada' && c.estado !== 'resuelta');
  const consultaAbierta = activa !== undefined;
  const resolver = useResolver(
    activa ?? (detalle.consultas[0] as (typeof detalle.consultas)[number]),
  );
  const puedeDerivar = activa !== undefined;
  const refrescar = useRefrescar();
  const referencia = activa ?? detalle.consultas[detalle.consultas.length - 1];

  async function enlace() {
    const ok = await confirmar({
      titulo: '¿Enviar el enlace de validación?',
      texto: 'Se le manda por el chat para que valide su identidad en la web.',
      confirmar: 'Enviar enlace',
    });
    if (!ok) return;
    try {
      await api(`/conversaciones/${detalle.conversacion.id}/enlace-validacion`, { cuerpo: {} });
      await refrescar();
      await avisoBreve(t.atencion.enlaceEnviado);
    } catch (e) {
      await mostrarError(e instanceof Error ? e.message : t.comun.errorGeneral);
    }
  }
  async function tomar() {
    if (!activa) return;
    const ok = await confirmar({
      titulo: '¿Tomar esta consulta?',
      texto: 'Pasa a estar a tu cargo.',
      confirmar: t.atencion.tomar,
    });
    if (!ok) return;
    try {
      await api(`/consultas/${activa.id}/tomar`, { cuerpo: {} });
      await refrescar();
      await avisoBreve(t.atencion.tomada);
    } catch (e) {
      await mostrarError(e instanceof Error ? e.message : t.comun.errorGeneral);
    }
  }

  const enviar = useMutation({
    mutationFn: (datos: { texto: string; nota: boolean }) =>
      api(`/conversaciones/${detalle.conversacion.id}/mensajes`, {
        cuerpo: {
          texto: datos.texto,
          nota: datos.nota,
          etiquetaHumanAgent:
            !opciones.includes('texto') && opciones.includes('etiqueta_human_agent'),
        },
      }),
    onSuccess: async () => {
      setTexto('');
      await cliente.invalidateQueries({ queryKey: ['conversacion'] });
      await cliente.invalidateQueries({ queryKey: ['bandeja'] });
    },
    onError: (e) => void mostrarError(e instanceof Error ? e.message : t.comun.errorGeneral),
  });

  // Atajos: R para responder y N para nota (fuera de los campos de texto).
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
      if (e.key === 'd' && puedeDerivar) {
        e.preventDefault();
        setDerivando(true);
      }
      if (e.key === 'e' && consultaAbierta) {
        e.preventDefault();
        void resolver();
      }
      if (e.key === 'r' || e.key === 'n') {
        e.preventDefault();
        setModoNota(e.key === 'n');
        campo.current?.focus();
      }
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [puedeDerivar, consultaAbierta, resolver]);

  const sugerencias = useMemo(() => {
    if (!texto.startsWith('/')) return [];
    const termino = texto.slice(1).toLowerCase();
    return (rapidas.data ?? []).filter((r) => r.atajo.toLowerCase().includes(termino)).slice(0, 6);
  }, [texto, rapidas.data]);

  const bloqueado = !modoNota && (!puedeEscribir || !consultaAbierta);
  const puedeEnviar =
    texto.trim() !== '' && !bloqueado && !enviar.isPending && !texto.startsWith('/');
  const nombre =
    detalle.afiliado?.nombre ?? detalle.contacto.nombrePerfil ?? t.atencion.contactoSinNombre;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 px-4 pt-4 md:px-6">
        {alVolver ? (
          <button
            type="button"
            onClick={alVolver}
            className="mb-2 inline-flex h-11 items-center gap-1.5 text-[13px] text-tinta-suave hover:text-tinta"
          >
            <ArrowLeft className="size-4" strokeWidth={1.5} aria-hidden />
            {t.atencion.volverALista}
          </button>
        ) : null}
        <div className="doble-regla mb-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 pb-3">
          <div className="min-w-0">
            <div className="folio mb-1 flex flex-wrap items-center gap-x-3">
              {referencia ? (
                <Folio
                  numero={folioDe(referencia.id)}
                  hora={horaCorta(referencia.creadaEn, zona)}
                />
              ) : null}
              <span>
                {t.canales[detalle.conversacion.canal]} ·{' '}
                {detalle.contacto.validado ? t.atencion.validada : t.atencion.sinValidar}
              </span>
            </div>
            <h1 className="truncate font-display text-2xl font-semibold tracking-tight text-tinta">
              {nombre}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {item ? <Sello estado={item.consulta.estado} /> : null}
            {alVerFicha && !fichaAlLado?.activo ? (
              <Boton variante="fantasma" tamano="sm" className={TACTIL} onClick={alVerFicha}>
                <PanelRight className="size-4" strokeWidth={1.5} aria-hidden />
                {t.atencion.verFicha}
              </Boton>
            ) : null}
            {fichaAlLado ? (
              <Boton
                variante="fantasma"
                tamano="sm"
                className={TACTIL}
                aria-pressed={fichaAlLado.activo}
                title={fichaAlLado.activo ? t.atencion.fichaDesfijar : t.atencion.fichaFijar}
                aria-label={fichaAlLado.activo ? t.atencion.fichaDesfijar : t.atencion.fichaFijar}
                onClick={fichaAlLado.alternar}
              >
                {fichaAlLado.activo ? (
                  <PanelRightClose className="size-4" strokeWidth={1.5} aria-hidden />
                ) : (
                  <Columns2 className="size-4" strokeWidth={1.5} aria-hidden />
                )}
                {fichaAlLado.activo ? t.atencion.fichaDesfijarCorto : t.atencion.fichaFijarCorto}
              </Boton>
            ) : null}
            {!detalle.contacto.validado ? (
              <Boton
                variante="secundario"
                tamano="sm"
                className={TACTIL}
                onClick={() => void enlace()}
              >
                {t.atencion.enlaceValidacion}
              </Boton>
            ) : null}
            {activa ? (
              <>
                {activa.responsableId !== usuario.id ? (
                  <Boton
                    variante="secundario"
                    tamano="sm"
                    className={TACTIL}
                    onClick={() => void tomar()}
                  >
                    {t.atencion.tomar}
                  </Boton>
                ) : null}
                <Boton
                  variante="secundario"
                  tamano="sm"
                  className={TACTIL}
                  disabled={!puedeDerivar}
                  onClick={() => setDerivando(true)}
                >
                  <Send className="size-4" strokeWidth={1.5} aria-hidden />
                  {t.atencion.derivar}
                </Boton>
                <Boton
                  variante="principal"
                  tamano="sm"
                  className={TACTIL}
                  onClick={() => void resolver()}
                >
                  <CheckCircle2 className="size-4" strokeWidth={1.5} aria-hidden />
                  {t.atencion.resolver}
                </Boton>
              </>
            ) : null}
          </div>
        </div>
      </header>

      <div
        className="min-h-0 flex-1 space-y-3 overflow-auto px-4 py-4 md:px-6"
        role="log"
        aria-live="polite"
        aria-label="Mensajes"
      >
        {entradas.map((e) => {
          const anim = iniciales.current.has(e.clave) ? '' : 'animar-asentar';
          if (e.tipo === 'nota') {
            return (
              <div key={e.clave} className={cn('rayado rounded-2xl px-4 py-3', anim)}>
                <p className="folio mb-1 flex flex-wrap gap-x-2">
                  <span>{t.atencion.notaRotulo}</span>
                  <span>
                    {e.datos.autor ?? t.atencion.equipo} · {fechaCorta(e.en, zona)}
                  </span>
                </p>
                <p className="whitespace-pre-wrap text-sm">{e.datos.texto}</p>
              </div>
            );
          }
          if (e.tipo === 'area') {
            return (
              <div key={e.clave} className={cn('py-2.5 text-center', anim)}>
                <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Sello chico tono="info">
                    {t.estados.respuesta_area}
                  </Sello>
                  <span className="folio">
                    {e.datos.area ?? t.atencion.revision.areaGenerico} · N.º{' '}
                    {String(e.datos.folio).padStart(4, '0')} · {fechaCorta(e.en, zona)}
                  </span>
                </div>
                <p className="whitespace-pre-wrap text-sm">{e.datos.texto}</p>
              </div>
            );
          }
          const saliente = e.datos.direccion === 'saliente';
          return (
            <div
              key={e.clave}
              className={cn('flex', saliente ? 'justify-end' : 'justify-start', anim)}
            >
              <div
                className={cn(
                  'max-w-[88%] px-4 py-2.5 text-sm md:max-w-[70%]',
                  saliente
                    ? 'rounded-3xl rounded-br-lg bg-principal text-sobre-principal'
                    : 'rounded-3xl rounded-bl-lg bg-papel-3',
                )}
              >
                {e.datos.origen === 'sistema' ? (
                  <p className="folio mb-1">{t.atencion.mensajeAutomatico}</p>
                ) : null}
                <p className="whitespace-pre-wrap">{e.datos.texto}</p>
                <p className="folio mt-1 text-right">{fechaCorta(e.en, zona)}</p>
              </div>
            </div>
          );
        })}
        <div ref={fin} />
      </div>

      {activa?.estado === 'respuesta_area' && activa.derivacion?.respuesta ? (
        <PanelRevision key={activa.id} consulta={activa} />
      ) : null}
      {activa ? (
        <DialogoDerivar consulta={activa} abierto={derivando} alCambiar={setDerivando} />
      ) : null}
      <footer className="shrink-0 bg-papel-2 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <fieldset
            className="flex items-center rounded-control bg-papel-3 px-1"
            aria-label={t.atencion.tipoMensaje}
          >
            {[false, true].map((nota) => (
              <button
                key={String(nota)}
                type="button"
                aria-pressed={modoNota === nota}
                onClick={() => setModoNota(nota)}
                className={cn(
                  'h-8 px-3 text-[13px] max-md:h-11',
                  modoNota === nota
                    ? 'bg-papel-3 font-semibold text-principal-texto shadow-[inset_0_-2px_0_var(--color-principal-texto)]'
                    : 'text-tinta-suave hover:bg-papel-2',
                )}
              >
                {nota ? t.bandeja.modoNota : t.bandeja.modoRespuesta}
              </button>
            ))}
          </fieldset>
          <div className="flex items-center gap-3">
            {modoNota ? (
              <Sello chico tono="aviso">
                {t.atencion.notaNoSale}
              </Sello>
            ) : null}
            <ContadorVentana
              restanteMs={detalle.ventana.restanteMs}
              nivel={detalle.ventana.nivel}
            />
          </div>
        </div>
        {bloqueado ? (
          <p className="mb-2 rounded-2xl bg-aviso-suave px-4 py-2.5 text-[13px] text-aviso">
            {!puedeEscribir ? t.bandeja.sinVentana : t.atencion.bloqueada}
          </p>
        ) : null}
        <div className="relative">
          {sugerencias.length > 0 ? (
            <ul
              className="absolute bottom-full mb-2 w-full rounded-2xl border border-linea bg-papel-2"
              aria-label={t.atencion.rapidasTitulo}
            >
              {sugerencias.map((r) => (
                <li key={r.id} className="border-b border-linea last:border-b-0">
                  <button
                    type="button"
                    className="block min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-papel-2"
                    onClick={() => {
                      setTexto(r.texto);
                      campo.current?.focus();
                    }}
                  >
                    <span className="font-mono text-[13px] font-medium">/{r.atajo}</span>{' '}
                    <span className="text-tinta-suave">{r.texto.slice(0, 80)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : texto.startsWith('/') ? (
            <p className="absolute bottom-full mb-2 w-full rounded-2xl border border-linea bg-papel-2 p-3 text-[13px] text-tinta-suave shadow-canto">
              {t.bandeja.sinRapidas}
            </p>
          ) : null}
          <textarea
            ref={campo}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && puedeEnviar)
                enviar.mutate({ texto: texto.trim(), nota: modoNota });
              if (e.key === 'Escape') campo.current?.blur();
            }}
            rows={3}
            disabled={bloqueado}
            placeholder={modoNota ? t.bandeja.nota : t.bandeja.escribir}
            aria-label={modoNota ? t.bandeja.nota : t.bandeja.escribir}
            className={cn(
              'w-full resize-none rounded-2xl border border-transparent bg-papel-3 p-3.5 text-sm text-tinta placeholder:text-tinta-suave focus-visible:border-principal focus-visible:bg-papel-2 disabled:opacity-60',
              modoNota && 'rayado',
            )}
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-tinta-suave">
            <span className="font-mono tabular-nums">{t.atencion.caracteres(texto.length)}</span>
            <span className="max-md:hidden">
              <Kbd>Ctrl</Kbd> <Kbd>Enter</Kbd> {t.atencion.atajoEnviar}
            </span>
            <span className="max-lg:hidden">
              <Kbd>R</Kbd> {t.atencion.atajoResponder} · <Kbd>N</Kbd> {t.atencion.atajoNota} ·{' '}
              <Kbd>D</Kbd> {t.atencion.atajoDerivar} · <Kbd>E</Kbd> {t.atencion.atajoResolver} ·{' '}
              <Kbd>J</Kbd> <Kbd>K</Kbd> {t.atencion.atajoMover}
            </span>
          </p>
          <Boton
            className="max-md:h-11"
            disabled={!puedeEnviar}
            cargando={enviar.isPending}
            onClick={() => enviar.mutate({ texto: texto.trim(), nota: modoNota })}
          >
            {modoNota ? t.bandeja.guardarNota : t.bandeja.enviar}
          </Boton>
        </div>
      </footer>
    </div>
  );
}
