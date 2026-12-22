import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Send } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Boton } from '../componentes/ui/boton';
import { AreaDeTexto, Campo, Selector } from '../componentes/ui/campos';
import { Dialogo } from '../componentes/ui/dialogo';
import { Folio } from '../componentes/ui/folio';
import { Sello } from '../componentes/ui/sello';
import { avisoBreve, confirmar, mostrarError } from '../lib/alertas';
import { api } from '../lib/api';
import { useSesion } from '../lib/sesion';
import { fechaCorta } from '../lib/tiempo';
import { t } from '../textos/es-ar';
import { folioDe } from './atencion-piezas';
import type { Area, DetalleConversacion } from './tipos';

type Consulta = DetalleConversacion['consultas'][number];

export function useRefrescar() {
  const cliente = useQueryClient();
  return async () => {
    await cliente.invalidateQueries({ queryKey: ['conversacion'] });
    await cliente.invalidateQueries({ queryKey: ['bandeja'] });
  };
}

const mensaje = (e: unknown) => (e instanceof Error ? e.message : t.comun.errorGeneral);

const d = t.atencion.derivacion;

function Capitulo({
  numero,
  titulo,
  children,
}: {
  numero: number;
  titulo: string;
  children: ReactNode;
}) {
  return (
    <section className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 border-b border-linea pb-4">
      <span aria-hidden className="font-display text-[32px] leading-none text-principal-texto">
        {numero}
      </span>
      <div className="min-w-0">
        <h3 className="mb-2 font-display text-lg leading-tight text-tinta">
          <span className="sr-only">{numero}. </span>
          {titulo}
        </h3>
        {children}
      </div>
    </section>
  );
}

export function DialogoDerivar({
  consulta,
  abierto,
  alCambiar,
}: {
  consulta: Consulta;
  abierto: boolean;
  alCambiar: (a: boolean) => void;
}) {
  const refrescar = useRefrescar();
  const { organizacion } = useSesion();
  const [areaId, setAreaId] = useState('');
  const [nota, setNota] = useState('');
  const areas = useQuery({
    queryKey: ['areas'],
    queryFn: () => api<Area[]>('/areas'),
    enabled: abierto,
  });
  useEffect(() => {
    if (abierto) {
      setAreaId(consulta.areaId ?? '');
      setNota('');
    }
  }, [abierto, consulta.areaId]);
  const derivar = useMutation({
    mutationFn: () => api(`/consultas/${consulta.id}/derivar`, { cuerpo: { areaId, nota } }),
    onSuccess: async () => {
      alCambiar(false);
      await refrescar();
      await avisoBreve(t.atencion.derivada);
    },
    onError: (e) => void mostrarError(mensaje(e)),
  });
  const area = areas.data?.find((a) => a.id === areaId);
  const completo = areaId !== '' && nota.trim() !== '';
  return (
    <Dialogo abierto={abierto} alCambiar={alCambiar} titulo={d.titulo} descripcion={d.descripcion}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void confirmar({
            titulo: '¿Derivar la consulta al área?',
            texto: 'El área recibe la consulta y la operadora queda a la espera.',
            confirmar: t.atencion.derivar,
          }).then((ok) => ok && derivar.mutate());
        }}
      >
        <Capitulo numero={1} titulo={d.paso1}>
          <Campo etiqueta={d.area}>
            <Selector value={areaId} onChange={(e) => setAreaId(e.target.value)} required>
              <option value="" disabled>
                {d.elegirArea}
              </option>
              {areas.data?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </Selector>
          </Campo>
        </Capitulo>
        <Capitulo numero={2} titulo={d.paso2}>
          <Campo etiqueta={d.nota} ayuda={d.notaAyuda}>
            <AreaDeTexto rows={4} value={nota} onChange={(e) => setNota(e.target.value)} required />
          </Campo>
        </Capitulo>
        <Capitulo numero={3} titulo={d.paso3}>
          <div className="border border-linea px-3 py-2.5">
            <p className="sr-only">{d.asiento}</p>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-linea pb-2">
              <Folio
                numero={folioDe(consulta.id)}
                hora={fechaCorta(new Date().toISOString(), organizacion.zonaHoraria)}
              />
              <Sello chico tono="aviso">
                {t.estados.derivada}
              </Sello>
            </div>
            {completo ? (
              <dl className="grid grid-cols-[4rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]">
                <dt className="text-tinta-suave">{d.para}</dt>
                <dd className="font-medium">{area?.nombre ?? '—'}</dd>
                <dt className="text-tinta-suave">{d.nota2}</dt>
                <dd className="whitespace-pre-wrap break-words">{nota.trim()}</dd>
              </dl>
            ) : (
              <p className="text-[13px] text-tinta-suave">{d.resumenVacio}</p>
            )}
          </div>
        </Capitulo>
        <div className="flex flex-wrap justify-end gap-2">
          <Boton type="button" variante="secundario" onClick={() => alCambiar(false)}>
            {t.comun.cancelar}
          </Boton>
          <Boton type="submit" disabled={!completo} cargando={derivar.isPending}>
            <Send className="size-4" strokeWidth={1.5} aria-hidden />
            {d.enviar}
          </Boton>
        </div>
      </form>
    </Dialogo>
  );
}

export function useResolver(consulta: Consulta) {
  const refrescar = useRefrescar();
  return async () => {
    const ok = await confirmar({
      titulo: t.atencion.resolverTitulo,
      texto: t.atencion.resolverTexto,
      confirmar: t.atencion.resolver,
    });
    if (!ok) return;
    try {
      await api(`/consultas/${consulta.id}/resolver`, { cuerpo: {} });
      await refrescar();
      await avisoBreve(t.atencion.resuelta);
    } catch (e) {
      await mostrarError(mensaje(e));
    }
  };
}

// Revisión de la respuesta del área: se ajusta el texto y se envía al afiliado.
export function PanelRevision({ consulta }: { consulta: Consulta }) {
  const refrescar = useRefrescar();
  const r = t.atencion.revision;
  const [texto, setTexto] = useState(consulta.derivacion?.respuesta ?? '');
  const revisar = useMutation({
    mutationFn: (resolver: boolean) =>
      api(`/consultas/${consulta.id}/revisar`, { cuerpo: { texto, resolver } }),
    onSuccess: async () => {
      await refrescar();
      await avisoBreve(r.enviada);
    },
    onError: (e) => void mostrarError(mensaje(e)),
  });
  return (
    <section
      className="shrink-0 border-t border-linea bg-papel-2 px-4 py-3 md:px-6"
      aria-label={r.region}
    >
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Sello chico tono="info">
          {t.estados.respuesta_area}
        </Sello>
        <p className="text-[13px] font-medium">{r.titulo}</p>
      </div>
      <AreaDeTexto
        rows={3}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        aria-label={r.textoAEnviar}
      />
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <Boton
          variante="secundario"
          className="max-md:h-11"
          disabled={texto.trim() === '' || revisar.isPending}
          onClick={() =>
            void confirmar({
              titulo: '¿Enviar el mensaje al afiliado y esperar su respuesta?',
              confirmar: r.enviarYEsperar,
            }).then((ok) => ok && revisar.mutate(false))
          }
        >
          <Send className="size-4" strokeWidth={1.5} aria-hidden />
          {r.enviarYEsperar}
        </Boton>
        <Boton
          className="max-md:h-11"
          disabled={texto.trim() === '' || revisar.isPending}
          onClick={() =>
            void confirmar({
              titulo: '¿Enviar el mensaje y resolver la consulta?',
              confirmar: r.enviarYResolver,
            }).then((ok) => ok && revisar.mutate(true))
          }
        >
          <CheckCircle2 className="size-4" strokeWidth={1.5} aria-hidden />
          {r.enviarYResolver}
        </Boton>
      </div>
    </section>
  );
}
