import type { ReactNode } from 'react';
import { cn } from '../../lib/clases';

export const ILUSTRACIONES = [
  'sobre',
  'ficha',
  'reloj',
  'regla',
  'sello',
  'area',
  'buscar',
] as const;
export type NombreIlustracion = (typeof ILUSTRACIONES)[number];

// Trazo 1.5px en currentColor, terminaciones cuadradas y un único relleno papel-3.
const R = 'var(--papel-3)';

const DIBUJOS: Record<NombreIlustracion, ReactNode> = {
  sobre: (
    <>
      <rect x="12" y="24" width="72" height="50" fill={R} />
      <path d="M12 24l36 28 36-28" />
      <path d="M12 74l26-24M84 74L58 50" />
      <path d="M62 14h22M70 8h14" opacity=".6" />
    </>
  ),
  ficha: (
    <>
      <rect x="18" y="12" width="60" height="72" fill={R} />
      <path d="M30 30h36M30 42h36M30 54h22" />
      <path d="M30 66h14" />
      <path d="M62 66l4 4 8-9" />
      <path d="M18 12h60M24 8h48" opacity=".6" />
    </>
  ),
  reloj: (
    <>
      <circle cx="48" cy="50" r="32" fill={R} />
      <path d="M48 26v24l16 10" />
      <path d="M48 18v4M48 78v4M16 50h4M76 50h4" />
      <path d="M36 12h24" />
    </>
  ),
  regla: (
    <>
      <rect x="8" y="34" width="80" height="28" fill={R} />
      <path d="M18 34v12M30 34v8M42 34v12M54 34v8M66 34v12M78 34v8" />
      <path d="M8 74h80M56 20v10" />
      <path d="M52 20h8" />
    </>
  ),
  sello: (
    <>
      <path d="M14 34h60l8 8v30H14z" fill={R} />
      <path d="M24 46h44M24 56h32M24 66h38" />
      <path d="M54 14h24v14H54z" />
      <path d="M60 20h12" />
    </>
  ),
  area: (
    <>
      <rect x="10" y="40" width="30" height="36" fill={R} />
      <rect x="56" y="22" width="30" height="54" />
      <path d="M18 50h14M18 60h14M64 32h14M64 42h14M64 52h14M64 62h14" />
      <path d="M40 58h16M52 54l4 4-4 4" />
      <path d="M6 82h84" />
    </>
  ),
  buscar: (
    <>
      <circle cx="40" cy="42" r="22" fill={R} />
      <path d="M56 58l24 24" />
      <path d="M30 42h20M30 50h12" />
      <path d="M72 18h12M78 12v12" opacity=".6" />
    </>
  ),
};

/** Ilustración propia de línea (1.5px, currentColor, un solo relleno papel-3). Decorativa por defecto. */
export function Ilustracion({
  nombre,
  tamano = 96,
  titulo,
  className,
}: {
  nombre: NombreIlustracion;
  tamano?: number;
  /** Si se pasa, la ilustración deja de ser decorativa y se anuncia con este texto. */
  titulo?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 96 96"
      width={tamano}
      height={tamano}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
      strokeLinejoin="miter"
      role={titulo ? 'img' : undefined}
      aria-label={titulo}
      aria-hidden={titulo ? undefined : true}
      className={cn('shrink-0', className)}
    >
      {DIBUJOS[nombre]}
    </svg>
  );
}
