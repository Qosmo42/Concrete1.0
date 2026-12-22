import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../../lib/clases';

// Principal y acento llevan esquina cortada; con foco se quita el recorte para que el
// contorno de 2px se vea entero.
const CORTADA = '';

const variantes = cva(
  'inline-flex shrink-0 select-none items-center justify-center gap-2 rounded-control font-medium tracking-[-0.005em] whitespace-nowrap transition-[background-color,color,transform] duration-100 disabled:cursor-not-allowed disabled:opacity-75 disabled:active:translate-y-0 aria-busy:cursor-progress',
  {
    variants: {
      variante: {
        principal: `${CORTADA} tecla-marca font-semibold`,
        acento: `${CORTADA} tecla-marca font-semibold`,
        secundario: 'tecla',
        fantasma: 'bg-transparent text-tinta hover:bg-papel-3',
        peligro: `${CORTADA} bg-peligro text-papel hover:opacity-90`,
      },
      tamano: {
        sm: 'h-9 px-3 text-[13px]',
        md: 'h-10 px-4 text-sm',
        lg: 'h-12 px-6 text-base',
      },
      soloIcono: { true: 'px-0', false: '' },
    },
    compoundVariants: [
      { soloIcono: true, tamano: 'sm', className: 'w-8' },
      { soloIcono: true, tamano: 'md', className: 'w-10' },
      { soloIcono: true, tamano: 'lg', className: 'w-12' },
    ],
    defaultVariants: { variante: 'principal', tamano: 'md', soloIcono: false },
  },
);

export type PropsBoton = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof variantes> & {
    /** Renderiza el hijo (p. ej. un Link) con los estilos del botón. */
    comoHijo?: boolean;
    /** Muestra un indicador en línea, deshabilita el botón y marca aria-busy. */
    cargando?: boolean;
  };

/**
 * Botón del sistema. Variantes: principal (esquina cortada), acento, secundario (filete),
 * fantasma, peligro. Tamaños sm 32 / md 40 / lg 48. `soloIcono` lo vuelve cuadrado:
 * en ese caso hay que pasar `aria-label`.
 */
export function Boton({
  className,
  variante,
  tamano,
  soloIcono,
  comoHijo,
  cargando,
  children,
  disabled,
  ...props
}: PropsBoton) {
  const clases = cn(variantes({ variante, tamano, soloIcono: soloIcono === true }), className);
  if (comoHijo)
    return (
      <Slot className={clases} {...props}>
        {children}
      </Slot>
    );
  return (
    <button
      className={clases}
      disabled={disabled || cargando}
      aria-busy={cargando || undefined}
      {...props}
    >
      {cargando ? <Loader2 className="size-4 animate-spin" strokeWidth={1.5} aria-hidden /> : null}
      {children}
    </button>
  );
}
