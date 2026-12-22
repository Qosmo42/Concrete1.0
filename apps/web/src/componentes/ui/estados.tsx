import type { ReactNode } from 'react';
import { cn } from '../../lib/clases';
import { t } from '../../textos/es-ar';
import { Alerta } from './alerta';
import { Boton } from './boton';
import { Ilustracion, type NombreIlustracion } from './ilustracion';

/** Estado vacío: ilustración de línea + frase + acción opcional. */
export function EstadoVacio({
  ilustracion = 'sobre',
  titulo,
  descripcion,
  accion,
  className,
}: {
  ilustracion?: NombreIlustracion;
  titulo: string;
  descripcion?: string;
  accion?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'animar-asentar flex h-full min-h-56 w-full flex-col items-center justify-center gap-3 px-6 py-12 text-center',
        className,
      )}
    >
      <div aria-hidden className="relative mb-2 h-24 w-40">
        <span className="tarjeta absolute inset-x-6 top-0 h-16 opacity-40" />
        <span className="tarjeta absolute inset-x-3 top-2 h-16 opacity-70" />
        <span className="tarjeta absolute inset-x-0 top-4 grid h-16 place-items-center">
          <Ilustracion nombre={ilustracion} className="size-9 text-tinta-suave" />
        </span>
      </div>
      <p className="text-[15px] font-semibold leading-snug text-tinta">{titulo}</p>
      {descripcion ? <p className="max-w-sm text-[13px] text-tinta-suave">{descripcion}</p> : null}
      {accion ? <div className="mt-1">{accion}</div> : null}
    </div>
  );
}

/** Estado de error: alerta en línea con causa en lenguaje claro y Reintentar. */
export function EstadoError({
  causa = t.error.descripcion,
  alReintentar,
  titulo = t.error.titulo,
  className,
}: {
  causa?: string;
  alReintentar?: () => void;
  titulo?: string;
  className?: string;
}) {
  return (
    <div className={cn('flex w-full items-center justify-center px-4 py-10', className)}>
      <Alerta
        tono="peligro"
        titulo={titulo}
        mensaje={causa}
        className="max-w-md"
        acciones={
          alReintentar ? (
            <Boton variante="secundario" tamano="sm" onClick={alReintentar}>
              {t.comun.reintentar}
            </Boton>
          ) : null
        }
      />
    </div>
  );
}

/**
 * Esqueleto: bloque plano en papel-3 con pulso de opacidad (sin brillo ni degradé).
 * Darle la forma real con `className` (alto, ancho). `lineas` apila varias líneas de texto.
 */
export function Esqueleto({ className, lineas }: { className?: string; lineas?: number }) {
  if (lineas && lineas > 1) {
    return (
      <div className="flex flex-col gap-2" aria-hidden>
        {Array.from({ length: lineas }, (_, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: líneas decorativas
            key={i}
            className={cn(
              'animar-pulso h-3.5 bg-papel-3',
              i === lineas - 1 ? 'w-2/3' : 'w-full',
              className,
            )}
          />
        ))}
      </div>
    );
  }
  return <div aria-hidden className={cn('animar-pulso h-4 bg-papel-3', className)} />;
}
