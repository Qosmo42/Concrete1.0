import * as e from '@plataforma/db';
import { graficoGuardadoEntrada } from '@plataforma/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import type { Contexto } from '../contexto';
import { exigirRol, requiereSesion, sesionDe } from '../sesion';

// Gráficos propios de Indicadores: cada persona ve y edita solo los suyos (RLS aísla la organización).
const noEncontrado = { codigo: 'NO_ENCONTRADO', mensaje: 'No se encontró lo que buscabas.' };

export function rutasDeGraficos(ctx: Contexto) {
  const router = Router();
  const permisos = [
    requiereSesion(ctx.entorno.SESSION_SECRET, ctx.ahora),
    exigirRol('admin', 'operadora', 'suplente', 'comision'),
  ];
  const propios = (usuarioId: string) => eq(e.graficosGuardados.usuarioId, usuarioId);
  const forma = (f: typeof e.graficosGuardados.$inferSelect) => ({
    id: f.id,
    titulo: f.titulo,
    medida: f.medida,
    tipo: f.tipo,
  });

  router.get('/indicadores/graficos', ...permisos, async (_pedido, respuesta) => {
    const { orgId, usuarioId } = sesionDe(respuesta);
    const filas = await ctx.acceso.withOrg(orgId, (tx) =>
      tx
        .select()
        .from(e.graficosGuardados)
        .where(propios(usuarioId))
        .orderBy(asc(e.graficosGuardados.orden), asc(e.graficosGuardados.creadoEn)),
    );
    respuesta.json(filas.map(forma));
  });

  router.post('/indicadores/graficos', ...permisos, async (pedido, respuesta) => {
    const datos = graficoGuardadoEntrada.parse(pedido.body);
    const { orgId, usuarioId } = sesionDe(respuesta);
    const [fila] = await ctx.acceso.withOrg(orgId, (tx) =>
      tx
        .insert(e.graficosGuardados)
        .values({
          orgId,
          usuarioId,
          ...datos,
          orden: sql`(select coalesce(max(orden), 0) + 1 from graficos_guardados where usuario_id = ${usuarioId}::uuid)`,
        })
        .returning(),
    );
    respuesta.status(201).json(fila ? forma(fila) : null);
  });

  router.put('/indicadores/graficos/:id', ...permisos, async (pedido, respuesta) => {
    const id = z.string().uuid().parse(pedido.params.id);
    const datos = graficoGuardadoEntrada.parse(pedido.body);
    const { orgId, usuarioId } = sesionDe(respuesta);
    const [fila] = await ctx.acceso.withOrg(orgId, (tx) =>
      tx
        .update(e.graficosGuardados)
        .set({ ...datos, actualizadoEn: ctx.ahora() })
        .where(and(eq(e.graficosGuardados.id, id), propios(usuarioId)))
        .returning(),
    );
    if (!fila) {
      respuesta.status(404).json(noEncontrado);
      return;
    }
    respuesta.json(forma(fila));
  });

  router.delete('/indicadores/graficos/:id', ...permisos, async (pedido, respuesta) => {
    const id = z.string().uuid().parse(pedido.params.id);
    const { orgId, usuarioId } = sesionDe(respuesta);
    const borradas = await ctx.acceso.withOrg(orgId, (tx) =>
      tx
        .delete(e.graficosGuardados)
        .where(and(eq(e.graficosGuardados.id, id), propios(usuarioId)))
        .returning({ id: e.graficosGuardados.id }),
    );
    if (borradas.length === 0) {
      respuesta.status(404).json(noEncontrado);
      return;
    }
    respuesta.json({ ok: true });
  });

  return router;
}
