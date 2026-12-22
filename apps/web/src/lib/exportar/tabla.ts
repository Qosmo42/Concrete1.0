/** Los mismos datos tabulares que se ven en pantalla: de acá salen todos los formatos. */
export type Celda = string | number | null;
export type TablaDatos = { titulo: string; columnas: string[]; filas: Celda[][] };
