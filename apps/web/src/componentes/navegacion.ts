import { BarChart3, Inbox, Megaphone, Settings, Users } from 'lucide-react';
import type { ComponentType } from 'react';
import { useEtiquetas } from '../lib/etiquetas';
import { useSesion } from '../lib/sesion';
import { t } from '../textos/es-ar';

export type EnlaceNavegacion = {
  a: string;
  texto: string;
  icono: ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }>;
};

/** Secciones visibles para el rol de la sesión. Una sola fuente para el riel y la paleta. */
export function useEnlaces(): EnlaceNavegacion[] {
  const { usuario } = useSesion();
  const et = useEtiquetas();
  const rol = usuario.rol;
  const atencion = ['admin', 'operadora', 'suplente'].includes(rol);
  const lista: Array<EnlaceNavegacion | false> = [
    rol === 'area' && { a: '/area', texto: t.shell.miArea, icono: Inbox },
    atencion && { a: '/bandeja', texto: t.menu.bandeja, icono: Inbox },
    atencion && { a: '/afiliados', texto: et.capitalizar(et.afiliados), icono: Users },
    ['admin', 'operadora'].includes(rol) && {
      a: '/avisos',
      texto: t.menu.avisos,
      icono: Megaphone,
    },
    ['admin', 'operadora', 'suplente', 'comision'].includes(rol) && {
      a: '/indicadores',
      texto: t.menu.indicadores,
      icono: BarChart3,
    },
    rol === 'admin' && { a: '/configuracion', texto: t.menu.configuracion, icono: Settings },
  ];
  return lista.filter((x): x is EnlaceNavegacion => x !== false);
}
