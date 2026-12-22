import { AlertTriangle, Check } from 'lucide-react';
import type { InputHTMLAttributes, ReactNode } from 'react';

// Campo con etiqueta arriba y filete inferior; 16px y 48px de alto para el pulgar.
export function Campo({
  id,
  etiqueta,
  ayuda,
  error,
  ...resto
}: {
  id: string;
  etiqueta: string;
  ayuda?: string;
  error?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'id'>) {
  const describe = [ayuda ? `${id}-ayuda` : '', `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="flex flex-col">
      <label htmlFor={id} className="text-base font-medium text-tinta">
        {etiqueta}
      </label>
      <input
        id={id}
        aria-describedby={describe}
        aria-invalid={error ? true : undefined}
        className={`pozo mt-1.5 h-12 w-full px-4 text-base text-tinta placeholder:text-tinta-suave focus-visible:outline-none ${
          error ? 'border-peligro' : ''
        }`}
        {...resto}
      />
      {ayuda ? (
        <p id={`${id}-ayuda`} className="mt-1.5 text-sm text-tinta-suave">
          {ayuda}
        </p>
      ) : null}
      <p id={`${id}-error`} aria-live="polite" className="text-sm text-peligro">
        {error ? (
          <span className="mt-1.5 flex items-start gap-1.5">
            <AlertTriangle
              className="mt-0.5 size-4 shrink-0"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>{error}</span>
          </span>
        ) : null}
      </p>
    </div>
  );
}

// Casilla cuadrada con filete; toda la fila es el objetivo táctil.
export function Permiso({
  etiqueta,
  marca,
  texto,
  checked,
  onChange,
}: {
  etiqueta: string;
  marca: string;
  texto?: ReactNode;
  checked: boolean;
  onChange: (valor: boolean) => void;
}) {
  return (
    <div className="border-t border-linea py-4 first:border-t-0">
      <p className="folio mb-2">{marca}</p>
      {texto ? (
        <p className="mb-3 rounded-2xl bg-papel-3 px-4 py-3 text-sm text-tinta-suave">{texto}</p>
      ) : null}
      <label className="flex min-h-12 cursor-pointer items-start gap-3 py-1.5 text-base">
        <span className="relative mt-0.5 size-6 shrink-0">
          <input
            type="checkbox"
            className="peer size-6 cursor-pointer appearance-none rounded-lg border-[1.5px] border-linea bg-papel-2 checked:border-principal checked:bg-principal"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
          />
          <Check
            className="pointer-events-none absolute inset-0 m-auto size-4 text-sobre-principal opacity-0 peer-checked:opacity-100"
            strokeWidth={2}
            aria-hidden="true"
          />
        </span>
        <span>{etiqueta}</span>
      </label>
    </div>
  );
}
