import { type RespuestaReporte, respuestaReporte } from '@plataforma/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { aQuery, type Filtros } from './filtros';

/** Único punto de datos del panel estadístico: valida la respuesta con el esquema compartido. */
export function useReporte(filtros: Filtros, habilitado = true) {
  const query = aQuery(filtros);
  return useQuery<RespuestaReporte>({
    queryKey: ['reporte', query],
    queryFn: async () =>
      respuestaReporte.parse(await api<unknown>(`/indicadores/reporte?${query}`)),
    placeholderData: keepPreviousData,
    retry: false,
    enabled: habilitado,
  });
}
