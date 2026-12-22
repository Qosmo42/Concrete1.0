// Genera el SQL de `consulta_transiciones_validas` desde TRANSICIONES_CONSULTA.
// Uso: pnpm --filter @plataforma/db generar:transiciones > migraciones/NNNN_transiciones.sql
// (solo al crear una migración nueva; nunca se edita una ya aplicada).
import { TRANSICIONES_CONSULTA } from '@plataforma/shared';

const filas = Object.entries(TRANSICIONES_CONSULTA).flatMap(([desde, hastas]) =>
  hastas.map((hasta) => `  ('${desde}', '${hasta}')`),
);

process.stdout.write(
  [
    '-- Generado por scripts/generar-transiciones.ts desde packages/shared (TRANSICIONES_CONSULTA).',
    'insert into consulta_transiciones_validas (desde, hasta) values',
    `${filas.join(',\n')};`,
    '',
  ].join('\n'),
);
