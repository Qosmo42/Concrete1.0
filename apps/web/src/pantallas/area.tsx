import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { Boton } from '../componentes/ui/boton';
import { AreaDeTexto } from '../componentes/ui/campos';
import { EncabezadoPanel } from '../componentes/ui/encabezado-panel';
import { Esqueleto, EstadoError, EstadoVacio } from '../componentes/ui/estados';
import { Folio } from '../componentes/ui/folio';
import { ReglaPlazo } from '../componentes/ui/regla-plazo';
import { Sello } from '../componentes/ui/sello';
import { avisoBreve, confirmar, mostrarError } from '../lib/alertas';
import { api } from '../lib/api';
import { useSesion } from '../lib/sesion';
import { conectarSocket } from '../lib/socket';
import { fechaCorta } from '../lib/tiempo';
import { t } from '../textos/es-ar';
import type { DerivacionArea } from './tipos';

const x = t.areaPantalla;

// Folio de la derivación: los últimos caracteres del identificador, en mayúsculas.
const folioDe = (d: DerivacionArea) => d.id.replace(/-/g, '').slice(-4).toUpperCase();

function Capitulo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const nro = titulo.split('.')[0];
  const resto = titulo.slice(titulo.indexOf('.') + 1).trim();
  return (
    <section className="py-3">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-tinta">
        <span
          aria-hidden
          className="grid size-6 place-items-center rounded-control bg-principal-suave text-xs text-principal-texto"
        >
          {nro}
        </span>
        <span className="sr-only">{nro}. </span>
        {resto}
      </h3>
      {children}
    </section>
  );
}

function Asiento({ d }: { d: DerivacionArea }) {
  const { organizacion } = useSesion();
  const cliente = useQueryClient();
  const idNota = useId();
  const [texto, setTexto] = useState('');
  const responder = useMutation({
    mutationFn: () => api(`/area/derivaciones/${d.id}/responder`, { cuerpo: { texto } }),
    onSuccess: async () => {
      await cliente.invalidateQueries({ queryKey: ['area'] });
      await avisoBreve('Respuesta enviada a la operadora');
    },
    onError: (e) => void mostrarError(e instanceof Error ? e.message : 'Algo salió mal.'),
  });
  const recibida = fechaCorta(d.creadoEn, organizacion.zonaHoraria);
  const respondida = d.respuesta !== null;
  return (
    <li className="tarjeta animar-asentar mb-4 p-5">
      <article aria-labelledby={idNota}>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Folio numero={folioDe(d)} hora={recibida} />
          <Sello estado={respondida ? 'respuesta_area' : 'derivada'} />
        </div>
        <h2 id={idNota} className="text-xl font-semibold tracking-tight text-tinta">
          {d.tema ?? x.sinTema}
        </h2>
        <div className="mt-3">
          {d.plazoVenceEn && !respondida ? (
            <ReglaPlazo inicio={d.creadoEn} vence={d.plazoVenceEn} className="max-w-md" />
          ) : respondida ? (
            <span className="folio">{x.plazoRespondido}</span>
          ) : (
            <span className="folio">{x.plazoSin}</span>
          )}
        </div>

        <div className="mt-4">
          <Capitulo titulo={x.pasoPedido}>
            <p className="folio mb-1">{x.notaOperadora}</p>
            <p className="max-w-[68ch] text-sm leading-relaxed whitespace-pre-wrap">{d.nota}</p>
          </Capitulo>
          {respondida ? (
            <Capitulo titulo={x.pasoRespuesta}>
              <p className="folio mb-1">{x.tuRespuesta}</p>
              <p className="max-w-[68ch] border-l-[3px] border-principal pl-3 text-sm leading-relaxed whitespace-pre-wrap">
                {d.respuesta}
              </p>
            </Capitulo>
          ) : (
            <>
              <Capitulo titulo={x.pasoRespuesta}>
                <AreaDeTexto
                  rows={4}
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  aria-label={`Respuesta sobre ${d.tema ?? 'la consulta'}`}
                  placeholder={x.respuestaMarcador}
                  className="max-w-[68ch]"
                />
              </Capitulo>
              <Capitulo titulo={x.pasoRevision}>
                <div className="max-w-[68ch] rounded-2xl bg-papel-3 p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-linea pb-2">
                    <span className="folio">{x.resumenDe}</span>
                    <Folio numero={folioDe(d)} />
                  </div>
                  <p
                    className={
                      texto.trim() === ''
                        ? 'text-sm text-tinta-suave'
                        : 'text-sm leading-relaxed whitespace-pre-wrap'
                    }
                  >
                    {texto.trim() === '' ? x.resumenVacio : texto.trim()}
                  </p>
                  <p className="folio mt-2 text-right">{x.caracteres(texto.trim().length)}</p>
                </div>
                <Boton
                  className="mt-3 max-md:h-11 max-md:w-full"
                  disabled={texto.trim() === ''}
                  cargando={responder.isPending}
                  onClick={() =>
                    void confirmar({
                      titulo: '¿Enviar tu respuesta a la operadora?',
                      texto: 'La operadora la va a ver enseguida.',
                      confirmar: 'Enviar',
                    }).then((ok) => ok && responder.mutate())
                  }
                >
                  {x.enviar}
                </Boton>
              </Capitulo>
            </>
          )}
        </div>
      </article>
    </li>
  );
}

// Vista del área: solo lo derivado a su área, sin el resto de la conversación.
export function PanelArea() {
  const cliente = useQueryClient();
  const lista = useQuery({
    queryKey: ['area'],
    queryFn: () => api<DerivacionArea[]>('/area/derivaciones'),
  });
  useEffect(() => {
    const socket = conectarSocket();
    const f = () => void cliente.invalidateQueries({ queryKey: ['area'] });
    socket.on('bandeja:cambio', f);
    return () => {
      socket.off('bandeja:cambio', f);
    };
  }, [cliente]);
  const items = lista.data ?? [];
  const pendientes = items.filter((d) => d.respuesta === null).length;
  return (
    <div className="flex h-full flex-col px-4 pt-6 md:px-8">
      <EncabezadoPanel
        titulo={x.titulo}
        meta={lista.isPending ? undefined : x.conteo(pendientes, items.length)}
        className="mb-2 shrink-0"
      />
      <div className="min-h-0 flex-1 overflow-auto pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {lista.isPending ? (
          <div className="space-y-3" role="status" aria-label={t.comun.cargando}>
            <Esqueleto className="h-40" />
            <Esqueleto className="h-40" />
          </div>
        ) : null}
        {lista.isError ? <EstadoError alReintentar={() => void lista.refetch()} /> : null}
        {lista.isSuccess && items.length === 0 ? (
          <EstadoVacio titulo={x.vacioTitulo} descripcion={x.vacioDescripcion} />
        ) : null}
        <ul className="grid items-start gap-x-10 [grid-template-columns:repeat(auto-fill,minmax(min(100%,26rem),1fr))]">
          {items.map((d) => (
            <Asiento key={d.id} d={d} />
          ))}
        </ul>
      </div>
    </div>
  );
}
