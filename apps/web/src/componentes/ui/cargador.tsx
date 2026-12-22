/*
From Uiverse.io by PriyanshuGupta28 - https://uiverse.io/PriyanshuGupta28/calm-earwig-94
MIT License, Copyright (c) PriyanshuGupta28 (Priyanshu Gupta)
*/
import { cn } from '../../lib/clases';

/** Loader de diez barras en círculo. Toma el color del texto (`currentColor`) y mide 9 px de base. */
export function Cargador({
  className,
  etiqueta = 'Cargando',
}: {
  className?: string;
  etiqueta?: string;
}) {
  return (
    <span
      role="status"
      aria-label={etiqueta}
      className={cn('relative inline-block size-8', className)}
    >
      <span className="cargador" aria-hidden="true">
        {Array.from({ length: 10 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: las barras son fijas y no se reordenan
          <span key={i} />
        ))}
      </span>
    </span>
  );
}
