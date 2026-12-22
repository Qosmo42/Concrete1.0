import { useEffect } from 'react';
import {
  Toaster as PilaDeTostadas,
  type ToastLines,
  type ToastOptions,
  type ToastTask,
  usePromiseToast,
} from '../../vendor/kokonut/promise-toast';

/**
 * Notificaciones con el "Promise Toast" de Kokonut UI (vendor/, sin tocar su estilo).
 * Montar `<Toaster />` una sola vez en `main`. Se lanzan con `avisar`.
 */
type Mostrar = ReturnType<typeof usePromiseToast>['show'];
let mostrar: Mostrar | null = null;

type Opciones = { description?: string; duration?: number };
const lineas = (t: string, o?: Opciones): ToastLines => (o?.description ? [t, o.description] : t);

export const avisar = {
  success: (t: string, o?: Opciones) =>
    mostrar?.(() => Promise.resolve(), { loading: t, success: lineas(t, o), error: t }),
  info: (t: string, o?: Opciones) =>
    mostrar?.(() => Promise.resolve(), { loading: t, success: lineas(t, o), error: t }),
  error: (t: string, o?: Opciones) =>
    mostrar?.(() => Promise.reject(new Error(t)), { loading: t, success: t, error: lineas(t, o) }),
  /** Tarea con promesa: cargando → éxito o error (con Reintentar), y Deshacer opcional. */
  promesa: <T,>(tarea: ToastTask<T>, opciones: ToastOptions<T>) => mostrar?.(tarea, opciones),
};

export function Toaster() {
  const toaster = usePromiseToast();
  useEffect(() => {
    mostrar = toaster.show;
    return () => {
      mostrar = null;
    };
  }, [toaster.show]);
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-[70] w-[min(380px,calc(100vw-2rem))]">
      <div className="[&_section]:pointer-events-none [&_section_*]:pointer-events-auto">
        <PilaDeTostadas toaster={toaster} />
      </div>
    </div>
  );
}
