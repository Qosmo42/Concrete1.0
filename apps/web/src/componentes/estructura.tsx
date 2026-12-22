import { useQueryClient } from '@tanstack/react-query';
import { Navigate, Outlet, useRouterState } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { cerrarSesion, SesionProvider, useConsultaSesion, useSesion } from '../lib/sesion';
import { t } from '../textos/es-ar';
import { CajonLateral, Lateral } from './lateral';
import { type EnlaceNavegacion, useEnlaces } from './navegacion';
import { PaletaComandos } from './paleta-comandos';
import { SelectorModo } from './selector-modo';
import { Esqueleto, EstadoError } from './ui/estados';

/*
 * ── Cómo usan el shell las pantallas ─────────────────────────────────────────────────────────
 * El shell ocupa el 100% del viewport (h-dvh, sin scroll de página). `<main id="contenido">` es un
 * contenedor de consultas (`@container`) que mide el espacio REAL junto al riel.
 * Cada pantalla debe:
 *   1. Llenar la región: raíz con `h-full w-full` (sin max-w ni mx-auto) y manejar su propio
 *      scroll interno (`overflow-auto` en la columna que lo necesite; nunca en la página).
 *   2. Redistribuirse por el ancho del contenedor, no del viewport: variantes `@md:`, `@2xl:`,
 *      `@4xl:`, `@6xl:` de Tailwind (p. ej. `grid @2xl:grid-cols-2 @6xl:grid-cols-[22rem_1fr_20rem]`)
 *      o grillas fluidas `grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))]`.
 *      Los breakpoints del viewport (`md:`) solo para decidir cosas del shell.
 *   3. En móvil (<768px) no hay riel: hay una barra inferior de 56px + safe-area. Evitar scroll
 *      horizontal desde 320px y usar objetivos táctiles ≥44px.
 * El riel ocupa 64px y se abre por encima del contenido al pasar el mouse (no lo empuja).
 */

function BarraSuperior({
  enlaces,
  abrirPaleta,
}: {
  enlaces: EnlaceNavegacion[];
  abrirPaleta: () => void;
}) {
  const { organizacion } = useSesion();
  const ruta = useRouterState({ select: (e) => e.location.pathname });
  const actual = enlaces.find((e) => ruta === e.a || ruta.startsWith(`${e.a}/`));
  return (
    <div className="flex h-16 shrink-0 items-center gap-3 px-4 pt-3 @container md:px-6">
      <span className="md:hidden">
        <CajonLateral />
      </span>
      <nav aria-label={t.shell.migas} className="flex min-w-0 items-center gap-2 text-sm">
        <span className="hidden truncate text-tinta-suave lg:inline">{organizacion.nombre}</span>
        <span aria-hidden className="hidden text-tinta-suave lg:inline">
          /
        </span>
        <span className="truncate font-semibold tracking-tight text-tinta">
          {actual?.texto ?? organizacion.nombreProducto}
        </span>
      </nav>
      <SelectorModo className="order-last" />
      <button
        type="button"
        onClick={abrirPaleta}
        className="pozo ml-auto flex h-10 w-full max-w-72 items-center gap-2 px-3.5 text-sm text-tinta-suave transition-colors hover:bg-papel-2 hover:text-tinta max-md:max-w-10 max-md:justify-center max-md:px-0"
      >
        <Search className="size-4 shrink-0" strokeWidth={1.6} aria-hidden />
        <span className="max-md:sr-only">{t.shell.buscar}</span>
        <span className="kbd ml-auto max-md:hidden">{t.shell.atajoPaleta}</span>
      </button>
    </div>
  );
}

function Marco() {
  const [paleta, setPaleta] = useState(false);
  const ruta = useRouterState({ select: (e) => e.location.pathname });
  const cliente = useQueryClient();
  const enlaces = useEnlaces();
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      setPaleta((a) => !a);
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, []);
  return (
    <div className="relative grid h-dvh w-full grid-cols-1 grid-rows-1 overflow-hidden bg-papel md:grid-cols-[4rem_minmax(0,1fr)]">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-papel focus:p-2 focus:text-tinta"
      >
        {t.shell.saltar}
      </a>
      <Lateral />
      <div className="flex min-h-0 min-w-0 flex-col md:col-start-2 md:row-start-1 max-md:row-start-1">
        <BarraSuperior enlaces={enlaces} abrirPaleta={() => setPaleta(true)} />
        <main id="contenido" className="@container relative min-h-0 min-w-0 flex-1 overflow-hidden">
          <motion.div
            key={ruta.split('/')[1] ?? ''}
            className="h-full w-full"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.38, ease: [0.32, 0.72, 0, 1] }}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
      <PaletaComandos
        abierta={paleta}
        alCambiar={setPaleta}
        enlaces={enlaces}
        alCerrarSesion={() => void cerrarSesion(cliente)}
      />
    </div>
  );
}

function Cargando() {
  return (
    <div className="flex h-dvh bg-papel" aria-busy>
      <div className="hidden w-14 shrink-0 bg-principal md:block" />
      <div className="min-w-0 flex-1 space-y-6 p-6">
        <Esqueleto className="h-7 w-64" />
        <Esqueleto lineas={4} />
      </div>
    </div>
  );
}

export function Estructura() {
  const sesion = useConsultaSesion();
  if (sesion.isPending) return <Cargando />;
  if (sesion.isError)
    return (
      <div className="h-dvh bg-papel">
        <EstadoError alReintentar={() => void sesion.refetch()} />
      </div>
    );
  if (!sesion.data) return <Navigate to="/ingreso" />;
  return (
    <SesionProvider datos={sesion.data}>
      <Marco />
    </SesionProvider>
  );
}
