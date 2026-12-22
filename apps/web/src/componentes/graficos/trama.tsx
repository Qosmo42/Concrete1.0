import { useId } from 'react';

export type TipoTrama = 'solida' | 'rayas' | 'puntos';

/** Relleno de SVG: tinta lisa, rayas a 45° o puntos. Distingue series sin depender del color. */
export function useTrama(tipo: TipoTrama, color = 'var(--tinta)') {
  const id = `trama-${useId().replace(/:/g, '')}-${tipo}`;
  const defs =
    tipo === 'solida' ? null : (
      <pattern
        id={id}
        width="5"
        height="5"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        {tipo === 'rayas' ? (
          <rect width="2" height="5" fill={color} />
        ) : (
          <circle cx="2.5" cy="2.5" r="1.1" fill={color} />
        )}
      </pattern>
    );
  return { defs, relleno: tipo === 'solida' ? color : `url(#${id})` };
}

/** Muestra de la trama para leyendas (cuadrado con filete). */
export function MuestraTrama({ tipo, color }: { tipo: TipoTrama; color?: string }) {
  const { defs, relleno } = useTrama(tipo, color);
  return (
    <svg width="14" height="14" aria-hidden="true" className="shrink-0">
      <defs>{defs}</defs>
      <rect
        x=".5"
        y=".5"
        width="13"
        height="13"
        fill={relleno}
        stroke="var(--tinta)"
        strokeWidth="1"
      />
    </svg>
  );
}
