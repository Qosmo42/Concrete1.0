import type { ReactNode } from 'react';
import { cn } from '../../lib/clases';

/**
 * Pista (tooltip) de CSS para controles de solo ícono. Aparece con hover (250ms) o foco por teclado.
 * El control hijo debe tener su propio `aria-label`; la pista es solo ayuda visual (aria-hidden).
 */
export function Pista({
  texto,
  atajo,
  lado = 'derecha',
  children,
  className,
}: {
  texto: string;
  atajo?: string;
  lado?: 'derecha' | 'arriba';
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn('con-pista relative inline-flex', className)}>
      {children}
      <span
        aria-hidden
        className={cn(
          'pista absolute z-50 flex items-center gap-2 whitespace-nowrap border border-linea bg-papel px-2 py-1 text-xs font-medium text-tinta shadow-canto',
          lado === 'derecha'
            ? 'top-1/2 left-full ml-3 -translate-y-1/2'
            : 'bottom-full left-1/2 mb-2 -translate-x-1/2',
        )}
      >
        {texto}
        {atajo ? <span className="kbd">{atajo}</span> : null}
      </span>
    </span>
  );
}
