import { useQueryClient } from '@tanstack/react-query';
import { Link, useRouterState } from '@tanstack/react-router';
import { LogOut, Menu } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Drawer } from 'vaul';
import { cn } from '../lib/clases';
import { cerrarSesion, useSesion } from '../lib/sesion';
import { t } from '../textos/es-ar';
import { useEnlaces } from './navegacion';
import { Avatar } from './ui/avatar';

/*
 * Barra lateral: riel de íconos que se abre sola al pasar el mouse o al enfocar con el teclado
 * (patrón "animated sidebar"). Los textos siempre están en el DOM —así el nombre accesible no
 * cambia— y solo se muestran con la barra abierta. Se abre por encima del contenido: no lo empuja.
 * En pantallas angostas es un cajón (vaul) que se abre desde el botón de menú.
 */

const ROLES: Record<string, string> = {
  admin: 'Administración',
  operadora: 'Operadora',
  suplente: 'Suplente',
  area: 'Área',
  comision: 'Comisión',
};

/** Texto que aparece al abrir el riel. */
const texto =
  'truncate whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover/riel:opacity-100 group-hover/riel:delay-100 group-has-[:focus-visible]/riel:opacity-100 group-has-[:focus-visible]/riel:delay-100';
/** En el cajón, siempre visible. */
const textoFijo = 'truncate whitespace-nowrap';

function Marca({ abierto }: { abierto?: boolean }) {
  const { organizacion } = useSesion();
  return (
    <div className="flex h-14 shrink-0 items-center gap-3 border-b border-linea px-3">
      <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-control bg-principal text-sm font-semibold text-sobre-principal">
        {organizacion.logoUrl ? (
          <img src={organizacion.logoUrl} alt="" className="size-10 bg-papel object-contain p-1" />
        ) : (
          <span aria-hidden>{organizacion.nombre.trim().charAt(0).toUpperCase()}</span>
        )}
      </span>
      <span
        className={cn('text-[15px] font-semibold tracking-tight', abierto ? textoFijo : texto)}
        title={organizacion.nombreProducto}
      >
        {organizacion.nombreProducto}
      </span>
    </div>
  );
}

function Lista({ abierto, alNavegar }: { abierto?: boolean; alNavegar?: () => void }) {
  const enlaces = useEnlaces();
  const ruta = useRouterState({ select: (e) => e.location.pathname });
  return (
    <nav aria-label={t.shell.navegacionPrincipal} className="flex flex-col gap-1 px-3 py-3">
      {enlaces.map((e) => {
        const activo = ruta === e.a || ruta.startsWith(`${e.a}/`);
        return (
          <Link
            key={e.a}
            to={e.a}
            onClick={alNavegar}
            aria-current={activo ? 'page' : undefined}
            className={cn(
              'relative flex h-10 items-center gap-3 rounded-control px-[11px] text-sm transition-colors focus-visible:outline-principal-texto',
              activo
                ? 'bg-papel-3 font-medium text-tinta'
                : 'text-tinta-suave hover:bg-papel-3 hover:text-tinta',
            )}
          >
            {activo ? (
              <span
                aria-hidden
                className="absolute top-1.5 bottom-1.5 -left-3 w-[3px] bg-principal"
              />
            ) : null}
            <e.icono
              className={cn('size-[18px] shrink-0', activo && 'text-principal-texto')}
              strokeWidth={1.6}
              aria-hidden
            />
            <span className={abierto ? textoFijo : texto}>{e.texto}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function Pie({ abierto }: { abierto?: boolean }) {
  const { usuario } = useSesion();
  const cliente = useQueryClient();
  return (
    <div className="shrink-0 border-t border-linea p-3">
      <div className="flex items-center gap-3 px-[3px]">
        <Avatar nombre={usuario.nombre} />
        <div className={cn('min-w-0 flex-1 leading-tight', abierto ? '' : texto)}>
          <p className="truncate text-[13px] font-medium" title={usuario.nombre}>
            {usuario.nombre}
          </p>
          <p className="truncate font-mono text-[10.5px] tracking-[0.06em] text-tinta-suave uppercase">
            {ROLES[usuario.rol] ?? usuario.rol}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => void cerrarSesion(cliente)}
        aria-label={t.menu.salir}
        className="mt-2 flex h-9 w-full items-center gap-3 rounded-control px-[11px] text-sm text-tinta-suave transition-colors hover:bg-papel-3 hover:text-tinta focus-visible:outline-principal-texto"
      >
        <LogOut className="size-[18px] shrink-0" strokeWidth={1.6} aria-hidden />
        <span className={abierto ? textoFijo : texto}>{t.menu.salir}</span>
      </button>
    </div>
  );
}

/** Riel de escritorio. Ocupa 64 px en la grilla; al abrirse se superpone al contenido. */
export function Lateral() {
  const { organizacion } = useSesion();
  return (
    <aside
      id="riel"
      aria-label={organizacion.nombre}
      className="group/riel relative z-30 hidden w-16 shrink-0 md:block"
    >
      <div className="absolute inset-y-0 left-0 flex w-16 flex-col overflow-hidden border-r border-linea bg-papel transition-[width,box-shadow] duration-[280ms] ease-[cubic-bezier(0.32,0.72,0,1)] group-has-[:focus-visible]/riel:w-[248px] group-has-[:focus-visible]/riel:shadow-[8px_0_0_0_color-mix(in_oklab,var(--tinta)_6%,transparent)] group-hover/riel:w-[248px] group-hover/riel:shadow-[8px_0_0_0_color-mix(in_oklab,var(--tinta)_6%,transparent)]">
        <Marca />
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          <Lista />
        </div>
        <Pie />
      </div>
    </aside>
  );
}

/** Botón de menú + cajón para pantallas angostas. */
export function CajonLateral() {
  const [abierto, setAbierto] = useState(false);
  const { organizacion } = useSesion();
  useEffect(() => {
    const f = () => setAbierto(false);
    window.addEventListener('popstate', f);
    return () => window.removeEventListener('popstate', f);
  }, []);
  return (
    <Drawer.Root open={abierto} onOpenChange={setAbierto} direction="left">
      <Drawer.Trigger
        aria-label="Abrir menú"
        className="pozo grid size-10 shrink-0 place-items-center text-tinta transition-colors hover:bg-papel-2 focus-visible:outline-principal-texto"
      >
        <Menu className="size-5" strokeWidth={1.6} aria-hidden />
      </Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <Drawer.Content className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-linea bg-papel text-tinta outline-none">
          <Drawer.Title className="sr-only">{organizacion.nombre}</Drawer.Title>
          <Drawer.Description className="sr-only">{t.shell.navegacionPrincipal}</Drawer.Description>
          <Marca abierto />
          <div className="min-h-0 flex-1 overflow-y-auto">
            <Lista abierto alNavegar={() => setAbierto(false)} />
          </div>
          <Pie abierto />
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
