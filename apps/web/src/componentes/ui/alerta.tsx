import { ChevronDown, CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { cn } from '../../lib/clases';

type Tono = 'peligro' | 'aviso' | 'ok' | 'info';
const ICONO = { peligro: CircleAlert, aviso: TriangleAlert, ok: CircleCheck, info: Info } as const;
const FONDO: Record<Tono, string> = {
  peligro: 'bg-peligro',
  aviso: 'bg-aviso',
  ok: 'bg-ok',
  info: 'bg-info',
};

/**
 * Alerta en línea (patrón "Inline Alert" de Kokonut UI, MIT): ícono de tono, título, mensaje,
 * detalle plegable y acciones. Siempre con ícono y texto: nunca solo color.
 */
export function Alerta({
  tono = 'info',
  titulo,
  mensaje,
  detalle,
  acciones,
  className,
}: {
  tono?: Tono;
  titulo: string;
  mensaje?: string;
  detalle?: ReactNode;
  acciones?: ReactNode;
  className?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const Icono = ICONO[tono];
  return (
    <MotionConfig reducedMotion="user">
      <div
        role={tono === 'peligro' ? 'alert' : 'status'}
        className={cn('tarjeta w-full overflow-hidden', className)}
      >
        <div className="flex items-start gap-3 p-3">
          <span
            className={cn(
              'mt-0.5 grid size-7 shrink-0 place-items-center rounded-control text-papel',
              FONDO[tono],
            )}
          >
            <Icono className="size-4" strokeWidth={2} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-tinta">{titulo}</p>
            {mensaje ? <p className="mt-0.5 text-xs text-tinta-suave">{mensaje}</p> : null}
            {acciones ? <div className="mt-2 flex flex-wrap gap-2">{acciones}</div> : null}
          </div>
          {detalle ? (
            <button
              type="button"
              aria-expanded={abierto}
              aria-label="Ver detalle"
              onClick={() => setAbierto((a) => !a)}
              className="grid size-7 shrink-0 place-items-center rounded-control text-tinta-suave hover:bg-papel-3 hover:text-tinta"
            >
              <ChevronDown
                className={cn('size-4 transition-transform', abierto && 'rotate-180')}
                aria-hidden
              />
            </button>
          ) : null}
        </div>
        <AnimatePresence initial={false}>
          {abierto && detalle ? (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className="overflow-hidden border-t border-linea"
            >
              <div className="p-3 text-xs text-tinta-suave">{detalle}</div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
