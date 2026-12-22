import { sql } from 'drizzle-orm';
import { Router } from 'express';
import type { Contexto } from '../contexto';
import { exigirRol, requiereSesion, sesionDe } from '../sesion';

// Solo agregados: sin nombres, sin mensajes. La comisión ve exclusivamente esto.
export function rutasDeIndicadores(ctx: Contexto) {
  const router = Router();
  router.get(
    '/indicadores',
    requiereSesion(ctx.entorno.SESSION_SECRET, ctx.ahora),
    exigirRol('admin', 'operadora', 'suplente', 'comision'),
    async (_pedido, respuesta) => {
      const { orgId } = sesionDe(respuesta);
      const ahora = ctx.ahora().toISOString();
      respuesta.json(
        await ctx.acceso.withOrg(orgId, async (tx) => {
          const porEstado = await tx.execute<{ estado: string; cantidad: number }>(
            sql`select estado::text, count(*)::int as cantidad from consultas group by estado`,
          );
          const porTema = await tx.execute<{ tema: string | null; cantidad: number }>(sql`
            select t.nombre as tema, count(*)::int as cantidad
            from consultas c left join temas t on t.id = c.tema_id
            group by t.nombre order by cantidad desc limit 8`);
          const [m] = await tx.execute<{
            abiertas: number;
            vencidas: number;
            urgentes: number;
            resueltas_mes: number;
            reabiertas: number;
            mediana_horas: number | null;
          }>(sql`
            select
              count(*) filter (where estado not in ('resuelta','cerrada'))::int as abiertas,
              count(*) filter (where estado not in ('resuelta','cerrada') and plazo_vence_en < ${ahora}::timestamptz)::int as vencidas,
              count(*) filter (where estado not in ('resuelta','cerrada') and prioridad = 'urgente')::int as urgentes,
              count(*) filter (where resuelta_en >= date_trunc('month', ${ahora}::timestamptz))::int as resueltas_mes,
              count(*) filter (where reabierta_veces > 0)::int as reabiertas,
              (percentile_cont(0.5) within group (order by extract(epoch from (resuelta_en - creado_en)) / 3600)
                filter (where resuelta_en is not null))::float as mediana_horas
            from consultas`);
          const porCanal = await tx.execute<{ canal: string; cantidad: number }>(
            sql`select canal::text, count(*)::int as cantidad from conversaciones group by canal`,
          );
          const [af] = await tx.execute<{ total: number; validados: number }>(sql`
            select (select count(*) from afiliados)::int as total,
                   (select count(*) from contactos where estado_validacion = 'validado')::int as validados`);
          return {
            resumen: {
              abiertas: m?.abiertas ?? 0,
              vencidas: m?.vencidas ?? 0,
              urgentes: m?.urgentes ?? 0,
              resueltasMes: m?.resueltas_mes ?? 0,
              reabiertas: m?.reabiertas ?? 0,
              medianaHoras: m?.mediana_horas ?? null,
            },
            porEstado: [...porEstado],
            porTema: [...porTema],
            porCanal: [...porCanal],
            personas: { total: af?.total ?? 0, validadas: af?.validados ?? 0 },
          };
        }),
      );
    },
  );
  return router;
}
