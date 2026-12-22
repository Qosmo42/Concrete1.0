import type { ReactNode } from 'react';
import { cn } from '../../lib/clases';

/**
 * Encabezado de panel: meta en mono (opcional) + título en Fraunces 22px + acciones a la derecha,
 * cerrado con doble regla que se dibuja al montar.
 */
export function EncabezadoPanel({
  titulo,
  meta,
  descripcion,
  acciones,
  nivel = 1,
  className,
}: {
  titulo: ReactNode;
  /** Línea mono sobre el título (p. ej. un `<Folio>` o un conteo). */
  meta?: ReactNode;
  descripcion?: ReactNode;
  acciones?: ReactNode;
  nivel?: 1 | 2 | 3;
  className?: string;
}) {
  const Titulo = `h${nivel}` as const;
  const subtitulo = meta ?? descripcion;
  return (
    <header
      className={cn(
        'mb-4 flex min-h-[4.25rem] flex-wrap items-start justify-between gap-x-4 gap-y-3',
        className,
      )}
    >
      <div className="min-w-0">
        <Titulo
          className={cn(
            'font-semibold tracking-tight text-tinta',
            nivel === 1 ? 'text-3xl leading-9' : 'text-2xl leading-8',
          )}
        >
          {titulo}
        </Titulo>
        {subtitulo ? <p className="mt-1 text-sm text-tinta-suave">{subtitulo}</p> : null}
        {meta && descripcion ? <p className="text-sm text-tinta-suave">{descripcion}</p> : null}
      </div>
      {acciones ? <div className="flex flex-wrap items-center gap-2">{acciones}</div> : null}
    </header>
  );
}
