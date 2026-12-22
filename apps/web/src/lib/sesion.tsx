import { type QueryClient, useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect } from 'react';
import { confirmar } from './alertas';
import { api, ErrorDeApi } from './api';
import { aplicarMarca, type MarcaOrganizacion } from './tema';

export type DatosSesion = {
  usuario: { id: string; nombre: string; rol: string; areaId: string | null };
  organizacion: MarcaOrganizacion;
};

const Contexto = createContext<DatosSesion | null>(null);
export const useSesion = () => {
  const valor = useContext(Contexto);
  if (!valor) throw new Error('useSesion fuera de SesionProvider');
  return valor;
};

export const claveSesion = ['sesion'] as const;

export function useConsultaSesion() {
  return useQuery({
    queryKey: claveSesion,
    queryFn: async () => {
      try {
        return await api<DatosSesion>('/sesion');
      } catch (e) {
        if (e instanceof ErrorDeApi && (e.estado === 401 || e.estado === 403)) return null;
        throw e;
      }
    },
    staleTime: 60_000,
    retry: false,
  });
}

export function SesionProvider({
  datos,
  children,
}: {
  datos: DatosSesion;
  children: React.ReactNode;
}) {
  useEffect(() => aplicarMarca(datos.organizacion), [datos.organizacion]);
  return <Contexto.Provider value={datos}>{children}</Contexto.Provider>;
}

export async function cerrarSesion(cliente: QueryClient) {
  const ok = await confirmar({
    titulo: '¿Cerrar la sesión?',
    confirmar: 'Cerrar sesión',
  });
  if (!ok) return;
  await api('/sesion/salir', { metodo: 'POST', cuerpo: {} });
  cliente.clear();
  window.location.assign('/ingreso');
}
