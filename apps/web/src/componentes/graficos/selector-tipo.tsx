import { t } from '../../textos/es-ar';

/** Selector segmentado del tipo de gráfico (botones con aria-pressed; el activo va invertido). */
export function SelectorTipo<T extends string>({
  valor,
  opciones,
  alCambiar,
}: {
  valor: T;
  opciones: readonly T[];
  alCambiar: (v: T) => void;
}) {
  return (
    <fieldset className="pozo m-0 inline-flex max-w-full min-w-0 flex-wrap gap-0.5 p-0.5">
      <legend className="sr-only">{t.indicadores.tipoGrafico}</legend>
      {opciones.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={valor === o}
          onClick={() => alCambiar(o)}
          className={`min-h-7 rounded-control px-2.5 text-[12px] font-medium transition-all pointer-coarse:min-h-11 ${valor === o ? 'tecla text-tinta' : 'text-tinta-suave hover:text-tinta'}`}
        >
          {(t.indicadores.tipos as Record<string, string>)[o] ?? o}
        </button>
      ))}
    </fieldset>
  );
}
