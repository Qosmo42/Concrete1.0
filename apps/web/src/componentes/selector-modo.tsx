import { Moon, Sun } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { cn } from '../lib/clases';
import { cambiarPreferencia, leerPreferencia, type PreferenciaModo } from '../lib/tema';
import { t } from '../textos/es-ar';

const OPCIONES = [
  { valor: 'claro', icono: Sun, texto: t.modo.claro },
  { valor: 'oscuro', icono: Moon, texto: t.modo.oscuro },
] as const satisfies ReadonlyArray<{ valor: PreferenciaModo; icono: typeof Sun; texto: string }>;

export function usePreferenciaModo() {
  const [pref, setPref] = useState<PreferenciaModo>(() => leerPreferencia());
  const elegir = (p: PreferenciaModo) => {
    cambiarPreferencia(p);
    setPref(p);
  };
  const siguiente = () => {
    const i = OPCIONES.findIndex((o) => o.valor === pref);
    elegir(OPCIONES[(i + 1) % OPCIONES.length]?.valor ?? 'claro');
  };
  return { pref, elegir, siguiente };
}

/** Interruptor claro / oscuro: un solo botón con ícono animado. */
export function SelectorModo({
  className,
}: {
  orientacion?: 'horizontal' | 'vertical';
  sobreMarca?: boolean;
  lado?: 'derecha' | 'arriba';
  className?: string;
}) {
  const { pref, elegir } = usePreferenciaModo();
  const oscuro = pref === 'oscuro';
  const destino = oscuro ? t.modo.claro : t.modo.oscuro;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={oscuro}
      aria-label={`${t.modo.etiqueta}: ${destino}`}
      title={`${t.modo.etiqueta}: ${destino}`}
      onClick={() => elegir(oscuro ? 'claro' : 'oscuro')}
      className={cn(
        'pozo relative grid size-10 shrink-0 place-items-center overflow-hidden text-tinta-suave transition-colors hover:bg-papel-2 hover:text-tinta',
        className,
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={oscuro ? 'luna' : 'sol'}
          initial={{ opacity: 0, rotate: -80, scale: 0.6 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={{ opacity: 0, rotate: 80, scale: 0.6 }}
          transition={{ duration: 0.18 }}
          className="grid place-items-center"
        >
          {oscuro ? (
            <Moon className="size-[18px]" strokeWidth={1.6} aria-hidden />
          ) : (
            <Sun className="size-[18px]" strokeWidth={1.6} aria-hidden />
          )}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
