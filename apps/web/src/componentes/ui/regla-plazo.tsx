import { Moon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '../../lib/clases';
import { duracionCorta } from '../../lib/tiempo';
import { t } from '../../textos/es-ar';

type Instante = Date | string | number;
const HORA = 3_600_000;
const aMs = (v: Instante) => (v instanceof Date ? v.getTime() : new Date(v).getTime());

/**
 * Regla de plazo (firma visual): una regla con una marca por hora hábil y un cursor.
 * No es una barra de progreso: la última hora se dibuja en color de peligro y el texto lo dice
 * ("vence en 40 min" / "Vencida hace 2 h"). Plazo urgente fuera de horario: marca de luna.
 *
 * @param inicio Cuándo empezó a correr el plazo.
 * @param vence Cuándo vence.
 * @param ahora Instante de referencia. Si falta, usa el reloj y se actualiza cada 30 s.
 * @param horasHabilesTotales Cantidad de marcas. Si falta se deduce de `vence - inicio` (máx. 48).
 * @param urgente Regla doble y rótulo "Urgente".
 * @param fueraDeHorario Vence fuera del horario de atención: muestra la luna.
 * @param compacta Sin texto (para filas densas); el texto queda en `aria-label`.
 */
export type PropsReglaPlazo = {
  inicio: Instante;
  vence: Instante;
  ahora?: Instante;
  horasHabilesTotales?: number;
  urgente?: boolean;
  fueraDeHorario?: boolean;
  compacta?: boolean;
  className?: string;
};

export function ReglaPlazo({
  inicio,
  vence,
  ahora,
  horasHabilesTotales,
  urgente = false,
  fueraDeHorario = false,
  compacta = false,
  className,
}: PropsReglaPlazo) {
  const [reloj, setReloj] = useState(() => Date.now());
  useEffect(() => {
    if (ahora !== undefined) return;
    const id = setInterval(() => setReloj(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [ahora]);

  const ini = aMs(inicio);
  const fin = aMs(vence);
  const ref = ahora === undefined ? reloj : aMs(ahora);
  const total = Math.max(fin - ini, 1);
  const pct = Math.min(1, Math.max(0, (ref - ini) / total));
  const restante = fin - ref;
  const vencida = restante <= 0;
  const ultimaHora = !vencida && restante <= HORA;
  const marcas = Math.max(
    1,
    Math.min(48, Math.round(horasHabilesTotales ?? Math.max(1, total / HORA))),
  );
  const inicioPeligro = Math.max(0, 1 - HORA / total);

  const texto = vencida
    ? restante > -60_000
      ? t.plazo.venceHoy
      : t.plazo.vencidaHace(duracionCorta(-restante))
    : t.plazo.venceEn(duracionCorta(restante));
  const peligro = vencida || ultimaHora;
  const etiqueta = [
    urgente ? t.plazo.urgente : null,
    texto,
    fueraDeHorario ? t.plazo.fueraDeHorario : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      role="img"
      aria-label={t.plazo.etiqueta(etiqueta)}
      className={cn('flex min-w-0 flex-col gap-1', className)}
    >
      <div className={cn('relative w-full', compacta ? 'h-3' : 'h-4')} aria-hidden>
        {/* regla base: doble si es urgente */}
        <div className="absolute inset-x-0 bottom-0 h-px bg-tinta-suave" />
        {urgente ? <div className="absolute inset-x-0 bottom-[3px] h-px bg-tinta-suave" /> : null}
        {/* tramo de la última hora */}
        <div
          className="absolute bottom-0 h-[3px] bg-peligro"
          style={{ left: `${inicioPeligro * 100}%`, right: 0 }}
        />
        {/* tramo recorrido */}
        <div
          className={cn('absolute bottom-0 left-0 h-[3px]', peligro ? 'bg-peligro' : 'bg-tinta')}
          style={{ width: `${pct * 100}%` }}
        />
        {/* marcas por hora hábil */}
        {Array.from({ length: marcas + 1 }, (_, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: marcas estáticas ordenadas
            key={i}
            className={cn(
              'absolute bottom-0 w-px -translate-x-1/2 bg-tinta-suave',
              i % 4 === 0 ? 'h-2.5' : 'h-1.5',
            )}
            style={{ left: `${(i / marcas) * 100}%` }}
          />
        ))}
        {/* cursor */}
        <span
          className={cn(
            'absolute -bottom-px h-full w-0.5 -translate-x-1/2',
            peligro ? 'bg-peligro' : 'bg-tinta',
          )}
          style={{ left: `${pct * 100}%` }}
        />
      </div>
      {compacta ? null : (
        <p
          className={cn(
            'flex items-center gap-1.5 font-mono text-[11px] tracking-wide',
            peligro ? 'font-medium text-peligro' : 'text-tinta-suave',
          )}
        >
          {urgente ? <span className="uppercase">{t.plazo.urgente} ·</span> : null}
          {texto}
          {urgente && fueraDeHorario ? (
            <Moon className="size-3.5" strokeWidth={1.5} aria-label={t.plazo.fueraDeHorario} />
          ) : null}
        </p>
      )}
    </div>
  );
}
