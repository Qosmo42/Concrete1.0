import { Navigate } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { useConsultaSesion } from '../lib/sesion';

// La landing va en su propio fragmento: los usuarios con sesión nunca la descargan.
const Landing = lazy(() => import('./landing'));

/** Página principal: la landing para visitantes; quien ya tiene sesión pasa directo a su panel. */
export function Portada() {
  const sesion = useConsultaSesion();
  if (sesion.data) {
    const { rol } = sesion.data.usuario;
    return (
      <Navigate to={rol === 'area' ? '/area' : rol === 'comision' ? '/indicadores' : '/bandeja'} />
    );
  }
  return (
    <Suspense fallback={null}>
      <Landing />
    </Suspense>
  );
}
