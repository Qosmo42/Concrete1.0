import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { dejarPasarAlerta } from '../../lib/alertas';
import { cn } from '../../lib/clases';
import { t } from '../../textos/es-ar';
import { Cajon } from './cajon';

type Props = {
  abierto: boolean;
  alCambiar: (abierto: boolean) => void;
  titulo: string;
  descripcion?: string;
  children: ReactNode;
};

function Cabecera({ titulo, descripcion }: { titulo: string; descripcion?: string }) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <Dialog.Title className="text-2xl font-semibold leading-tight tracking-tight text-tinta">
          {titulo}
        </Dialog.Title>
        <Dialog.Description
          className={descripcion ? 'mt-1 text-[13px] text-tinta-suave' : 'sr-only'}
        >
          {descripcion ?? titulo}
        </Dialog.Description>
      </div>
      <Dialog.Close
        aria-label={t.comun.cerrar}
        className="grid size-9 shrink-0 place-items-center rounded-control bg-papel-3 text-tinta transition-colors hover:bg-linea"
      >
        <X className="size-5" strokeWidth={1.5} aria-hidden />
      </Dialog.Close>
    </div>
  );
}

/** Diálogo centrado: papel con filete, sin radio, entra con 8px + fade (200ms). */
export function Dialogo({ abierto, alCambiar, titulo, descripcion, children }: Props) {
  return (
    <Dialog.Root open={abierto} onOpenChange={alCambiar}>
      <Dialog.Portal>
        <Dialog.Overlay className="velo fixed inset-0 z-40 bg-tinta/45" />
        <Dialog.Content
          onInteractOutside={dejarPasarAlerta}
          className={cn(
            'dialogo fixed top-1/2 left-1/2 z-50 max-h-[90vh] w-[min(32rem,92vw)] -translate-x-1/2 -translate-y-1/2 overflow-auto',
            'rounded-control border border-linea bg-papel-2 p-6 text-tinta',
          )}
        >
          <Cabecera titulo={titulo} descripcion={descripcion} />
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Hoja lateral (Sheet): entra desde la derecha. Mismas props que `Dialogo` + `ancho` opcional. */
function useMovil() {
  const [movil, setMovil] = useState(() => window.matchMedia('(max-width: 767px)').matches);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 767px)');
    const f = () => setMovil(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return movil;
}

/** Hoja lateral en escritorio; en móvil se muestra como cajón inferior arrastrable. */
export function Hoja({
  abierto,
  alCambiar,
  titulo,
  descripcion,
  children,
  ancho = '28rem',
}: Props & { ancho?: string }) {
  const movil = useMovil();
  if (movil)
    return (
      <Cajon abierto={abierto} alCambiar={alCambiar} titulo={titulo} descripcion={descripcion}>
        {children}
      </Cajon>
    );
  return (
    <Dialog.Root open={abierto} onOpenChange={alCambiar}>
      <Dialog.Portal>
        <Dialog.Overlay className="velo fixed inset-0 z-[60] bg-tinta/45" />
        <Dialog.Content
          onInteractOutside={dejarPasarAlerta}
          style={{ width: `min(${ancho}, calc(100vw - 1.5rem))` }}
          className="hoja fixed inset-y-0 right-0 z-[70] flex flex-col overflow-hidden border-l border-linea bg-papel text-tinta"
        >
          <div className="min-h-0 flex-1 overflow-auto bg-papel p-6">
            <Cabecera titulo={titulo} descripcion={descripcion} />
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
