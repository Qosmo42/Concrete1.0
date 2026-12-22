import type { EstadoConsulta } from '@plataforma/shared';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/clases';
import { t } from '../../textos/es-ar';

export type TonoSello = 'ok' | 'aviso' | 'peligro' | 'info' | 'neutro' | 'marca';

const TONOS: Record<TonoSello, string> = {
  ok: 'text-ok',
  aviso: 'text-aviso',
  peligro: 'text-peligro',
  info: 'text-info',
  neutro: 'text-tinta-suave',
  marca: 'text-principal-texto',
};

// Relleno suave: solo para Resuelta (la excepción de la especificación).
const RELLENOS: Record<TonoSello, string> = {
  ok: 'bg-ok-suave',
  aviso: 'bg-aviso-suave',
  peligro: 'bg-peligro-suave',
  info: 'bg-info-suave',
  neutro: 'bg-papel-3',
  marca: 'bg-principal-suave',
};

export const TONO_POR_ESTADO: Record<EstadoConsulta, TonoSello> = {
  nueva: 'info',
  en_atencion: 'marca',
  derivada: 'aviso',
  respuesta_area: 'info',
  esperando_afiliado: 'neutro',
  escalada: 'peligro',
  resuelta: 'ok',
  cerrada: 'neutro',
};

type PropsComunes = {
  /** Tamaño chico (10px) para filas densas. */
  chico?: boolean;
  className?: string;
};

/**
 * Sello de estado: filete 1.5px, esquina cortada, mono en mayúsculas.
 * Dos formas de uso: `<Sello estado="derivada" />` (texto y tono salen del estado de consulta)
 * o `<Sello tono="peligro">Urgente</Sello>` (variantes libres).
 * Al cambiar el texto se "estampa" (scale 1.08 → 1, 140ms); la primera vez no anima.
 */
export type PropsSello = PropsComunes &
  (
    | { estado: EstadoConsulta; tono?: never; relleno?: never; children?: never }
    | { estado?: never; tono?: TonoSello; relleno?: boolean; children: ReactNode }
  );

export function Sello(props: PropsSello) {
  const { chico = false, className } = props;
  const tono = props.estado ? TONO_POR_ESTADO[props.estado] : (props.tono ?? 'neutro');
  const relleno = props.estado ? props.estado === 'resuelta' : (props.relleno ?? false);
  const contenido = props.estado ? t.estados[props.estado] : props.children;
  const clave = props.estado ?? (typeof props.children === 'string' ? props.children : null);

  const anterior = useRef(clave);
  const [estampando, setEstampando] = useState(false);
  useEffect(() => {
    if (anterior.current !== clave) {
      anterior.current = clave;
      setEstampando(true);
    }
  }, [clave]);

  return (
    <span
      onAnimationEnd={() => setEstampando(false)}
      className={cn(
        'sello',
        chico && 'sello-sm',
        TONOS[tono],
        relleno && RELLENOS[tono],
        estampando && 'animar-estampar',
        className,
      )}
    >
      {contenido}
    </span>
  );
}
