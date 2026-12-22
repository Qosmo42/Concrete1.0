import * as e from '@plataforma/db';
import {
  esHexValido,
  etiquetasUiSchema,
  TIPOS_CONSENTIMIENTO,
  TIPOS_PLAZO,
} from '@plataforma/shared';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import type { Contexto } from '../contexto';
import { exigirRol, requiereSesion, sesionDe } from '../sesion';

const hex = z.string().refine(esHexValido, 'Color inválido');
const hora = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/);

export function rutasDeConfiguracion(ctx: Contexto) {
  const router = Router();
  const admin = [requiereSesion(ctx.entorno.SESSION_SECRET, ctx.ahora), exigirRol('admin')];
  const registrar = (tx: e.Tx, orgId: string, usuarioId: string, accion: string) =>
    tx.insert(e.auditoria).values({ orgId, usuarioId, accion, entidad: 'configuracion' });

  router.get('/configuracion', ...admin, async (_pedido, respuesta) => {
    const { orgId } = sesionDe(respuesta);
    respuesta.json(
      await ctx.acceso.withOrg(orgId, async (tx) => {
        const [org] = await tx.select().from(e.organizaciones);
        const [atencion] = await tx.select().from(e.configuracionAtencion);
        return {
          marca: {
            nombre: org?.nombre,
            nombreProducto: org?.nombreProducto,
            logoUrl: org?.logoUrl,
            faviconUrl: org?.faviconUrl,
            colorPrincipal: org?.colorPrincipal,
            colorAcento: org?.colorAcento,
            zonaHoraria: org?.zonaHoraria,
            etiquetasUi: org?.etiquetasUi,
          },
          atencion,
          areas: await tx.select().from(e.areas).orderBy(asc(e.areas.nombre)),
          temas: await tx.select().from(e.temas).orderBy(asc(e.temas.orden)),
          horarios: await tx
            .select()
            .from(e.horarios)
            .orderBy(asc(e.horarios.diaSemana), asc(e.horarios.desde)),
          rapidas: await tx
            .select()
            .from(e.respuestasRapidas)
            .orderBy(asc(e.respuestasRapidas.atajo)),
          textos: await tx
            .select()
            .from(e.textosConsentimiento)
            .orderBy(desc(e.textosConsentimiento.version)),
        };
      }),
    );
  });

  router.put('/configuracion/marca', ...admin, async (pedido, respuesta) => {
    const datos = z
      .object({
        nombre: z.string().trim().min(1).max(120),
        nombreProducto: z.string().trim().max(80).nullable(),
        logoUrl: z.string().max(200_000).nullable(),
        faviconUrl: z.string().max(200_000).nullable(),
        colorPrincipal: hex,
        colorAcento: hex,
        zonaHoraria: z.string().min(3).max(64),
        etiquetasUi: etiquetasUiSchema,
      })
      .parse(pedido.body);
    new Intl.DateTimeFormat('es-AR', { timeZone: datos.zonaHoraria });
    const sesion = sesionDe(respuesta);
    await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      await tx.update(e.organizaciones).set({
        ...datos,
        nombreProducto: datos.nombreProducto || null,
        actualizadoEn: ctx.ahora(),
      });
      await registrar(tx, sesion.orgId, sesion.usuarioId, 'configuracion.marca');
    });
    respuesta.json({ ok: true });
  });

  router.put('/configuracion/atencion', ...admin, async (pedido, respuesta) => {
    const datos = z
      .object({
        textoBienvenida: z.string().max(1000),
        mensajeFueraDeHorario: z.string().max(1000),
        telefonoUrgencias: z.string().max(40).nullable(),
        cupoAvisosMensual: z.number().int().min(0).max(1_000_000),
        diasReapertura: z.number().int().min(1).max(60),
        diasCierreAutomatico: z.number().int().min(1).max(60),
      })
      .parse(pedido.body);
    const sesion = sesionDe(respuesta);
    await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      await tx.update(e.configuracionAtencion).set(datos);
      await registrar(tx, sesion.orgId, sesion.usuarioId, 'configuracion.atencion');
    });
    respuesta.json({ ok: true });
  });

  router.put('/configuracion/temas/:id', ...admin, async (pedido, respuesta) => {
    const id = z.string().uuid().parse(pedido.params.id);
    const datos = z
      .object({
        plazoHoras: z.number().int().min(1).max(2000).nullable(),
        tipoPlazo: z.enum(TIPOS_PLAZO).nullable(),
        areaId: z.string().uuid().nullable(),
      })
      .parse(pedido.body);
    const sesion = sesionDe(respuesta);
    await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      await tx.update(e.temas).set(datos).where(eq(e.temas.id, id));
      await registrar(tx, sesion.orgId, sesion.usuarioId, 'configuracion.tema');
    });
    respuesta.json({ ok: true });
  });

  router.post('/configuracion/areas', ...admin, async (pedido, respuesta) => {
    const datos = z
      .object({
        nombre: z.string().trim().min(1).max(80),
        emailAviso: z.string().email().nullable(),
      })
      .parse(pedido.body);
    const sesion = sesionDe(respuesta);
    await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      await tx.insert(e.areas).values({ orgId: sesion.orgId, ...datos });
      await registrar(tx, sesion.orgId, sesion.usuarioId, 'configuracion.area');
    });
    respuesta.status(201).json({ ok: true });
  });

  router.put('/configuracion/horarios', ...admin, async (pedido, respuesta) => {
    const tramos = z
      .array(
        z
          .object({ diaSemana: z.number().int().min(0).max(6), desde: hora, hasta: hora })
          .refine((t) => t.desde < t.hasta, 'Rango inválido'),
      )
      .max(40)
      .parse(pedido.body);
    const sesion = sesionDe(respuesta);
    await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      await tx.delete(e.horarios);
      if (tramos.length)
        await tx.insert(e.horarios).values(tramos.map((t) => ({ orgId: sesion.orgId, ...t })));
      await registrar(tx, sesion.orgId, sesion.usuarioId, 'configuracion.horarios');
    });
    respuesta.json({ ok: true });
  });

  router.post('/configuracion/rapidas', ...admin, async (pedido, respuesta) => {
    const datos = z
      .object({
        atajo: z
          .string()
          .trim()
          .regex(/^[a-z0-9-]{1,30}$/),
        texto: z.string().trim().min(1).max(1000),
      })
      .parse(pedido.body);
    const sesion = sesionDe(respuesta);
    await ctx.acceso.withOrg(sesion.orgId, (tx) =>
      tx.insert(e.respuestasRapidas).values({ orgId: sesion.orgId, ...datos }),
    );
    respuesta.status(201).json({ ok: true });
  });

  router.delete('/configuracion/rapidas/:id', ...admin, async (pedido, respuesta) => {
    const id = z.string().uuid().parse(pedido.params.id);
    const { orgId } = sesionDe(respuesta);
    await ctx.acceso.withOrg(orgId, (tx) =>
      tx.delete(e.respuestasRapidas).where(eq(e.respuestasRapidas.id, id)),
    );
    respuesta.json({ ok: true });
  });

  // Los textos de consentimiento se versionan: cada cambio crea una versión nueva y las
  // anteriores quedan para saber qué texto aceptó cada persona.
  router.post('/configuracion/textos', ...admin, async (pedido, respuesta) => {
    const datos = z
      .object({ tipo: z.enum(TIPOS_CONSENTIMIENTO), texto: z.string().trim().min(10).max(4000) })
      .parse(pedido.body);
    const sesion = sesionDe(respuesta);
    const version = await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      const [{ ultima } = { ultima: 0 }] = await tx
        .select({ ultima: sql<number>`coalesce(max(${e.textosConsentimiento.version}), 0)::int` })
        .from(e.textosConsentimiento)
        .where(and(eq(e.textosConsentimiento.tipo, datos.tipo)));
      await tx
        .insert(e.textosConsentimiento)
        .values({ orgId: sesion.orgId, tipo: datos.tipo, version: ultima + 1, texto: datos.texto });
      await registrar(tx, sesion.orgId, sesion.usuarioId, 'configuracion.texto_consentimiento');
      return ultima + 1;
    });
    respuesta.status(201).json({ version });
  });

  return router;
}
