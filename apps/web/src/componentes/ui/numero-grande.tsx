import { animate } from 'motion';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/clases';

// Claves que ya contaron en esta sesión: el conteo ocurre solo en la primera carga.
const yaContaron = new Set<string>();
const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Número grande en Fraunces con tinta de marca. Cuenta de 0 al valor en 350ms solo la primera
 * vez que aparece (por `clave`) y nunca con `prefers-reduced-motion`.
 *
 * @param valor Cifra a mostrar. Si es texto (p. ej. "92 %") se muestra tal cual, sin conteo.
 * @param formato Formateador del número (por defecto es-AR).
 * @param clave Identifica el indicador para no volver a contar al navegar.
 * @param tamano 36 o 56 px.
 */
export function NumeroGrande({
  valor,
  formato = (n) => new Intl.NumberFormat('es-AR').format(n),
  clave,
  tamano = 56,
  className,
}: {
  valor: number | string;
  formato?: (n: number) => string;
  clave?: string;
  tamano?: 36 | 56;
  className?: string;
}) {
  const numero = typeof valor === 'number' ? valor : null;
  const [mostrado, setMostrado] = useState(numero ?? 0);
  const formatoRef = useRef(formato);
  formatoRef.current = formato;

  useEffect(() => {
    if (numero === null) return;
    if (clave !== undefined && yaContaron.has(clave)) {
      setMostrado(numero);
      return;
    }
    if (clave !== undefined) yaContaron.add(clave);
    if (sinMovimiento()) {
      setMostrado(numero);
      return;
    }
    const control = animate(0, numero, {
      duration: 0.35,
      ease: 'easeOut',
      onUpdate: (v) => setMostrado(Math.round(v)),
    });
    return () => control.stop();
  }, [numero, clave]);

  const texto = numero === null ? String(valor) : formato(mostrado);
  return (
    <span
      className={cn(
        'font-mono font-medium leading-none tracking-[-0.02em] text-tinta tabular-nums',
        tamano === 56 ? 'text-[44px]' : 'text-[30px]',
        className,
      )}
    >
      {/* Los lectores de pantalla leen el valor final, no el conteo. */}
      <span className="sr-only">{numero === null ? valor : formato(numero)}</span>
      <span aria-hidden className="inline-flex">
        {texto.split('').map((c, i, arr) => (
          // La clave cuenta desde la derecha: las unidades no se mueven si suma un dígito.
          // biome-ignore lint/suspicious/noArrayIndexKey: posición decimal estable
          <Digito key={arr.length - i} c={c} />
        ))}
      </span>
    </span>
  );
}

/** Cada dígito se desliza al cambiar (como el total del cajón de Kokonut UI). */
function Digito({ c }: { c: string }) {
  if (c < '0' || c > '9') return <span>{c}</span>;
  return (
    <span className="relative inline-flex overflow-hidden">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={c}
          initial={{ y: '70%', opacity: 0 }}
          animate={{ y: '0%', opacity: 1 }}
          exit={{ y: '-70%', opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
          className="inline-block"
        >
          {c}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
