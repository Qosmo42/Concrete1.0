import * as e from '@plataforma/db';
import { enmascararDni } from '@plataforma/db';
import { tienePermiso } from '@plataforma/domain';
import { asc, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import type { Contexto } from '../contexto';
import { exigirRol, ROLES_ATENCION, requiereSesion, sesionDe } from '../sesion';

export function rutasDeAfiliados(ctx: Contexto) {
  const router = Router();
  const guardas = [
    requiereSesion(ctx.entorno.SESSION_SECRET, ctx.ahora),
    exigirRol(...ROLES_ATENCION),
  ];

  router.get('/afiliados', ...guardas, async (pedido, respuesta) => {
    const { q } = z.object({ q: z.string().trim().default('') }).parse(pedido.query);
    const { orgId } = sesionDe(respuesta);
    const filas = await ctx.acceso.withOrg(orgId, (tx) => {
      const digitos = q.replace(/\D/g, '');
      const condiciones = [
        ilike(e.afiliados.nombre, `%${q}%`),
        ilike(e.afiliados.numero, `%${q}%`),
      ];
      // El DNI se busca por su hash: nunca se descifra para buscar.
      if (digitos.length >= 7)
        condiciones.push(eq(e.afiliados.dniHash, ctx.cifrador.hashBuscable(orgId, digitos)));
      return tx
        .select({
          id: e.afiliados.id,
          numero: e.afiliados.numero,
          nombre: e.afiliados.nombre,
          empleador: e.afiliados.empleador,
          zona: e.afiliados.zona,
          estado: e.afiliados.estado,
        })
        .from(e.afiliados)
        .where(q === '' ? undefined : or(...condiciones))
        .orderBy(asc(e.afiliados.nombre))
        .limit(50);
    });
    respuesta.json(filas);
  });

  router.get('/afiliados/:id', ...guardas, async (pedido, respuesta) => {
    const id = z.string().uuid().parse(pedido.params.id);
    const sesion = sesionDe(respuesta);
    const ficha = await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      const [a] = await tx
        .select({
          id: e.afiliados.id,
          numero: e.afiliados.numero,
          nombre: e.afiliados.nombre,
          empleador: e.afiliados.empleador,
          zona: e.afiliados.zona,
          estado: e.afiliados.estado,
          fechaAfiliacion: e.afiliados.fechaAfiliacion,
          preferenciaContacto: e.afiliados.preferenciaContacto,
          email: e.afiliados.email,
          dni: ctx.cifrador.descifrar(e.afiliados.dniCif),
        })
        .from(e.afiliados)
        .where(eq(e.afiliados.id, id));
      if (!a) return null;
      const contactos = await tx.select().from(e.contactos).where(eq(e.contactos.afiliadoId, id));
      const ids = contactos.map((c) => c.id);
      const registros = ids.length
        ? await tx
            .select()
            .from(e.consentimientos)
            .where(inArray(e.consentimientos.contactoId, ids))
            .orderBy(desc(e.consentimientos.creadoEn))
        : [];
      const consultas = ids.length
        ? await tx
            .select({
              id: e.consultas.id,
              conversacionId: e.consultas.conversacionId,
              estado: e.consultas.estado,
              prioridad: e.consultas.prioridad,
              tema: e.temas.nombre,
              creadoEn: e.consultas.creadoEn,
              reabiertaVeces: e.consultas.reabiertaVeces,
            })
            .from(e.consultas)
            .innerJoin(e.conversaciones, eq(e.conversaciones.id, e.consultas.conversacionId))
            .leftJoin(e.temas, eq(e.temas.id, e.consultas.temaId))
            .where(inArray(e.conversaciones.contactoId, ids))
            .orderBy(desc(e.consultas.creadoEn))
        : [];
      const avisos = ids.length
        ? await tx
            .select({
              id: e.avisos.id,
              titulo: e.avisos.titulo,
              estado: e.avisoDestinatarios.estado,
              creadoEn: e.avisos.creadoEn,
            })
            .from(e.avisoDestinatarios)
            .innerJoin(e.avisos, eq(e.avisos.id, e.avisoDestinatarios.avisoId))
            .where(inArray(e.avisoDestinatarios.contactoId, ids))
            .orderBy(desc(e.avisos.creadoEn))
        : [];
      const historial = await tx
        .select()
        .from(e.afiliadosHistorial)
        .where(eq(e.afiliadosHistorial.afiliadoId, id))
        .orderBy(desc(e.afiliadosHistorial.creadoEn))
        .limit(20);
      await tx.insert(e.auditoria).values({
        orgId: sesion.orgId,
        usuarioId: sesion.usuarioId,
        accion: 'afiliado.abrir_ficha',
        entidad: 'afiliados',
        entidadId: id,
      });
      const regs = registros.map((c) => ({
        tipo: c.tipo,
        accion: c.accion,
        origen: c.origen,
        versionTexto: c.versionTexto,
        creadaEn: c.creadoEn,
        mensajeIdMeta: c.mensajeIdMeta,
      }));
      return {
        afiliado: { ...a, dni: enmascararDni(a.dni) },
        canales: contactos.map((c) => ({
          id: c.id,
          canal: c.canal,
          validado: c.estadoValidacion === 'validado',
        })),
        permisos: {
          atencion: tienePermiso(regs, 'atencion'),
          avisos: tienePermiso(regs, 'avisos'),
        },
        consentimientos: registros.map((c) => ({
          id: c.id,
          tipo: c.tipo,
          accion: c.accion,
          origen: c.origen,
          versionTexto: c.versionTexto,
          creadoEn: c.creadoEn,
        })),
        consultas,
        avisos,
        historial: historial.map((h) => ({
          id: h.id,
          campo: h.campo,
          anterior: h.valorAnterior,
          nuevo: h.valorNuevo,
          creadoEn: h.creadoEn,
        })),
      };
    });
    if (!ficha) {
      respuesta
        .status(404)
        .json({ codigo: 'NO_ENCONTRADO', mensaje: 'No se encontró a la persona.' });
      return;
    }
    respuesta.json(ficha);
  });

  return router;
}
