import { CANALES, ESTADOS_CONSULTA, PRIORIDADES } from '@plataforma/shared';
import { type SQL, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import type { Contexto } from '../contexto';
import { exigirRol, requiereSesion, sesionDe } from '../sesion';

// Reportes estadísticos: solo agregados. Nunca nombres, DNI, teléfonos ni texto de mensajes.
// Las operadoras salen con seudónimo ("Operadora 1"…), ordenado por volumen.

const MAX_DIAS = 366;
const fechaIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (AAAA-MM-DD).');

export const consultaReporte = z
  .object({
    desde: fechaIso,
    hasta: fechaIso,
    agrupar: z.enum(['dia', 'semana', 'mes']).default('dia'),
    comparar: z.enum(['0', '1']).default('0'),
    temaId: z.string().uuid().optional(),
    areaId: z.string().uuid().optional(),
    canal: z.enum(CANALES).optional(),
    estado: z.enum(ESTADOS_CONSULTA).optional(),
    prioridad: z.enum(PRIORIDADES).optional(),
  })
  .superRefine((q, ctx) => {
    const dias = (Date.parse(q.hasta) - Date.parse(q.desde)) / 86_400_000;
    if (Number.isNaN(dias)) {
      ctx.addIssue({ code: 'custom', message: 'Fecha inválida.' });
    } else if (dias < 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'La fecha "hasta" no puede ser anterior a "desde".',
      });
    } else if (dias + 1 > MAX_DIAS) {
      ctx.addIssue({ code: 'custom', message: `El rango máximo es de ${MAX_DIAS} días.` });
    }
  });

type Fila = { clave: string; etiqueta: string; cantidad: number };

const sumarDias = (iso: string, dias: number) =>
  new Date(Date.parse(iso) + dias * 86_400_000).toISOString().slice(0, 10);

// Período anterior de igual duración, inmediatamente previo.
export function periodoAnterior(desde: string, hasta: string) {
  const duracion = (Date.parse(hasta) - Date.parse(desde)) / 86_400_000 + 1;
  return { desde: sumarDias(desde, -duracion), hasta: sumarDias(desde, -1) };
}

const unir = (partes: SQL[]) => sql.join(partes, sql` `);

export function rutasDeReportes(ctx: Contexto) {
  const router = Router();
  router.get(
    '/indicadores/reporte',
    requiereSesion(ctx.entorno.SESSION_SECRET, ctx.ahora),
    exigirRol('admin', 'operadora', 'suplente', 'comision'),
    async (pedido, respuesta) => {
      const q = consultaReporte.parse(pedido.query);
      const { orgId } = sesionDe(respuesta);
      const ahora = ctx.ahora().toISOString();

      respuesta.json(
        await ctx.acceso.withOrg(orgId, async (tx) => {
          const [org] = await tx.execute<{ zona: string }>(
            sql`select zona_horaria as zona from organizaciones limit 1`,
          );
          const zona = org?.zona ?? 'America/Argentina/Buenos_Aires';

          // Filtros comunes a todas las consultas del reporte (alias c = consultas, cv = conversaciones).
          const filtros: SQL[] = [];
          if (q.temaId) filtros.push(sql`and c.tema_id = ${q.temaId}::uuid`);
          if (q.areaId) filtros.push(sql`and c.area_id = ${q.areaId}::uuid`);
          if (q.canal) filtros.push(sql`and cv.canal::text = ${q.canal}`);
          if (q.estado) filtros.push(sql`and c.estado::text = ${q.estado}`);
          if (q.prioridad) filtros.push(sql`and c.prioridad::text = ${q.prioridad}`);
          const extra = unir(filtros);

          // Consultas creadas en [desde, hasta] según la zona horaria de la organización.
          const enRango = (desde: string, hasta: string) => sql`
            from consultas c join conversaciones cv on cv.id = c.conversacion_id
            where c.creado_en >= (${desde}::date)::timestamp at time zone ${zona}
              and c.creado_en < ((${hasta}::date) + 1)::timestamp at time zone ${zona}
              ${extra}`;

          async function resumen(desde: string, hasta: string) {
            const [m] = await tx.execute<{
              creadas: number;
              resueltas: number;
              abiertas: number;
              vencidas: number;
              reabiertas: number;
              escaladas: number;
              mediana_resolucion: number | null;
              mediana_primera: number | null;
              en_plazo: number;
              con_plazo: number;
            }>(sql`
              select
                count(*)::int as creadas,
                count(*) filter (where c.resuelta_en is not null)::int as resueltas,
                count(*) filter (where c.estado::text not in ('resuelta','cerrada'))::int as abiertas,
                count(*) filter (where c.estado::text not in ('resuelta','cerrada')
                                  and c.plazo_vence_en < ${ahora}::timestamptz)::int as vencidas,
                count(*) filter (where c.reabierta_veces > 0)::int as reabiertas,
                count(*) filter (where c.escalada_en is not null)::int as escaladas,
                (percentile_cont(0.5) within group (order by extract(epoch from (c.resuelta_en - c.creado_en)) / 3600)
                  filter (where c.resuelta_en is not null))::float as mediana_resolucion,
                (percentile_cont(0.5) within group (order by extract(epoch from (pr.primera - c.creado_en)) / 3600)
                  filter (where pr.primera is not null))::float as mediana_primera,
                count(*) filter (where c.plazo_vence_en is not null and pr.primera is not null
                                  and pr.primera <= c.plazo_vence_en)::int as en_plazo,
                count(*) filter (where c.plazo_vence_en is not null
                                  and (pr.primera is not null or c.plazo_vence_en < ${ahora}::timestamptz))::int as con_plazo
              from consultas c join conversaciones cv on cv.id = c.conversacion_id
              left join lateral (
                select min(m.creado_en) as primera from mensajes m
                where m.consulta_id = c.id and m.direccion::text = 'saliente' and m.origen::text = 'panel'
              ) pr on true
              where c.creado_en >= (${desde}::date)::timestamp at time zone ${zona}
                and c.creado_en < ((${hasta}::date) + 1)::timestamp at time zone ${zona}
                ${extra}`);
            return {
              creadas: m?.creadas ?? 0,
              resueltas: m?.resueltas ?? 0,
              abiertas: m?.abiertas ?? 0,
              vencidas: m?.vencidas ?? 0,
              reabiertas: m?.reabiertas ?? 0,
              escaladas: m?.escaladas ?? 0,
              medianaResolucionHoras: m?.mediana_resolucion ?? null,
              medianaPrimeraRespuestaHoras: m?.mediana_primera ?? null,
              cumplimientoPlazoPct:
                m && m.con_plazo > 0 ? Math.round((m.en_plazo / m.con_plazo) * 1000) / 10 : null,
            };
          }

          const desde = q.desde;
          const hasta = q.hasta;
          const unidad = q.agrupar === 'dia' ? 'day' : q.agrupar === 'semana' ? 'week' : 'month';
          const paso =
            q.agrupar === 'dia' ? '1 day' : q.agrupar === 'semana' ? '1 week' : '1 month';

          // Serie con ceros en los períodos sin actividad.
          const serie = await tx.execute<{
            periodo: string;
            creadas: number;
            resueltas: number;
          }>(sql`
            with periodos as (
              select to_char(p, 'YYYY-MM-DD') as periodo, p as inicio
              from generate_series(
                date_trunc(${unidad}::text, ${desde}::date)::date,
                ${hasta}::date,
                ${paso}::interval) as p
            ),
            c_ as (
              select to_char(date_trunc(${unidad}::text, c.creado_en at time zone ${zona}), 'YYYY-MM-DD') as periodo,
                     count(*)::int as creadas
              ${enRango(desde, hasta)} group by 1
            ),
            r_ as (
              select to_char(date_trunc(${unidad}::text, c.resuelta_en at time zone ${zona}), 'YYYY-MM-DD') as periodo,
                     count(*)::int as resueltas
              from consultas c join conversaciones cv on cv.id = c.conversacion_id
              where c.resuelta_en >= (${desde}::date)::timestamp at time zone ${zona}
                and c.resuelta_en < ((${hasta}::date) + 1)::timestamp at time zone ${zona}
                ${extra}
              group by 1
            )
            select p.periodo, coalesce(c_.creadas, 0)::int as creadas, coalesce(r_.resueltas, 0)::int as resueltas
            from periodos p left join c_ using (periodo) left join r_ using (periodo)
            order by p.inicio`);

          const agrupado = async (expresion: SQL, uniones: SQL): Promise<Fila[]> => {
            const filas = await tx.execute<{
              clave: string | null;
              etiqueta: string | null;
              cantidad: number;
            }>(sql`
              select ${expresion} as clave, ${expresion} as etiqueta, count(*)::int as cantidad
              from consultas c join conversaciones cv on cv.id = c.conversacion_id ${uniones}
              where c.creado_en >= (${desde}::date)::timestamp at time zone ${zona}
                and c.creado_en < ((${hasta}::date) + 1)::timestamp at time zone ${zona}
                ${extra}
              group by 1 order by cantidad desc`);
            return filas.map((f) => ({
              clave: f.clave ?? 'sin_dato',
              etiqueta: f.etiqueta ?? 'Sin asignar',
              cantidad: f.cantidad,
            }));
          };

          const porEstado = await agrupado(sql`c.estado::text`, sql``);
          const porCanal = await agrupado(sql`cv.canal::text`, sql``);
          const porPrioridad = await agrupado(sql`c.prioridad::text`, sql``);
          const porTema = await agrupado(sql`t.nombre`, sql`left join temas t on t.id = c.tema_id`);
          const porArea = await agrupado(sql`a.nombre`, sql`left join areas a on a.id = c.area_id`);

          // Operadoras con seudónimo: nunca se exponen nombres ni identificadores.
          const operadoras = await tx.execute<{ cantidad: number; resueltas: number }>(sql`
            select count(*)::int as cantidad,
                   count(*) filter (where c.resuelta_en is not null)::int as resueltas
            from consultas c join conversaciones cv on cv.id = c.conversacion_id
            where c.responsable_id is not null
              and c.creado_en >= (${desde}::date)::timestamp at time zone ${zona}
              and c.creado_en < ((${hasta}::date) + 1)::timestamp at time zone ${zona}
              ${extra}
            group by c.responsable_id order by cantidad desc, c.responsable_id`);

          // Día de la semana (0 = domingo) por hora, en la zona de la organización.
          const mapaCalor = await tx.execute<{ dia: number; hora: number; cantidad: number }>(sql`
            select extract(dow from c.creado_en at time zone ${zona})::int as dia,
                   extract(hour from c.creado_en at time zone ${zona})::int as hora,
                   count(*)::int as cantidad
            ${enRango(desde, hasta)} group by 1, 2 order by 1, 2`);

          // Dispersión: cantidad de mensajes vs horas hasta resolver, sin identificar a nadie.
          const dispersion = await tx.execute<{
            mensajes: number;
            horas: number;
            prioridad: string;
          }>(sql`
            select (select count(*) from mensajes m where m.consulta_id = c.id)::int as mensajes,
                   (extract(epoch from (c.resuelta_en - c.creado_en)) / 3600)::float as horas,
                   c.prioridad::text as prioridad
            from consultas c join conversaciones cv on cv.id = c.conversacion_id
            where c.resuelta_en is not null
              and c.creado_en >= (${desde}::date)::timestamp at time zone ${zona}
              and c.creado_en < ((${hasta}::date) + 1)::timestamp at time zone ${zona}
              ${extra}
            order by c.creado_en limit 500`);

          // Histograma de tiempo de resolución.
          const histograma = await tx.execute<{
            tramo: string;
            orden: number;
            cantidad: number;
          }>(sql`
            select case
                     when h < 1 then 'Menos de 1 h' when h < 4 then '1 a 4 h' when h < 24 then '4 a 24 h'
                     when h < 72 then '1 a 3 días' else 'Más de 3 días' end as tramo,
                   case
                     when h < 1 then 1 when h < 4 then 2 when h < 24 then 3 when h < 72 then 4 else 5 end as orden,
                   count(*)::int as cantidad
            from (
              select extract(epoch from (c.resuelta_en - c.creado_en)) / 3600 as h
              from consultas c join conversaciones cv on cv.id = c.conversacion_id
              where c.resuelta_en is not null
                and c.creado_en >= (${desde}::date)::timestamp at time zone ${zona}
                and c.creado_en < ((${hasta}::date) + 1)::timestamp at time zone ${zona}
                ${extra}
            ) x group by 1, 2 order by 2`);

          // Avisos y altas dentro del rango (no dependen de los filtros de consulta).
          const avisosPorEstado = await tx.execute<{ estado: string; cantidad: number }>(sql`
            select estado::text, count(*)::int as cantidad from avisos
            where creado_en >= (${desde}::date)::timestamp at time zone ${zona}
              and creado_en < ((${hasta}::date) + 1)::timestamp at time zone ${zona}
            group by 1 order by 2 desc`);
          const altas = await tx.execute<{ periodo: string; cantidad: number }>(sql`
            select to_char(date_trunc(${unidad}::text, creado_en at time zone ${zona}), 'YYYY-MM-DD') as periodo,
                   count(*)::int as cantidad
            from afiliados
            where creado_en >= (${desde}::date)::timestamp at time zone ${zona}
              and creado_en < ((${hasta}::date) + 1)::timestamp at time zone ${zona}
            group by 1 order by 1`);

          const ant = q.comparar === '1' ? periodoAnterior(desde, hasta) : null;
          return {
            filtros: { ...q, zonaHoraria: zona },
            resumen: await resumen(desde, hasta),
            anterior: ant ? { ...ant, resumen: await resumen(ant.desde, ant.hasta) } : null,
            serie: [...serie],
            porEstado,
            porTema,
            porCanal,
            porArea,
            porPrioridad,
            porOperadora: operadoras.map((o, i) => ({
              clave: `operadora_${i + 1}`,
              etiqueta: `Operadora ${i + 1}`,
              cantidad: o.cantidad,
              resueltas: o.resueltas,
            })),
            mapaCalor: [...mapaCalor],
            dispersion: [...dispersion],
            histograma: histograma.map((h) => ({ tramo: h.tramo, cantidad: h.cantidad })),
            avisos: {
              total: avisosPorEstado.reduce((s, a) => s + a.cantidad, 0),
              porEstado: [...avisosPorEstado],
            },
            altas: [...altas],
          };
        }),
      );
    },
  );
  return router;
}
