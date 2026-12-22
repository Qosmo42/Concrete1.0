import { ESTADOS_CONSULTA, type EstadoConsulta, TRANSICIONES_CONSULTA } from '@plataforma/shared';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { A, capturarError, crearAccesoDePrueba, orgId } from './ayudas';

const acceso = crearAccesoDePrueba();
const ROLLBACK = new Error('rollback de prueba');

afterAll(() => acceso.cerrar());

function camino(hasta: EstadoConsulta): EstadoConsulta[] {
  const cola: EstadoConsulta[][] = [['nueva']];
  while (cola.length > 0) {
    const ruta = cola.shift() ?? [];
    const ultimo = ruta[ruta.length - 1];
    if (ultimo === undefined) continue;
    if (ultimo === hasta) return ruta.slice(1);
    for (const siguiente of TRANSICIONES_CONSULTA[ultimo]) {
      if (!ruta.includes(siguiente)) cola.push([...ruta, siguiente]);
    }
  }
  throw new Error(`Estado inalcanzable: ${hasta}`);
}

async function intentar(
  desde: EstadoConsulta,
  hasta: EstadoConsulta,
): Promise<'aceptada' | 'rechazada'> {
  return acceso.withOrg(orgId(A), async (tx) => {
    const [conversacion] = await tx.execute<{ id: string }>(
      sql`select id from conversaciones limit 1`,
    );
    try {
      await tx.transaction(async (sp) => {
        const [consulta] = await sp.execute<{ id: string }>(
          sql`insert into consultas (id, org_id, conversacion_id) values (gen_random_uuid(), ${orgId(A)}, ${conversacion?.id}) returning id`,
        );
        for (const paso of camino(desde)) {
          await sp.execute(
            sql`update consultas set estado = ${paso}::estado_consulta where id = ${consulta?.id}`,
          );
        }
        await sp.execute(
          sql`update consultas set estado = ${hasta}::estado_consulta where id = ${consulta?.id}`,
        );
        throw ROLLBACK;
      });
    } catch (error) {
      if (error === ROLLBACK) return 'aceptada';
      if (
        /transicion_invalida/.test(
          String(error instanceof Error ? `${error.message} ${String(error.cause)}` : error),
        )
      ) {
        return 'rechazada';
      }
      throw error;
    }
    return 'aceptada';
  });
}

describe('trigger de transiciones de consulta', () => {
  it('la tabla de la base coincide con TRANSICIONES_CONSULTA de packages/shared', async () => {
    const admin = postgres(inject('urls').migrador, { max: 1, onnotice: () => undefined });
    try {
      const filas = await admin<{ desde: string; hasta: string }[]>`
        select desde::text, hasta::text from consulta_transiciones_validas order by 1, 2`;
      const esperadas = Object.entries(TRANSICIONES_CONSULTA)
        .flatMap(([desde, hastas]) => hastas.map((hasta) => ({ desde, hasta })))
        .sort((x, y) => `${x.desde}${x.hasta}`.localeCompare(`${y.desde}${y.hasta}`));
      const reales = [...filas].sort((x, y) =>
        `${x.desde}${x.hasta}`.localeCompare(`${y.desde}${y.hasta}`),
      );
      expect(reales.map(({ desde, hasta }) => ({ desde, hasta }))).toEqual(esperadas);
    } finally {
      await admin.end();
    }
  });

  for (const desde of ESTADOS_CONSULTA) {
    for (const hasta of ESTADOS_CONSULTA) {
      if (desde === hasta) continue;
      const valida = TRANSICIONES_CONSULTA[desde].includes(hasta);
      it(`${desde} → ${hasta}: ${valida ? 'se acepta' : 'se rechaza'}`, async () => {
        expect(await intentar(desde, hasta)).toBe(valida ? 'aceptada' : 'rechazada');
      });
    }
  }

  it('una consulta nueva solo puede empezar en estado nueva', async () => {
    const texto = await capturarError(() =>
      acceso.withOrg(orgId(A), async (tx) => {
        const [conversacion] = await tx.execute<{ id: string }>(
          sql`select id from conversaciones limit 1`,
        );
        await tx.execute(
          sql`insert into consultas (id, org_id, conversacion_id, estado) values (gen_random_uuid(), ${orgId(A)}, ${conversacion?.id}, 'resuelta')`,
        );
      }),
    );
    expect(texto).toMatch(/transicion_invalida/);
  });

  it('cerrada es final: no tiene salidas', () => {
    expect(TRANSICIONES_CONSULTA.cerrada).toEqual([]);
  });
});

beforeAll(() => undefined);
