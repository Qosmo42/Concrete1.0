import { ESTADOS_CONSULTA } from '@plataforma/shared';
import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { A, B, crearAccesoDePrueba, orgId } from './ayudas';

const acceso = crearAccesoDePrueba();
afterAll(() => acceso.cerrar());

describe.each([A, B])('semillas de %s', (slug) => {
  it('tiene unos 50 afiliados', async () => {
    const [fila] = await acceso.withOrg(orgId(slug), (tx) =>
      tx.execute<{ total: number }>(sql`select count(*)::int as total from afiliados`),
    );
    expect(fila?.total).toBe(50);
  });

  it('tiene consultas en todos los estados', async () => {
    const filas = await acceso.withOrg(orgId(slug), (tx) =>
      tx.execute<{ estado: string }>(sql`select distinct estado::text as estado from consultas`),
    );
    expect(filas.map((f) => f.estado).sort()).toEqual([...ESTADOS_CONSULTA].sort());
  });

  it('tiene una consulta urgente, una vencida, una escalada y una reabierta', async () => {
    const [fila] = await acceso.withOrg(orgId(slug), (tx) =>
      tx.execute<{ urgentes: number; vencidas: number; escaladas: number; reabiertas: number }>(sql`
        select count(*) filter (where prioridad = 'urgente')::int as urgentes,
               count(*) filter (where estado = 'derivada' and plazo_vence_en < now())::int as vencidas,
               count(*) filter (where estado = 'escalada')::int as escaladas,
               count(*) filter (where reabierta_veces > 0)::int as reabiertas
        from consultas`),
    );
    expect(fila?.urgentes).toBeGreaterThan(0);
    expect(fila?.vencidas).toBeGreaterThan(0);
    expect(fila?.escaladas).toBeGreaterThan(0);
    expect(fila?.reabiertas).toBeGreaterThan(0);
  });

  it('tiene consentimientos dados y revocados, de atención y de avisos', async () => {
    const filas = await acceso.withOrg(orgId(slug), (tx) =>
      tx.execute<{ tipo: string; accion: string }>(
        sql`select distinct tipo::text, accion::text from consentimientos`,
      ),
    );
    const pares = filas.map((f) => `${f.tipo}:${f.accion}`).sort();
    expect(pares).toEqual(['atencion:alta', 'atencion:baja', 'avisos:alta', 'avisos:baja']);
  });

  it('tiene varias consultas en una conversación y un mensaje sin asignar', async () => {
    const [fila] = await acceso.withOrg(orgId(slug), (tx) =>
      tx.execute<{ multiples: number; sin_asignar: number }>(sql`
        select (select count(*)::int from (select 1 from consultas group by conversacion_id having count(*) > 1) x) as multiples,
               (select count(*)::int from mensajes where consulta_id is null) as sin_asignar`),
    );
    expect(fila?.multiples).toBeGreaterThan(0);
    expect(fila?.sin_asignar).toBeGreaterThan(0);
  });

  it('cada organización tiene su propia marca y etiquetas', async () => {
    const [fila] = await acceso.withOrg(orgId(slug), (tx) =>
      tx.execute<{ color_principal: string; etiquetas_ui: Record<string, string> }>(
        sql`select color_principal, etiquetas_ui from organizaciones`,
      ),
    );
    expect(fila?.color_principal).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(fila?.etiquetas_ui.afiliado).toBeTruthy();
  });
});

describe('las dos organizaciones se distinguen', () => {
  it('tienen colores y etiqueta de afiliado distintos', async () => {
    const leer = (slug: string) =>
      acceso.withOrg(orgId(slug), async (tx) => {
        const [fila] = await tx.execute<{
          color_principal: string;
          etiquetas_ui: Record<string, string>;
        }>(sql`select color_principal, etiquetas_ui from organizaciones`);
        return fila;
      });
    const [a, b] = await Promise.all([leer(A), leer(B)]);
    expect(a?.color_principal).not.toBe(b?.color_principal);
    expect(a?.etiquetas_ui.afiliado).not.toBe(b?.etiquetas_ui.afiliado);
  });
});
