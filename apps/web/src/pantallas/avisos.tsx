import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Boton } from '../componentes/ui/boton';
import { Campo, Entrada, Selector } from '../componentes/ui/campos';
import { EncabezadoPanel } from '../componentes/ui/encabezado-panel';
import { Esqueleto, EstadoError, EstadoVacio } from '../componentes/ui/estados';
import { avisar } from '../componentes/ui/notificaciones';
import { Sello } from '../componentes/ui/sello';
import { confirmar } from '../lib/alertas';
import { api } from '../lib/api';
import { useEtiquetas } from '../lib/etiquetas';
import { useSesion } from '../lib/sesion';
import { fechaCorta } from '../lib/tiempo';
import { t } from '../textos/es-ar';
import { ReglaMedida } from './avisos-medida';

type Datos = {
  cupo: { mensual: number; usados: number; restante: number };
  plantillas: {
    id: string;
    nombreMeta: string;
    categoria: 'utilidad' | 'marketing';
    cuerpo: string;
  }[];
  zonas: string[];
  avisos: {
    id: string;
    titulo: string;
    estado: string;
    creadoEn: string;
    destinatarios: number;
    leidos: number;
    fallidos: number;
  }[];
};
type Previa = { total: number; conPermiso: number; sinPermiso: number; cupo: Datos['cupo'] };

const MAX_CARACTERES = 1024;
const vista = (cuerpo: string, nombre: string, valor: string) =>
  cuerpo.replace('{{1}}', nombre).replace('{{2}}', valor || '…');
const num = (n: number) => new Intl.NumberFormat('es-AR').format(n);

export function Avisos() {
  const { organizacion } = useSesion();
  const et = useEtiquetas();
  const cliente = useQueryClient();
  const datos = useQuery({ queryKey: ['avisos'], queryFn: () => api<Datos>('/avisos') });
  const [titulo, setTitulo] = useState('');
  const [plantillaId, setPlantillaId] = useState('');
  const [valor, setValor] = useState('');
  const [zona, setZona] = useState('');
  const previa = useQuery({
    queryKey: ['avisos-previa', zona],
    queryFn: () => api<Previa>(`/avisos/previa${zona ? `?zona=${encodeURIComponent(zona)}` : ''}`),
  });
  const plantilla = datos.data?.plantillas.find((p) => p.id === plantillaId);
  const enviar = useMutation({
    mutationFn: () =>
      api<{ enviados: number }>('/avisos', {
        cuerpo: { titulo, plantillaId, valor, zona: zona || undefined },
      }),
    onSuccess: async (r) => {
      await cliente.invalidateQueries({ queryKey: ['avisos'] });
      await cliente.invalidateQueries({ queryKey: ['avisos-previa'] });
      setTitulo('');
      setValor('');
      avisar.success(t.vacio.avisoEnviado, {
        description: `Aviso enviado a ${r.enviados} personas`,
      });
    },
    onError: (e) =>
      avisar.error(t.error.titulo, {
        description: e instanceof Error ? e.message : t.comun.errorGeneral,
      }),
  });

  const encabezado = (
    <div className="shrink-0 px-4 pt-6 md:px-8">
      <EncabezadoPanel titulo={t.avisos.titulo} descripcion={t.avisos.descripcion} />
    </div>
  );
  if (datos.isError)
    return (
      <div className="flex h-full w-full flex-col">
        {encabezado}
        <EstadoError alReintentar={() => void datos.refetch()} />
      </div>
    );
  if (!datos.data)
    return (
      <div className="flex h-full w-full flex-col" aria-busy>
        {encabezado}
        <div className="grid gap-8 p-4 md:px-8 @3xl:grid-cols-2">
          <Esqueleto lineas={6} />
          <Esqueleto className="h-64" />
        </div>
      </div>
    );

  const { cupo } = datos.data;
  const costoCupo = plantilla?.categoria === 'marketing' ? (previa.data?.conPermiso ?? 0) : 0;
  const excede = costoCupo > cupo.restante;
  const texto = plantilla ? vista(plantilla.cuerpo, 'Ana', valor) : '';
  const deshabilitado =
    !titulo.trim() ||
    !plantillaId ||
    !valor.trim() ||
    excede ||
    enviar.isPending ||
    !previa.data?.conPermiso;

  return (
    <div className="flex h-full w-full min-w-0 flex-col">
      {encabezado}
      <div className="min-h-0 flex-1 overflow-auto px-4 py-4 md:px-8">
        <div className="grid gap-x-10 gap-y-10 @3xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <section aria-labelledby="aviso-nuevo" className="min-w-0">
            <h2 id="aviso-nuevo" className="mb-1 text-xl font-semibold tracking-tight text-tinta">
              {t.avisos.nuevo}
            </h2>
            <div className="grid divide-y divide-linea border-y border-linea @4xl:grid-cols-2 @4xl:divide-y-0 @4xl:gap-x-8">
              <div className="py-4 @4xl:col-span-2 @4xl:border-b @4xl:border-linea">
                <Campo etiqueta={t.avisos.tituloInterno}>
                  <Entrada value={titulo} onChange={(e) => setTitulo(e.target.value)} />
                </Campo>
              </div>
              <div className="py-4">
                <Campo etiqueta={t.avisos.plantilla}>
                  <Selector value={plantillaId} onChange={(e) => setPlantillaId(e.target.value)}>
                    <option value="" disabled>
                      {t.avisos.elegirPlantilla}
                    </option>
                    {datos.data.plantillas.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombreMeta} ({p.categoria})
                      </option>
                    ))}
                  </Selector>
                </Campo>
              </div>
              <div className="py-4">
                <Campo etiqueta={t.avisos.dato}>
                  <Entrada value={valor} onChange={(e) => setValor(e.target.value)} />
                </Campo>
              </div>
              <div className="py-4 @4xl:col-span-2">
                <Campo etiqueta={`Grupo (por ${et.delegacion})`}>
                  <Selector value={zona} onChange={(e) => setZona(e.target.value)}>
                    <option value="">Todo el {et.padron}</option>
                    {datos.data.zonas.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </Selector>
                </Campo>
              </div>
            </div>
            <div className="py-4 text-[13px]" aria-live="polite">
              {previa.data ? (
                <>
                  <p className="max-w-[68ch]">
                    Recibirán el aviso{' '}
                    <strong className="font-mono">{previa.data.conPermiso}</strong> personas. Quedan
                    afuera <strong className="font-mono">{previa.data.sinPermiso}</strong> que no
                    dieron permiso para recibir avisos.
                  </p>
                  {costoCupo > 0 ? (
                    <p className="mt-1">Este aviso usa {costoCupo} del cupo mensual.</p>
                  ) : null}
                  {excede ? (
                    <p className="mt-1 font-semibold text-peligro">
                      No alcanza el cupo del mes para este grupo.
                    </p>
                  ) : null}
                </>
              ) : (
                t.avisos.calculando
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-4">
              <Boton
                disabled={deshabilitado}
                onClick={() =>
                  void confirmar({
                    titulo: `¿Enviar el aviso a ${previa.data?.conPermiso ?? 0} personas?`,
                    texto: 'Una vez enviado no se puede deshacer.',
                    confirmar: t.avisos.enviar,
                    peligrosa: true,
                  }).then((ok) => ok && enviar.mutate())
                }
                className="pointer-coarse:min-h-11"
              >
                {t.avisos.enviar}
              </Boton>
              {enviar.isPending ? (
                <p role="status" className="folio normal-case text-tinta">
                  {t.avisos.enCamino}
                </p>
              ) : null}
            </div>
          </section>

          <aside className="grid min-w-0 content-start gap-8 @3xl:sticky @3xl:top-0">
            <section aria-label="Vista previa" className="tarjeta p-5">
              <p className="mb-3 text-sm font-medium text-tinta">
                {t.avisos.prueba} · {t.avisos.comoLoVe}
              </p>
              <div className="rounded-2xl bg-sim-fondo p-4">
                <div className="ml-auto max-w-[min(100%,26rem)] rounded-2xl rounded-tr-md bg-sim-burbuja p-3 text-[14px] text-sim-texto">
                  {plantilla ? (
                    <p className="whitespace-pre-wrap break-words">{texto}</p>
                  ) : (
                    <p className="opacity-70">{t.avisos.sinPlantilla}</p>
                  )}
                  <p className="mt-2 text-right text-[11px] opacity-70">{organizacion.nombre}</p>
                </div>
              </div>
              <div className="mt-4">
                <ReglaMedida
                  valor={texto.length}
                  max={MAX_CARACTERES}
                  paso={128}
                  etiqueta={t.avisos.medida(texto.length)}
                  alerta={texto.length > MAX_CARACTERES}
                />
                <p className="folio mt-1 flex justify-between">
                  <span>{t.avisos.medida(texto.length)}</span>
                  <span>0 — {num(MAX_CARACTERES)}</span>
                </p>
              </div>
            </section>

            <section aria-labelledby="cupo-mes">
              <h2 id="cupo-mes" className="mb-3 text-lg font-semibold tracking-tight text-tinta">
                {t.avisos.cupo}
              </h2>
              <p className="font-display text-4xl tabular-nums text-principal-texto">
                {num(cupo.restante)}
              </p>
              <p className="folio mb-2 mt-1 normal-case">
                {t.avisos.cupoDisponibles(cupo.restante, cupo.mensual)} ·{' '}
                {t.avisos.cupoUsados(cupo.usados)}
              </p>
              <ReglaMedida
                valor={cupo.usados}
                max={Math.max(cupo.mensual, 1)}
                paso={Math.max(1, Math.round(Math.max(cupo.mensual, 1) / 10))}
                etiqueta={t.avisos.cupo}
                alerta={cupo.restante === 0}
              />
            </section>
          </aside>
        </div>

        <section aria-labelledby="historial" className="mt-12">
          <h2 id="historial" className="mb-3 text-lg font-semibold tracking-tight text-tinta">
            {t.avisos.historial}
          </h2>
          {datos.data.avisos.length === 0 ? (
            <EstadoVacio ilustracion="sobre" titulo={t.avisos.sinAvisos} />
          ) : (
            <ol className="tarjeta divide-y divide-linea px-4">
              {datos.data.avisos.map((a) => (
                <li
                  key={a.id}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 @3xl:grid-cols-[7.5rem_minmax(0,1fr)_auto_auto_auto_auto]"
                >
                  <span className="folio">{fechaCorta(a.creadoEn, organizacion.zonaHoraria)}</span>
                  <span className="min-w-0 break-words font-medium">{a.titulo}</span>
                  <Sello chico tono={a.estado === 'enviado' ? 'ok' : 'neutro'}>
                    {a.estado}
                  </Sello>
                  <span
                    className="folio col-span-3 normal-case text-tinta @3xl:col-span-1"
                    title={t.avisos.colEnviados}
                  >
                    {t.avisos.colEnviados} {a.destinatarios}
                  </span>
                  <span
                    className="folio col-span-3 normal-case text-tinta @3xl:col-span-1"
                    title={t.avisos.colLeidos}
                  >
                    {t.avisos.colLeidos} {a.leidos}
                  </span>
                  <span
                    className="folio col-span-3 normal-case text-tinta @3xl:col-span-1"
                    title={t.avisos.colFallidos}
                  >
                    {t.avisos.colFallidos} {a.fallidos}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
