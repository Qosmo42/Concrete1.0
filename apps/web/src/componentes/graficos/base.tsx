import { type KeyboardEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';

// ---------- Medida: los gráficos se redimensionan con su contenedor ----------
export function useAncho<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [ancho, setAncho] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setAncho(Math.floor(el.getBoundingClientRect().width));
    const obs = new ResizeObserver(([e]) => {
      if (e) setAncho(Math.floor(e.contentRect.width));
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return [ref, ancho];
}

// ---------- Estilos de serie: tinta + trama + forma + guiones (nunca solo color) ----------
export type Forma = 'circulo' | 'cuadrado' | 'triangulo' | 'rombo' | 'cruz' | 'equis';
export type TipoTrama = 'solida' | 'rayas' | 'puntos' | 'cuadricula';
export type EstiloSerie = {
  color: string;
  trama: TipoTrama;
  forma: Forma;
  guion: string | undefined;
};

const TINTA = 'var(--tinta)';
const MARCA = 'var(--color-principal-texto)';
export const ESTILOS: EstiloSerie[] = [
  { color: TINTA, trama: 'solida', forma: 'circulo', guion: undefined },
  { color: MARCA, trama: 'rayas', forma: 'cuadrado', guion: '7 3' },
  { color: TINTA, trama: 'puntos', forma: 'triangulo', guion: '1.5 3' },
  { color: MARCA, trama: 'solida', forma: 'rombo', guion: '9 3 2 3' },
  { color: TINTA, trama: 'rayas', forma: 'cruz', guion: '4 2' },
  { color: MARCA, trama: 'cuadricula', forma: 'equis', guion: '2 2' },
];
export const estilo = (i: number): EstiloSerie => ESTILOS[i % ESTILOS.length] as EstiloSerie;

export const TXT = {
  fill: 'var(--tinta-suave)',
  fontFamily: 'var(--font-mono)',
  fontSize: 11,
} as const;
export const TXT_TINTA = { ...TXT, fill: 'var(--tinta)' } as const;

export const useIdSvg = () => useId().replace(/:/g, '');

/** Definiciones <pattern> de los estilos. Referirse con `rellenoDe(id, i)`. */
export function Patrones({ id }: { id: string }) {
  return (
    <defs>
      {ESTILOS.map((e, i) =>
        e.trama === 'solida' ? null : (
          <pattern
            // biome-ignore lint/suspicious/noArrayIndexKey: lista fija
            key={i}
            id={`${id}-${i}`}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform={e.trama === 'rayas' ? 'rotate(45)' : undefined}
          >
            <rect width="6" height="6" fill="var(--papel)" />
            {e.trama === 'rayas' ? <rect width="2.4" height="6" fill={e.color} /> : null}
            {e.trama === 'puntos' ? <circle cx="3" cy="3" r="1.3" fill={e.color} /> : null}
            {e.trama === 'cuadricula' ? (
              <path d="M0 .5H6M.5 0V6" stroke={e.color} strokeWidth="1" />
            ) : null}
          </pattern>
        ),
      )}
    </defs>
  );
}
export const rellenoDe = (id: string, i: number) =>
  estilo(i).trama === 'solida' ? estilo(i).color : `url(#${id}-${i % ESTILOS.length})`;

export function Marcador({
  forma,
  x,
  y,
  r = 4,
  color,
}: {
  forma: Forma;
  x: number;
  y: number;
  r?: number;
  color: string;
}) {
  const comun = { fill: color, stroke: 'var(--papel)', strokeWidth: 1.5 } as const;
  switch (forma) {
    case 'circulo':
      return <circle cx={x} cy={y} r={r} {...comun} />;
    case 'cuadrado':
      return <rect x={x - r} y={y - r} width={r * 2} height={r * 2} {...comun} />;
    case 'triangulo':
      return (
        <polygon
          points={`${x},${y - r - 1} ${x + r + 1},${y + r} ${x - r - 1},${y + r}`}
          {...comun}
        />
      );
    case 'rombo':
      return (
        <polygon
          points={`${x},${y - r - 1} ${x + r + 1},${y} ${x},${y + r + 1} ${x - r - 1},${y}`}
          {...comun}
        />
      );
    case 'cruz':
      return (
        <path
          d={`M${x - r} ${y}H${x + r}M${x} ${y - r}V${y + r}`}
          stroke={color}
          strokeWidth="2.5"
          fill="none"
        />
      );
    case 'equis':
      return (
        <path
          d={`M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}`}
          stroke={color}
          strokeWidth="2.5"
          fill="none"
        />
      );
  }
}

// ---------- Foco y teclado: una sola parada de tab, flechas para recorrer ----------
export function useActivo(n: number, saltoVertical = 0) {
  const [activo, setActivo] = useState<number | null>(null);
  const propsTeclado = {
    tabIndex: 0,
    onFocus: (e: React.FocusEvent<SVGSVGElement>) => {
      if (e.target === e.currentTarget && e.currentTarget.matches(':focus-visible'))
        setActivo((a) => a ?? 0);
    },
    onBlur: () => setActivo(null),
    onKeyDown: (e: KeyboardEvent<SVGSVGElement>) => {
      const mover = (d: number) => {
        e.preventDefault();
        setActivo((a) => Math.min(n - 1, Math.max(0, (a ?? (d > 0 ? -1 : n)) + d)));
      };
      if (e.key === 'ArrowRight') mover(1);
      else if (e.key === 'ArrowLeft') mover(-1);
      else if (e.key === 'ArrowDown' && saltoVertical) mover(saltoVertical);
      else if (e.key === 'ArrowUp' && saltoVertical) mover(-saltoVertical);
      else if (e.key === 'Home') {
        e.preventDefault();
        setActivo(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setActivo(n - 1);
      } else if (e.key === 'Escape') setActivo(null);
    },
  };
  return { activo, setActivo, propsTeclado };
}

// ---------- Tooltip en SVG ----------
export function TooltipSvg({
  x,
  y,
  lineas,
  ancho,
  alto,
}: {
  x: number;
  y: number;
  lineas: string[];
  ancho: number;
  alto: number;
}) {
  const w = Math.max(...lineas.map((l) => l.length)) * 6.6 + 16;
  const h = lineas.length * 15 + 10;
  const px = x + 12 + w > ancho ? Math.max(0, x - 12 - w) : x + 12;
  const py = Math.min(Math.max(0, y - h / 2), Math.max(0, alto - h));
  return (
    <g pointerEvents="none" data-tooltip>
      <rect
        x={px}
        y={py}
        width={w}
        height={h}
        fill="var(--papel)"
        stroke="var(--tinta)"
        strokeWidth="1"
      />
      {lineas.map((l, i) => (
        <text
          key={l}
          x={px + 8}
          y={py + 17 + i * 15}
          style={i === 0 ? { ...TXT_TINTA, fontWeight: 600 } : TXT_TINTA}
        >
          {l}
        </text>
      ))}
    </g>
  );
}

/** Anuncia el elemento activo a lectores de pantalla (el tooltip es visual). */
export function Anuncio({ texto }: { texto: string }) {
  return (
    <span className="sr-only" aria-live="polite">
      {texto}
    </span>
  );
}

// ---------- Leyenda con muestras de trama y forma ----------
export function Leyenda({
  items,
  tipo,
}: {
  items: { nombre: string; indice: number }[];
  tipo: 'barra' | 'linea' | 'punto';
}) {
  const id = useIdSvg();
  return (
    <ul className="folio mt-2 flex flex-wrap gap-x-4 gap-y-1 text-tinta">
      {items.map((it) => {
        const e = estilo(it.indice);
        return (
          <li key={it.nombre} className="flex items-center gap-1.5">
            <svg width="22" height="14" aria-hidden="true" className="shrink-0">
              <Patrones id={id} />
              {tipo === 'barra' ? (
                <rect
                  x=".5"
                  y=".5"
                  width="21"
                  height="13"
                  fill={rellenoDe(id, it.indice)}
                  stroke={e.color}
                />
              ) : (
                <>
                  {tipo === 'linea' ? (
                    <line
                      x1="0"
                      x2="22"
                      y1="7"
                      y2="7"
                      stroke={e.color}
                      strokeWidth="2"
                      strokeDasharray={e.guion}
                    />
                  ) : null}
                  <Marcador forma={e.forma} x={11} y={7} r={4} color={e.color} />
                </>
              )}
            </svg>
            {it.nombre}
          </li>
        );
      })}
    </ul>
  );
}
