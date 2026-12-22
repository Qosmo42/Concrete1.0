import type { EstadoConsulta } from '@plataforma/shared';
import type { ReactNode } from 'react';
import { Sello, type TonoSello } from './sello';

/** Estado de consulta: siempre un Sello (forma + texto + color). */
export function InsigniaEstado({
  estado,
  className,
}: {
  estado: EstadoConsulta;
  className?: string;
}) {
  return <Sello estado={estado} className={className} />;
}

/** Etiqueta corta (Urgente, Reabierta…): un Sello chico. Mantiene la firma anterior. */
export function Etiqueta({
  children,
  tono = 'neutro',
}: {
  children: ReactNode;
  tono?: Exclude<TonoSello, 'marca'>;
}) {
  return (
    <Sello chico tono={tono}>
      {children}
    </Sello>
  );
}
