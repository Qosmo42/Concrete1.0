/** Barra de medida redondeada. Sirve para caracteres y para el cupo del mes. */
export function ReglaMedida({
  valor,
  max,
  etiqueta,
  alerta = false,
}: {
  valor: number;
  max: number;
  paso?: number;
  etiqueta: string;
  alerta?: boolean;
}) {
  const fr = Math.min(1, Math.max(0, valor / Math.max(1, max)));
  return (
    // biome-ignore lint/a11y/useSemanticElements: <meter> no se puede redondear ni animar de forma uniforme
    <div
      role="meter"
      aria-label={etiqueta}
      aria-valuenow={valor}
      aria-valuemin={0}
      aria-valuemax={max}
      tabIndex={-1}
      className="h-2.5 w-full overflow-hidden rounded-full bg-papel-3"
    >
      <div
        className={`h-full rounded-full transition-[width] duration-500 ease-out ${alerta ? 'bg-peligro' : 'bg-principal'}`}
        style={{ width: `${fr * 100}%` }}
      />
    </div>
  );
}
