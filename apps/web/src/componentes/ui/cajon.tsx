import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Drawer } from 'vaul';

/**
 * Cajón inferior (patrón "Smooth Drawer" de Kokonut UI, MIT): se arrastra, tiene asa, puntos de
 * apertura y velo. Se usa en móvil en lugar de la hoja lateral. Colores solo con tokens.
 */
export function Cajon({
  abierto,
  alCambiar,
  titulo,
  descripcion,
  children,
}: {
  abierto: boolean;
  alCambiar: (abierto: boolean) => void;
  titulo: string;
  descripcion?: string;
  children: ReactNode;
}) {
  return (
    <Drawer.Root open={abierto} onOpenChange={alCambiar} snapPoints={[0.6, 1]} fadeFromIndex={0}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 mx-auto flex h-full max-h-[96dvh] w-full max-w-[560px] flex-col rounded-t-control border border-b-0 border-linea bg-papel-2 text-tinta outline-none">
          <div aria-hidden className="flex h-6 shrink-0 items-center justify-center">
            <span className="h-1 w-9 rounded-full bg-linea" />
          </div>
          <div className="flex shrink-0 items-start justify-between gap-4 px-5 pt-1 pb-3">
            <div className="min-w-0">
              <Drawer.Title className="text-[15px] font-semibold tracking-tight">
                {titulo}
              </Drawer.Title>
              {descripcion ? (
                <Drawer.Description className="mt-0.5 text-[13px] text-tinta-suave">
                  {descripcion}
                </Drawer.Description>
              ) : (
                <Drawer.Description className="sr-only">{titulo}</Drawer.Description>
              )}
            </div>
            <Drawer.Close
              aria-label="Cerrar"
              className="tecla grid size-9 shrink-0 place-items-center rounded-control focus-visible:outline-principal-texto"
            >
              <X className="size-4" strokeWidth={1.5} aria-hidden />
            </Drawer.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {children}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
