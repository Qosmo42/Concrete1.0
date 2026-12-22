import { pgTable, primaryKey } from 'drizzle-orm/pg-core';
import { estadoConsultaEnum } from './tipos-enum';

// Datos de referencia globales (sin org_id). Su contenido sale de
// TRANSICIONES_CONSULTA en packages/shared; el trigger de `consultas` la consulta.
export const consultaTransicionesValidas = pgTable(
  'consulta_transiciones_validas',
  {
    desde: estadoConsultaEnum('desde').notNull(),
    hasta: estadoConsultaEnum('hasta').notNull(),
  },
  (t) => [primaryKey({ columns: [t.desde, t.hasta] })],
);
