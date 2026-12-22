/*
From Uiverse.io by dovatgabriel - https://uiverse.io/dovatgabriel/unlucky-stingray-83
MIT License, Copyright (c) dovatgabriel (Gabriel)
*/
import { cn } from '../../lib/clases';

/** Loader de cuatro puntos que saltan en onda. Toma el color del texto (`currentColor`). */
export function CargadorPuntos({
  className,
  etiqueta = 'Cargando',
}: {
  className?: string;
  etiqueta?: string;
}) {
  return (
    <span role="status" aria-label={etiqueta} className={cn('onda-puntos', className)}>
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <span aria-hidden="true" />
    </span>
  );
}
