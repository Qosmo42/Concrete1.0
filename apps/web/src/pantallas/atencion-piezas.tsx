import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ReglaPlazo } from '../componentes/ui/regla-plazo';
import { cn } from '../lib/clases';
import { duracionCorta } from '../lib/tiempo';
import { t } from '../textos/es-ar';

const HORA = 3_600_000;

/** Número de folio para mostrar, derivado del id de la consulta (estable, 4 dígitos). */
export function folioDe(consultaId: string): number {
  const n = Number.parseInt(consultaId.replace(/-/g, '').slice(-8), 16);
  return Number.isNaN(n) ? 0 : n % 10_000;
}

/** Reloj que se actualiza cada minuto, para plazos y ventanas. */
export function useAhora(intervaloMs = 60_000): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), intervaloMs);
    return () => clearInterval(id);
  }, [intervaloMs]);
  return ahora;
}

/**
 * Indica si el contenedor (no el viewport) alcanza el ancho mínimo dado. Solo cambia el estado al
 * cruzar el umbral, así la pantalla no se vuelve a dibujar en cada paso de la animación de la barra.
 */
export function useAnchoContenedor(minimo: number): [RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [alcanza, setAlcanza] = useState(() => window.innerWidth >= minimo);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setAlcanza(el.getBoundingClientRect().width >= minimo);
    const obs = new ResizeObserver(([e]) => {
      if (e) setAlcanza(e.contentRect.width >= minimo);
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [minimo]);
  return [ref, alcanza];
}

/**
 * Regla de plazo compacta con su texto en mono ("vence en 40 min" / "Vencida hace 2 h").
 * Sin fecha de inicio conocida, la regla muestra las últimas 8 horas antes del vencimiento.
 */
export function PlazoLinea({
  vence,
  inicio,
  urgente = false,
  ahora,
  className,
}: {
  vence: string;
  inicio?: string;
  urgente?: boolean;
  ahora: number;
  className?: string;
}) {
  const fin = new Date(vence).getTime();
  const desde = inicio ?? new Date(fin - 8 * HORA).toISOString();
  const restante = fin - ahora;
  const vencida = restante <= 0;
  const peligro = vencida || restante <= HORA;
  const texto = vencida
    ? restante > -60_000
      ? t.plazo.venceHoy
      : t.plazo.vencidaHace(duracionCorta(-restante))
    : t.plazo.venceEn(duracionCorta(restante));
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      <ReglaPlazo
        inicio={desde}
        vence={vence}
        ahora={ahora}
        urgente={urgente}
        compacta
        className="w-16 shrink-0"
      />
      <span
        className={cn(
          'truncate font-mono text-[11px] tabular-nums',
          peligro ? 'font-medium text-peligro' : 'text-tinta-suave',
        )}
      >
        {texto}
      </span>
    </span>
  );
}
