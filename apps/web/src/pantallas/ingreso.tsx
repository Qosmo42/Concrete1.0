import { construirTema } from '@plataforma/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type CSSProperties, useMemo, useState } from 'react';
import { SelectorModo } from '../componentes/selector-modo';
import { Boton } from '../componentes/ui/boton';
import { Campo, Selector } from '../componentes/ui/campos';
import { CargadorPuntos } from '../componentes/ui/cargador-puntos';
import { Ilustracion } from '../componentes/ui/ilustracion';
import { Sello } from '../componentes/ui/sello';
import { mostrarError } from '../lib/alertas';
import { api } from '../lib/api';
import { claveSesion } from '../lib/sesion';
import { modoEfectivo } from '../lib/tema';
import { t } from '../textos/es-ar';

type Org = {
  slug: string;
  nombre: string;
  colorPrincipal: string;
  colorAcento?: string;
  logoUrl: string | null;
};
type Usuario = { email: string; nombre: string; rol: string };

const DURACION_TRANSICION_MS = 2800;

export function Ingreso() {
  const navegar = useNavigate();
  const cliente = useQueryClient();
  const [slug, setSlug] = useState('');
  const [email, setEmail] = useState('');
  const [entrando, setEntrando] = useState(false);
  const orgs = useQuery({
    queryKey: ['dev-orgs'],
    queryFn: () => api<Org[]>('/dev/organizaciones'),
  });
  const usuarios = useQuery({
    queryKey: ['dev-usuarios', slug],
    queryFn: () => api<Usuario[]>(`/dev/usuarios?slug=${encodeURIComponent(slug)}`),
    enabled: slug !== '',
  });
  const org = orgs.data?.find((o) => o.slug === slug);

  // El riel se tiñe con la marca de la organización elegida, sin tocar el resto de la página.
  const tinta = useMemo(
    () =>
      org
        ? (construirTema(
            {
              colorPrincipal: org.colorPrincipal,
              colorAcento: org.colorAcento ?? org.colorPrincipal,
            },
            modoEfectivo(),
          ) as CSSProperties)
        : undefined,
    [org],
  );

  async function entrar(evento: React.FormEvent) {
    evento.preventDefault();
    try {
      await api('/dev/sesion', { cuerpo: { slug, email } });
      // Transición con el loader unos segundos antes de abrir el panel.
      setEntrando(true);
      await new Promise((r) => setTimeout(r, DURACION_TRANSICION_MS));
      await cliente.invalidateQueries({ queryKey: claveSesion });
      await navegar({ to: '/' });
    } catch (e) {
      setEntrando(false);
      await mostrarError(e instanceof Error ? e.message : t.comun.errorGeneral);
    }
  }

  return (
    <div className="grid min-h-dvh bg-papel text-tinta lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
      {/* Riel de marca */}
      <div
        style={{
          ...tinta,
          backgroundImage:
            'linear-gradient(color-mix(in oklab, var(--papel) 9%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in oklab, var(--papel) 9%, transparent) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
        }}
        className="relative flex min-h-56 flex-col justify-between overflow-hidden bg-tinta p-8 text-papel lg:min-h-dvh lg:p-14"
      >
        <p className="folio flex items-center gap-2 text-papel/70 uppercase tracking-[0.08em]">
          <span aria-hidden className="size-2.5 bg-principal" />
          {t.ingreso.registro}
        </p>
        <div
          aria-hidden
          className="pointer-events-none absolute -right-12 top-16 hidden text-papel lg:block"
        >
          <Ilustracion nombre="ficha" tamano={360} className="opacity-[0.16]" />
          <span className="ficha-barrido" />
        </div>
        <div className="relative">
          <p
            key={org?.slug ?? 'producto'}
            className="animar-asentar font-display text-[clamp(2.5rem,6.5vw,4.5rem)] font-semibold leading-[0.98] tracking-[-0.05em] text-balance"
          >
            {org?.nombre ?? t.ingreso.productoPorDefecto}
          </p>
          <p className="mt-4 hidden max-w-sm text-[15px] text-papel/70 lg:block">
            {t.ingreso.leyenda}
          </p>
        </div>
      </div>

      {/* Formulario sobre papel, sin tarjeta */}
      {entrando ? (
        <div
          style={tinta}
          className="animar-asentar fixed inset-0 z-50 flex flex-col items-center justify-center gap-14 bg-papel text-tinta"
        >
          <CargadorPuntos etiqueta={t.ingreso.ingresando} className="[--uib-size:72px]" />
          <p className="folio uppercase tracking-[0.08em]">
            {t.ingreso.ingresando} · {org?.nombre}
          </p>
        </div>
      ) : null}
      <main className="relative flex flex-col justify-center px-6 py-10 sm:px-14 lg:px-16">
        <div className="absolute top-4 right-4 sm:top-6 sm:right-8">
          <SelectorModo />
        </div>
        <form onSubmit={entrar} className="flex w-full max-w-sm flex-col gap-6">
          <header className="doble-regla pb-4">
            <Sello tono="neutro" chico className="mb-3">
              {t.ingreso.etiquetaDesarrollo}
            </Sello>
            <h1 className="font-display text-[28px] leading-tight">{t.ingreso.titulo}</h1>
          </header>
          <Campo etiqueta={t.ingreso.organizacion}>
            <Selector
              value={slug}
              onChange={(e) => {
                setSlug(e.target.value);
                setEmail('');
              }}
              required
            >
              <option value="" disabled>
                {t.ingreso.elegirOrganizacion}
              </option>
              {orgs.data?.map((o) => (
                <option key={o.slug} value={o.slug}>
                  {o.nombre}
                </option>
              ))}
            </Selector>
          </Campo>
          <Campo etiqueta={t.ingreso.usuario}>
            <Selector
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={!slug}
            >
              <option value="" disabled>
                {t.ingreso.elegirUsuario}
              </option>
              {usuarios.data?.map((u) => (
                <option key={u.email} value={u.email}>
                  {u.nombre} · {u.rol}
                </option>
              ))}
            </Selector>
          </Campo>
          <Boton
            type="submit"
            tamano="lg"
            disabled={!slug || !email}
            className="w-full bg-tinta text-papel hover:bg-tinta hover:brightness-125 disabled:border disabled:border-linea disabled:bg-papel disabled:text-tinta-suave disabled:opacity-100 disabled:brightness-100"
          >
            {t.ingreso.entrar}
          </Boton>
          <p className="text-xs text-tinta-suave">{t.ingreso.aviso}</p>
        </form>
      </main>
    </div>
  );
}
