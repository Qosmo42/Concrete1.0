import { cn } from '../../lib/clases';

/** Folio de una consulta: `N.º 0142 · 14:32`. La hora ya viene formateada en la zona de la organización. */
export function Folio({
  numero,
  hora,
  className,
}: {
  numero: number | string;
  hora?: string;
  className?: string;
}) {
  const n = typeof numero === 'number' ? String(numero).padStart(4, '0') : numero;
  return (
    <span className={cn('folio', className)}>
      N.º {n}
      {hora ? ` · ${hora}` : ''}
    </span>
  );
}
