import type { ReactNode } from 'react';
import { t } from './textos';

export type Marca = {
  nombre: string;
  nombreProducto: string;
  logoUrl: string | null;
  colorPrincipal: string;
  colorAcento: string;
};

function Logo({ marca, grande }: { marca: Marca | null; grande?: boolean }) {
  if (!marca?.logoUrl) return null;
  return (
    <img
      src={marca.logoUrl}
      alt=""
      className={`${grande ? 'size-14' : 'size-9'} shrink-0 rounded-xl border border-linea bg-papel-2 object-contain p-1`}
    />
  );
}

// Dos zonas: riel de marca (solo en pantallas anchas) y papel con el contenido.
// En el celular el riel se vuelve una franja de tinta y un encabezado con el nombre.
export function Carcasa({
  marca,
  cargando,
  children,
  pie,
}: {
  marca: Marca | null;
  cargando?: boolean;
  children: ReactNode;
  pie?: ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-papel text-tinta lg:grid lg:grid-cols-[minmax(22rem,5fr)_7fr]">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-20 focus:bg-papel focus:px-3 focus:py-2"
      >
        {t.saltar}
      </a>

      <aside className="relative hidden bg-principal text-sobre-principal lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:justify-between lg:p-12">
        <div className="flex flex-col gap-8">
          <Logo marca={marca} grande />
          {marca ? (
            <p className="text-balance break-words font-display text-5xl leading-[1.04] xl:text-[56px]">
              {marca.nombre}
            </p>
          ) : cargando ? (
            <div className="flex flex-col gap-3" aria-hidden="true">
              <div className="animar-pulso h-12 w-4/5 rounded-2xl bg-sobre-principal/25" />
              <div className="animar-pulso h-12 w-3/5 bg-sobre-principal/25" />
            </div>
          ) : null}
        </div>
        <p className="folio border-t border-sobre-principal pt-3 text-sobre-principal">
          {t.portadaMeta}
        </p>
      </aside>

      <div className="flex min-h-dvh flex-col">
        <header className="lg:hidden">
          <div className="h-1.5 bg-principal" />
          <div className="mx-5 mb-1 flex items-center gap-3 py-3">
            <Logo marca={marca} />
            {marca ? (
              <p className="min-w-0 text-balance break-words font-display text-lg leading-tight text-principal-texto">
                {marca.nombre}
              </p>
            ) : cargando ? (
              <div className="animar-pulso h-5 w-40 bg-papel-3" aria-hidden="true" />
            ) : null}
          </div>
        </header>

        <main
          id="contenido"
          className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 pb-8 pt-4 lg:justify-center lg:px-12 lg:pt-12"
        >
          {children}
        </main>

        {pie ? (
          <footer className="sticky bottom-0 z-10 border-t border-linea bg-papel pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
            <div className="mx-auto flex w-full max-w-lg gap-3 px-5 lg:px-12">{pie}</div>
          </footer>
        ) : null}
      </div>
    </div>
  );
}
