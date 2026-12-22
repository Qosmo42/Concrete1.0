import { cn } from '../../lib/clases';

// Tonos derivados del tema (marca, acento y tinta): nunca colores fijos ni de organización.
const TONOS = [
  'text-principal-texto border-principal-texto bg-principal-suave',
  'text-acento-texto border-acento-texto bg-acento-suave',
  'text-tinta border-linea bg-papel-3',
  'text-tinta-suave border-tinta-suave bg-papel-2',
] as const;

const TAMANOS = {
  sm: 'size-6 text-[10px]',
  md: 'size-8 text-xs',
  lg: 'size-10 text-sm',
} as const;

const iniciales = (nombre: string) => {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  const a = partes[0]?.[0] ?? '?';
  const b = partes.length > 1 ? (partes[partes.length - 1]?.[0] ?? '') : '';
  return (a + b).toUpperCase();
};

const tonoDe = (nombre: string) => {
  let h = 0;
  for (const c of nombre) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TONOS[h % TONOS.length] ?? TONOS[0];
};

/** Avatar rectangular con iniciales (nunca solo color) y tono estable derivado del nombre. */
export function Avatar({
  nombre,
  tamano = 'md',
  className,
}: {
  nombre: string;
  tamano?: keyof typeof TAMANOS;
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label={nombre}
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-control border font-mono font-medium tracking-wide select-none',
        TAMANOS[tamano],
        tonoDe(nombre),
        className,
      )}
    >
      <span aria-hidden>{iniciales(nombre)}</span>
    </span>
  );
}
