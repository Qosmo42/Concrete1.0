import { CANALES, type Canal } from '@plataforma/shared';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Boton } from '../componentes/ui/boton';
import { AreaDeTexto, Campo, Entrada, Selector } from '../componentes/ui/campos';
import { EncabezadoPanel } from '../componentes/ui/encabezado-panel';
import { EstadoVacio } from '../componentes/ui/estados';
import { Sello } from '../componentes/ui/sello';
import { avisoBreve, confirmar, mostrarError } from '../lib/alertas';
import { api } from '../lib/api';
import { t } from '../textos/es-ar';

type Org = { slug: string; nombre: string };
type Envio = {
  n: number;
  hora: string;
  org: string;
  canal: Canal;
  contacto: string;
  perfil: string;
  texto: string;
};

const s = t.atencion.simulador;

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
    <section className="tarjeta grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 p-5">
      <span
        aria-hidden
        className="grid size-8 place-items-center rounded-full bg-principal-suave text-sm font-semibold text-principal-texto"
      >
        {numero}
      </span>
      <div className="flex min-w-0 flex-col gap-4">
        <h2 className="text-lg font-semibold tracking-tight text-tinta">
          <span className="sr-only">{numero}. </span>
          {titulo}
        </h2>
        {children}
      </div>
    </section>
  );
}

// Herramienta de DESARROLLO: no usa ningún servicio externo.
export function Simulador() {
  const [slug, setSlug] = useState('');
  const [canal, setCanal] = useState<Canal>('whatsapp');
  const [contacto, setContacto] = useState('5493400000100');
  const [perfil, setPerfil] = useState('Persona de prueba');
  const [texto, setTexto] = useState('Hola, quería hacer una consulta');
  const [envios, setEnvios] = useState<Envio[]>([]);
  const orgs = useQuery({
    queryKey: ['dev-orgs'],
    queryFn: () => api<Org[]>('/dev/organizaciones'),
  });

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    const ok = await confirmar({
      titulo: '¿Enviar este mensaje simulado?',
      texto: 'Entra a la bandeja como si lo hubiera escrito la persona.',
      confirmar: 'Enviar',
    });
    if (!ok) return;
    try {
      await api('/dev/simulador/mensaje', {
        cuerpo: { slug, canal, idContacto: contacto, nombrePerfil: perfil || null, texto },
      });
      setEnvios((previos) => [
        {
          n: previos.length + 1,
          hora: new Intl.DateTimeFormat('es-AR', { timeStyle: 'medium' }).format(new Date()),
          org: orgs.data?.find((o) => o.slug === slug)?.nombre ?? slug,
          canal,
          contacto,
          perfil,
          texto,
        },
        ...previos,
      ]);
      await avisoBreve(t.simulador.enviado);
      setTexto('');
    } catch (e) {
      await mostrarError(e instanceof Error ? e.message : t.comun.errorGeneral);
    }
  }

  return (
    <div className="@container h-dvh w-full overflow-auto bg-papel">
      <div className="grid min-h-full grid-cols-1 @3xl:grid-cols-[minmax(24rem,36rem)_minmax(0,1fr)] @3xl:divide-x @3xl:divide-linea">
        <div className="px-4 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:px-6">
          <EncabezadoPanel
            titulo={t.simulador.titulo}
            meta={s.aviso}
            descripcion={t.simulador.descripcion}
            className="mb-5"
          />
          <form onSubmit={enviar} className="flex flex-col gap-5">
            <Capitulo numero={1} titulo={s.paso1}>
              <Campo etiqueta={s.organizacion}>
                <Selector value={slug} onChange={(e) => setSlug(e.target.value)} required>
                  <option value="" disabled>
                    {s.elegirOrg}
                  </option>
                  {orgs.data?.map((o) => (
                    <option key={o.slug} value={o.slug}>
                      {o.nombre}
                    </option>
                  ))}
                </Selector>
              </Campo>
              <Campo etiqueta={t.simulador.canal}>
                <Selector value={canal} onChange={(e) => setCanal(e.target.value as Canal)}>
                  {CANALES.map((c) => (
                    <option key={c} value={c}>
                      {t.canales[c]}
                    </option>
                  ))}
                </Selector>
              </Campo>
              <div className="grid grid-cols-1 gap-4 @md:grid-cols-2">
                <Campo etiqueta={t.simulador.contacto} ayuda={s.contactoAyuda}>
                  <Entrada
                    className="font-mono"
                    value={contacto}
                    onChange={(e) => setContacto(e.target.value)}
                    required
                  />
                </Campo>
                <Campo etiqueta={t.simulador.perfil}>
                  <Entrada value={perfil} onChange={(e) => setPerfil(e.target.value)} />
                </Campo>
              </div>
            </Capitulo>
            <Capitulo numero={2} titulo={s.paso2}>
              <Campo etiqueta={t.simulador.mensaje}>
                <AreaDeTexto
                  rows={5}
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  required
                />
              </Campo>
              <div>
                <Boton type="submit" className="max-md:h-12" disabled={!slug || !texto.trim()}>
                  {t.simulador.enviar}
                </Boton>
              </div>
            </Capitulo>
          </form>
        </div>

        <section aria-label="Registro de envíos" className="min-w-0 px-4 py-4 md:px-6">
          <EncabezadoPanel
            nivel={2}
            titulo="Registro de envíos"
            meta={`${envios.length} ${envios.length === 1 ? 'envío' : 'envíos'}`}
            className="mb-3"
          />
          {envios.length === 0 ? (
            <EstadoVacio ilustracion="sobre" titulo="Todavía no enviaste nada." />
          ) : (
            <ol className="tarjeta divide-y divide-linea px-4">
              {envios.map((e) => (
                <li key={e.n} className="animar-asentar grid gap-1 border-b border-linea py-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="folio">
                      N.º {String(e.n).padStart(4, '0')} · {e.hora}
                    </span>
                    <Sello chico tono="neutro">
                      {t.canales[e.canal]}
                    </Sello>
                    <span className="truncate text-xs text-tinta-suave">{e.org}</span>
                  </div>
                  <p className="font-mono text-[12px] text-tinta-suave">
                    {e.perfil || '—'} · {e.contacto}
                  </p>
                  <p className="whitespace-pre-wrap text-sm">{e.texto}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
