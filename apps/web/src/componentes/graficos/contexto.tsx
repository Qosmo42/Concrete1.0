import { createContext, useContext } from 'react';
import type { TablaDatos } from '../../lib/exportar';

export type EntradaRegistro = { titulo: string; tabla: TablaDatos };
export type ContextoReporte = {
  /** Pares [nombre, valor] con los filtros aplicados, para las exportaciones. */
  filtros: [string, string][];
  /** Los gráficos montados se registran acá para poder exportar el reporte completo. */
  registro: Map<string, EntradaRegistro>;
};

export const ContextoDeReporte = createContext<ContextoReporte>({
  filtros: [],
  registro: new Map(),
});
export const useContextoReporte = () => useContext(ContextoDeReporte);
