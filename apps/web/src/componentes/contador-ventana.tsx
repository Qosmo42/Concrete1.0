import { Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '../lib/clases';
import { duracionCorta } from '../lib/tiempo';
import { t } from '../textos/es-ar';

// Cuenta regresiva de la ventana de mensajería. Color + ícono + texto; nunca solo color.
export function ContadorVentana({
  restanteMs,
  nivel,
  compacto = false,
}: {
  restanteMs: number;
  nivel: 'ok' | 'alerta' | 'vencida';
  compacto?: boolean;
}) {
  const [inicio] = useState(() => Date.now());
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const restante = Math.max(0, restanteMs - (ahora - inicio));
  const efectivo =
    nivel === 'vencida' || restante === 0 ? 'vencida' : restante <= 3 * 3_600_000 ? 'alerta' : 'ok';
  const texto =
    efectivo === 'vencida'
      ? t.ventana.cerrada
      : compacto
        ? duracionCorta(restante)
        : efectivo === 'alerta'
          ? t.ventana.porCerrar(duracionCorta(restante))
          : t.ventana.abierta(duracionCorta(restante));
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-xs font-medium',
        efectivo === 'ok' && 'text-ok',
        efectivo === 'alerta' && 'text-aviso',
        efectivo === 'vencida' && 'text-peligro',
      )}
    >
      <Clock className="size-3.5" aria-hidden />
      {texto}
    </span>
  );
}
