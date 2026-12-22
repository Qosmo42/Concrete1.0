import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Hoja } from '../componentes/ui/dialogo';
import { Folio } from '../componentes/ui/folio';
import { Sello } from '../componentes/ui/sello';
import { cn } from '../lib/clases';
import { useSesion } from '../lib/sesion';
import { fechaCorta, horaCorta } from '../lib/tiempo';
import { t } from '../textos/es-ar';
import { FichaAfiliado } from './afiliados';
import { folioDe, PlazoLinea, useAhora } from './atencion-piezas';
import type { DetalleConversacion } from './tipos';

const c = t.atencion.contexto;

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="border-b border-linea px-4 py-4">
      <h2 className="folio mb-2 font-sans text-[11px] font-medium tracking-[0.06em]">{titulo}</h2>
      {children}
    </section>
  );
}

function Fila({
  etiqueta,
  valor,
  mono = false,
}: {
  etiqueta: string;
  valor: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-3 border-t border-linea py-1.5 text-[13px] first:border-t-0">
      <dt className="text-tinta-suave">{etiqueta}</dt>
      <dd className={cn('break-words text-right font-medium', mono && 'font-mono tabular-nums')}>
        {valor || '—'}
      </dd>
    </div>
  );
}

const Permiso = ({ ok, texto }: { ok: boolean; texto: string }) => (
  <li className="flex items-center justify-between gap-3 border-t border-linea py-1.5 text-[13px] first:border-t-0">
    <span className="text-tinta-suave">{texto}</span>
    <span className="inline-flex items-center gap-1.5 font-medium">
      {ok ? (
        <Check className="size-4 text-ok" strokeWidth={1.5} aria-hidden />
      ) : (
        <X className="size-4 text-tinta-suave" strokeWidth={1.5} aria-hidden />
      )}
      {ok ? c.si : c.no}
    </span>
  </li>
);

export function PanelContexto({
  detalle,
  sinEncabezado = false,
  alCerrarCompleta,
}: {
  detalle: DetalleConversacion;
  sinEncabezado?: boolean;
  /** Se llama al cerrar la ficha completa (para volver directo a la consulta). */
  alCerrarCompleta?: () => void;
}) {
  const { organizacion } = useSesion();
  const ahora = useAhora();
  const zona = organizacion.zonaHoraria;
  const etiqueta = (clave: string, defecto: string) => {
    const texto = organizacion.etiquetasUi[clave] ?? defecto;
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  };
  const a = detalle.afiliado;
  const [completa, setCompleta] = useState(false);
  return (
    <div className="min-h-full">
      {sinEncabezado ? null : (
        <div className="px-4 pt-4">
          <div className="doble-regla mb-2 pb-3">
            <p className="folio mb-1">{t.atencion.fichaTitulo}</p>
            <h2 className="font-display text-[22px] leading-tight text-tinta">
              {a ? a.nombre : etiqueta('afiliado', 'Afiliado')}
            </h2>
          </div>
        </div>
      )}

      <Seccion titulo={etiqueta('afiliado', 'Afiliado')}>
        {a ? (
          <>
            <dl>
              <Fila etiqueta={c.nombre} valor={a.nombre} />
              <Fila etiqueta={c.numero} valor={a.numero} mono />
              <Fila etiqueta={c.dni} valor={a.dni} mono />
              <Fila etiqueta={etiqueta('empleador', 'Lugar de trabajo')} valor={a.empleador} />
              <Fila etiqueta={etiqueta('delegacion', 'Delegación')} valor={a.zona} />
              <Fila etiqueta={c.estado} valor={a.estado} />
            </dl>
            <button
              type="button"
              onClick={() => setCompleta(true)}
              className="mt-3 inline-flex min-h-8 items-center text-[13px] font-medium text-principal-texto underline underline-offset-4 max-md:min-h-11"
            >
              {c.verFicha}
            </button>
            <Hoja
              abierto={completa}
              alCambiar={(abierta) => {
                setCompleta(abierta);
                if (!abierta) alCerrarCompleta?.();
              }}
              titulo={t.atencion.fichaTitulo}
              ancho="860px"
            >
              <FichaAfiliado id={a.id} />
            </Hoja>
          </>
        ) : (
          <p className="text-[13px] text-tinta-suave">{c.sinValidar}</p>
        )}
      </Seccion>

      <Seccion titulo={c.permisos}>
        <ul>
          <Permiso ok={detalle.consentimientos.atencion} texto={c.atencion} />
          <Permiso ok={detalle.consentimientos.avisos} texto={c.avisos} />
        </ul>
      </Seccion>

      <Seccion titulo={c.consultas}>
        <ul className="border-t border-linea">
          {[...detalle.consultas].reverse().map((q) => {
            const abierta = q.estado !== 'cerrada' && q.estado !== 'resuelta';
            return (
              <li key={q.id} className="border-b border-linea py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Folio numero={folioDe(q.id)} hora={horaCorta(q.creadaEn, zona)} />
                  <Sello estado={q.estado} chico />
                </div>
                <p className="mt-1.5 text-[13px] font-semibold">{q.tema ?? t.bandeja.sinTema}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  {q.prioridad === 'urgente' ? (
                    <Sello chico tono="peligro">
                      {t.prioridades.urgente}
                    </Sello>
                  ) : null}
                  {q.reabiertaVeces > 0 && abierta ? (
                    <Sello chico tono="aviso">
                      {t.bandeja.reabierta}
                    </Sello>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-tinta-suave">
                  {q.area ? c.area(q.area) : c.sinArea}
                  {q.responsable ? ` · ${c.acargo(q.responsable)}` : ''}
                </p>
                {q.plazoVenceEn && abierta ? (
                  <PlazoLinea
                    className="mt-1.5"
                    vence={q.plazoVenceEn}
                    inicio={q.creadaEn}
                    urgente={q.prioridad === 'urgente'}
                    ahora={ahora}
                  />
                ) : q.plazoVenceEn ? (
                  <p className="mt-1 font-mono text-[11px] text-tinta-suave">
                    {c.plazo}: {fechaCorta(q.plazoVenceEn, zona)}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Seccion>
    </div>
  );
}
