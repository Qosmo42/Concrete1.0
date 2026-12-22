import * as e from '@plataforma/db';
import { aDominio, cargarCalendario, guardarConsulta, registrarTransicion } from '@plataforma/db';
import {
  type Derivacion,
  derivarConsulta,
  registrarRespuestaArea,
  revisarYEnviar,
  transicionar,
} from '@plataforma/domain';
import type { Canal } from '@plataforma/shared';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import type { Contexto } from '../contexto';
import { enviarSaliente } from '../entrante';
import { exigirRol, ROLES_ATENCION, requiereSesion, sesionDe } from '../sesion';

const aDerivacion = (d: typeof e.derivaciones.$inferSelect): Derivacion => ({
  areaId: d.areaId,
  responsableId: d.responsableId,
  nota: d.nota,
  respuesta: d.respuesta,
  respondidaEn: d.respondidaEn,
  revisadaPor: d.revisadaPor,
  revisadaEn: d.revisadaEn,
  plazoVenceEn: d.plazoVenceEn,
  creadaEn: d.creadoEn,
});

const noEncontrado = { codigo: 'NO_ENCONTRADO', mensaje: 'No se encontró lo que buscabas.' };

export function rutasDeDerivacion(ctx: Contexto) {
  const router = Router();
  const sesionOk = requiereSesion(ctx.entorno.SESSION_SECRET, ctx.ahora);
  const atencion = [sesionOk, exigirRol(...ROLES_ATENCION)];
  const area = [sesionOk, exigirRol('area', 'admin')];

  router.get('/areas', ...atencion, async (_pedido, respuesta) => {
    const { orgId } = sesionDe(respuesta);
    respuesta.json(
      await ctx.acceso.withOrg(orgId, (tx) =>
        tx
          .select({ id: e.areas.id, nombre: e.areas.nombre })
          .from(e.areas)
          .orderBy(asc(e.areas.nombre)),
      ),
    );
  });

  router.get('/temas', ...atencion, async (_pedido, respuesta) => {
    const { orgId } = sesionDe(respuesta);
    respuesta.json(
      await ctx.acceso.withOrg(orgId, (tx) =>
        tx
          .select({ id: e.temas.id, nombre: e.temas.nombre })
          .from(e.temas)
          .where(eq(e.temas.activo, true))
          .orderBy(asc(e.temas.orden)),
      ),
    );
  });

  // Derivar a un área: la nota es obligatoria y el plazo sale del tema.
  router.post('/consultas/:id/derivar', ...atencion, async (pedido, respuesta) => {
    const id = z.string().uuid().parse(pedido.params.id);
    const datos = z
      .object({ areaId: z.string().uuid(), nota: z.string().trim().min(1).max(2000) })
      .parse(pedido.body);
    const sesion = sesionDe(respuesta);
    const ahora = ctx.ahora();
    const conversacionId = await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      const [fila] = await tx.select().from(e.consultas).where(eq(e.consultas.id, id));
      if (!fila) return null;
      const [areaFila] = await tx.select().from(e.areas).where(eq(e.areas.id, datos.areaId));
      if (!areaFila) return null;
      const [tema] = fila.temaId
        ? await tx.select().from(e.temas).where(eq(e.temas.id, fila.temaId))
        : [];
      const consulta = aDominio(fila);
      const { consulta: derivada, derivacion } = derivarConsulta({
        consulta,
        areaId: datos.areaId,
        responsableId: null,
        nota: datos.nota,
        plazoHoras: tema?.plazoHoras ?? null,
        tipoPlazo: tema?.tipoPlazo ?? null,
        ahora,
        calendario: await cargarCalendario(tx),
      });
      await guardarConsulta(tx, {
        ...derivada,
        plazoVenceEn: derivacion.plazoVenceEn ?? derivada.plazoVenceEn,
      });
      await tx.insert(e.derivaciones).values({
        orgId: sesion.orgId,
        consultaId: id,
        areaId: datos.areaId,
        nota: derivacion.nota,
        plazoVenceEn: derivacion.plazoVenceEn,
        creadoEn: ahora,
      });
      await registrarTransicion(
        tx,
        sesion.orgId,
        id,
        consulta.estado,
        'derivada',
        sesion.usuarioId,
        'derivación',
      );
      await tx.insert(e.auditoria).values({
        orgId: sesion.orgId,
        usuarioId: sesion.usuarioId,
        accion: 'consulta.derivar',
        entidad: 'consultas',
        entidadId: id,
      });
      return fila.conversacionId;
    });
    if (!conversacionId) {
      respuesta.status(404).json(noEncontrado);
      return;
    }
    ctx.emitir(sesion.orgId, 'bandeja:cambio', { conversacionId });
    respuesta.status(201).json({ ok: true });
  });

  router.post('/consultas/:id/tema', ...atencion, async (pedido, respuesta) => {
    const id = z.string().uuid().parse(pedido.params.id);
    const { temaId } = z.object({ temaId: z.string().uuid() }).parse(pedido.body);
    const { orgId } = sesionDe(respuesta);
    const conversacionId = await ctx.acceso.withOrg(orgId, async (tx) => {
      const [fila] = await tx.select().from(e.consultas).where(eq(e.consultas.id, id));
      const [tema] = await tx.select().from(e.temas).where(eq(e.temas.id, temaId));
      if (!fila || !tema) return null;
      await tx
        .update(e.consultas)
        .set({ temaId, areaId: fila.areaId ?? tema.areaId })
        .where(eq(e.consultas.id, id));
      return fila.conversacionId;
    });
    if (!conversacionId) {
      respuesta.status(404).json(noEncontrado);
      return;
    }
    ctx.emitir(orgId, 'bandeja:cambio', { conversacionId });
    respuesta.json({ ok: true });
  });

  // La suplente (o quien cubre) toma una consulta que estaba a cargo de otra persona.
  router.post('/consultas/:id/tomar', ...atencion, async (pedido, respuesta) => {
    const id = z.string().uuid().parse(pedido.params.id);
    const sesion = sesionDe(respuesta);
    const conversacionId = await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      const [fila] = await tx.select().from(e.consultas).where(eq(e.consultas.id, id));
      if (!fila || fila.estado === 'cerrada' || fila.estado === 'resuelta') return null;
      await tx
        .update(e.consultas)
        .set({ responsableId: sesion.usuarioId })
        .where(eq(e.consultas.id, id));
      await tx.insert(e.auditoria).values({
        orgId: sesion.orgId,
        usuarioId: sesion.usuarioId,
        accion: 'consulta.tomar',
        entidad: 'consultas',
        entidadId: id,
      });
      return fila.conversacionId;
    });
    if (!conversacionId) {
      respuesta.status(404).json(noEncontrado);
      return;
    }
    ctx.emitir(sesion.orgId, 'bandeja:cambio', { conversacionId });
    respuesta.json({ ok: true });
  });

  router.post('/consultas/:id/resolver', ...atencion, async (pedido, respuesta) => {
    const id = z.string().uuid().parse(pedido.params.id);
    const sesion = sesionDe(respuesta);
    const conversacionId = await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      const [fila] = await tx.select().from(e.consultas).where(eq(e.consultas.id, id));
      if (!fila) return null;
      const resuelta = transicionar(aDominio(fila), 'resuelta', ctx.ahora());
      await guardarConsulta(tx, resuelta);
      await registrarTransicion(tx, sesion.orgId, id, fila.estado, 'resuelta', sesion.usuarioId);
      return fila.conversacionId;
    });
    if (!conversacionId) {
      respuesta.status(404).json(noEncontrado);
      return;
    }
    ctx.emitir(sesion.orgId, 'bandeja:cambio', { conversacionId });
    respuesta.json({ ok: true });
  });

  // Revisión: la operadora lee la respuesta del área, la ajusta y la envía al afiliado.
  router.post('/consultas/:id/revisar', ...atencion, async (pedido, respuesta) => {
    const id = z.string().uuid().parse(pedido.params.id);
    const datos = z
      .object({ texto: z.string().trim().min(1).max(4000), resolver: z.boolean() })
      .parse(pedido.body);
    const sesion = sesionDe(respuesta);
    const ahora = ctx.ahora();
    const conversacionId = await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      const [fila] = await tx.select().from(e.consultas).where(eq(e.consultas.id, id));
      if (!fila) return null;
      const derivs = await tx
        .select()
        .from(e.derivaciones)
        .where(eq(e.derivaciones.consultaId, id))
        .orderBy(asc(e.derivaciones.creadoEn));
      const ultima = derivs.at(-1);
      if (!ultima) return null;
      const { consulta, derivacion } = revisarYEnviar({
        consulta: aDominio(fila),
        derivacion: aDerivacion(ultima),
        revisorId: sesion.usuarioId,
        ahora,
        resolver: datos.resolver,
      });
      const [conv] = await tx
        .select()
        .from(e.conversaciones)
        .where(eq(e.conversaciones.id, fila.conversacionId));
      const [contacto] = conv
        ? await tx.select().from(e.contactos).where(eq(e.contactos.id, conv.contactoId))
        : [];
      if (!conv || !contacto) return null;
      await enviarSaliente(ctx, tx, sesion.orgId, {
        conversacionId: conv.id,
        canal: conv.canal as Canal,
        idContactoCanal: contacto.idCanal,
        texto: datos.texto,
        origen: 'panel',
        consultaId: id,
      });
      await tx
        .update(e.derivaciones)
        .set({ revisadaPor: derivacion.revisadaPor, revisadaEn: derivacion.revisadaEn })
        .where(eq(e.derivaciones.id, ultima.id));
      await guardarConsulta(tx, consulta);
      await registrarTransicion(
        tx,
        sesion.orgId,
        id,
        fila.estado,
        consulta.estado,
        sesion.usuarioId,
        'revisión y envío',
      );
      return fila.conversacionId;
    });
    if (!conversacionId) {
      respuesta.status(404).json(noEncontrado);
      return;
    }
    ctx.emitir(sesion.orgId, 'bandeja:cambio', { conversacionId });
    respuesta.json({ ok: true });
  });

  // Panel del área: solo ve lo derivado a su área, con la nota, sin el resto de la conversación.
  router.get('/area/derivaciones', ...area, async (_pedido, respuesta) => {
    const sesion = sesionDe(respuesta);
    const filas = await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      const cond =
        sesion.rol === 'area' && sesion.areaId
          ? and(eq(e.derivaciones.areaId, sesion.areaId))
          : undefined;
      return tx
        .select({
          id: e.derivaciones.id,
          consultaId: e.derivaciones.consultaId,
          nota: e.derivaciones.nota,
          respuesta: e.derivaciones.respuesta,
          plazoVenceEn: e.derivaciones.plazoVenceEn,
          creadoEn: e.derivaciones.creadoEn,
          estado: e.consultas.estado,
          tema: e.temas.nombre,
          area: e.areas.nombre,
        })
        .from(e.derivaciones)
        .innerJoin(e.consultas, eq(e.consultas.id, e.derivaciones.consultaId))
        .innerJoin(e.areas, eq(e.areas.id, e.derivaciones.areaId))
        .leftJoin(e.temas, eq(e.temas.id, e.consultas.temaId))
        .where(cond)
        .orderBy(asc(e.derivaciones.creadoEn));
    });
    respuesta.json(filas);
  });

  router.post('/area/derivaciones/:id/responder', ...area, async (pedido, respuesta) => {
    const id = z.string().uuid().parse(pedido.params.id);
    const { texto } = z.object({ texto: z.string().trim().min(1).max(4000) }).parse(pedido.body);
    const sesion = sesionDe(respuesta);
    const ahora = ctx.ahora();
    const conversacionId = await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      const [d] = await tx
        .select()
        .from(e.derivaciones)
        .where(and(eq(e.derivaciones.id, id), isNull(e.derivaciones.respondidaEn)));
      if (!d) return null;
      if (sesion.rol === 'area' && d.areaId !== sesion.areaId) return null;
      const [fila] = await tx.select().from(e.consultas).where(eq(e.consultas.id, d.consultaId));
      if (!fila) return null;
      const { consulta, derivacion } = registrarRespuestaArea({
        consulta: aDominio(fila),
        derivacion: aDerivacion(d),
        respuesta: texto,
        ahora,
      });
      await tx
        .update(e.derivaciones)
        .set({
          respuesta: derivacion.respuesta,
          respondidaEn: derivacion.respondidaEn,
          responsableId: sesion.usuarioId,
        })
        .where(eq(e.derivaciones.id, id));
      await guardarConsulta(tx, consulta);
      await registrarTransicion(
        tx,
        sesion.orgId,
        fila.id,
        fila.estado,
        'respuesta_area',
        sesion.usuarioId,
      );
      return fila.conversacionId;
    });
    if (!conversacionId) {
      respuesta.status(404).json(noEncontrado);
      return;
    }
    ctx.emitir(sesion.orgId, 'bandeja:cambio', { conversacionId });
    respuesta.json({ ok: true });
  });

  return router;
}
