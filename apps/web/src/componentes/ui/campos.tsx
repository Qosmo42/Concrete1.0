import * as Conmutador from '@radix-ui/react-switch';
import { type ComponentProps, type ReactNode, useId } from 'react';
import { cn } from '../../lib/clases';

// Filete completo en tinta suave; el inferior más firme, como un renglón de formulario en papel.
const base =
  'pozo w-full px-3 text-sm text-tinta placeholder:text-tinta-suave transition-shadow focus-visible:border-principal focus-visible:outline-none disabled:opacity-60 aria-[invalid=true]:border-peligro';

export const Entrada = ({ className, ...p }: ComponentProps<'input'>) => (
  <input className={cn(base, 'h-10', className)} {...p} />
);
export const AreaDeTexto = ({ className, ...p }: ComponentProps<'textarea'>) => (
  <textarea className={cn(base, 'py-2 leading-relaxed', className)} {...p} />
);
export const Selector = ({ className, ...p }: ComponentProps<'select'>) => (
  <select className={cn(base, 'selector h-10', className)} {...p} />
);

/** Casilla cuadrada del sistema. Pasar un `<label>` alrededor o `aria-label`. */
export const Casilla = ({ className, ...p }: Omit<ComponentProps<'input'>, 'type'>) => (
  <input type="checkbox" className={cn('casilla', className)} {...p} />
);

/** Interruptor (Radix Switch) en píldora; el pulgar cambia de lado, no solo de color. */
export function Interruptor({ className, ...p }: ComponentProps<typeof Conmutador.Root>) {
  return (
    <Conmutador.Root
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-papel-3 p-0.5 shadow-[inset_0_0_0_1px_var(--linea)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-principal-texto data-[state=checked]:bg-principal data-[state=checked]:shadow-none disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...p}
    >
      <Conmutador.Thumb className="block size-5 rounded-full bg-white shadow-sm transition-transform duration-200 data-[state=checked]:translate-x-5" />
    </Conmutador.Root>
  );
}

/** Campo con etiqueta arriba. El control llega como hijo (queda envuelto por el `<label>`). */
export function Campo({
  etiqueta,
  children,
  ayuda,
  error,
  className,
}: {
  etiqueta: string;
  children: ReactNode;
  ayuda?: string;
  error?: string;
  className?: string;
}) {
  const id = useId();
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: el control llega como hijo
    <label className={cn('flex flex-col gap-1.5 text-[13px] font-medium text-tinta', className)}>
      {etiqueta}
      {children}
      {ayuda ? (
        <span id={`${id}-ayuda`} className="text-xs font-normal text-tinta-suave">
          {ayuda}
        </span>
      ) : null}
      {error ? (
        <span role="alert" className="text-xs font-medium text-peligro">
          {error}
        </span>
      ) : null}
    </label>
  );
}
