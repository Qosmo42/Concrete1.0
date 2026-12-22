import { motion } from 'motion/react';
import { t } from './textos';

// Avance por capítulos: barra redondeada con el nombre de cada paso debajo.
export function ReglaAvance({ paso }: { paso: number }) {
  const total = t.capitulos.length;
  const fraccion = paso >= total ? 1 : Math.max(0, paso - 1) / total;
  const actual = Math.min(Math.max(paso, 1), total);
  return (
    <div className="pt-5">
      <p className="sr-only" aria-live="polite">
        {t.avance(actual, total)}
      </p>
      <div aria-hidden="true">
        <div className="h-1.5 overflow-hidden rounded-full bg-papel-3">
          <motion.div
            className="h-full origin-left rounded-full bg-principal"
            initial={false}
            animate={{ scaleX: Math.max(fraccion, 0.04) }}
            transition={{ duration: 0.3, ease: [0.2, 0, 0, 1] }}
          />
        </div>
        <ol className="mt-2 grid grid-cols-3 text-xs">
          {t.capitulos.map((nombre, i) => (
            <li
              key={nombre}
              className={i + 1 === actual ? 'font-medium text-tinta' : 'text-tinta-suave'}
            >
              {String(i + 1).padStart(2, '0')} {nombre}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
