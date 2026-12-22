import { resolverEtiquetasUi } from '@plataforma/shared';
import { useSesion } from './sesion';

// Etiquetas de dominio configurables por organización (afiliado, padrón, delegación…).
export function useEtiquetas() {
  const { organizacion } = useSesion();
  const e = resolverEtiquetasUi(organizacion.etiquetasUi);
  const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return { ...e, capitalizar };
}
