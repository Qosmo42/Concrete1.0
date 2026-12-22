import * as e from '@plataforma/db';
import {
  CupoAgotado,
  cupoRestante,
  destinatariosDeAviso,
  type RegistroConsentimiento,
} from '@plataforma/domain';
import { and, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import type { Contexto } from '../contexto';
import { exigirRol, requiereSesion, sesionDe } from '../sesion';

const render = (cuerpo: string, valores: string[]) =>
  cuerpo.replace(/\{\{(\d+)\}\}/g, (_m, n: string) => valores[Number(n) - 1] ?? '');

const primeroDelMes = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

export function rutasDeAvisos(ctx: Contexto) {
  const router = Router();
  const guardas = [
    requiereSesion(ctx.entorno.SESSION_SECRET, ctx.ahora),
    exigirRol('admin', 'operadora'),
  ];

  async function cupo(tx: e.Tx, ahora: Date) {
    const [conf] = await tx.select().from(e.configuracionAtencion);
    const [{ usados } = { usados: 0 }] = await tx
      .select({ usados: sql<number>`count(*)::int` })
      .from(e.avisoDestinatarios)
      .innerJoin(e.avisos, eq(e.avisos.id, e.avisoDestinatarios.avisoId))
      .where(
        and(
          eq(e.avisos.cuentaCupo, true),
          ne(e.avisoDestinatarios.estado, 'omitido'),
          gte(e.avisoDestinatarios.creadoEn, primeroDelMes(ahora)),
        ),
      );
    const mensual = conf?.cupoAvisosMensual ?? 0;
    return {
      mensual,
      usados,
      restante: cupoRestante({ cupoMensual: mensual, usadosEnElMes: usados }),
    };
  }

  // Contactos de WhatsApp que pueden recibir el aviso: permiso de avisos vigente y afiliación activa.
  async function elegibles(tx: e.Tx, filtro: { zona?: string; empleador?: string }) {
    const filas = await tx
      .select({ contacto: e.contactos, afiliado: e.afiliados })
      .from(e.contactos)
      .innerJoin(e.afiliados, eq(e.afiliados.id, e.contactos.afiliadoId))
      .where(
        and(
          eq(e.contactos.canal, 'whatsapp'),
          filtro.zona ? eq(e.afiliados.zona, filtro.zona) : undefined,
          filtro.empleador ? eq(e.afiliados.empleador, filtro.empleador) : undefined,
        ),
      );
    const ids = filas.map((f) => f.contacto.id);
    const registros = ids.length
      ? await tx.select().from(e.consentimientos).where(inArray(e.consentimientos.contactoId, ids))
      : [];
    const porContacto = new Map<string, RegistroConsentimiento[]>();
    for (const r of registros) {
      const lista = porContacto.get(r.contactoId) ?? [];
      lista.push({
        tipo: r.tipo,
        accion: r.accion,
        origen: r.origen,
        versionTexto: r.versionTexto,
        creadaEn: r.creadoEn,
        mensajeIdMeta: r.mensajeIdMeta,
      });
      porContacto.set(r.contactoId, lista);
    }
    const aptos = new Set(
      destinatariosDeAviso(
        filas.map((f) => ({
          id: f.contacto.id,
          registros: porContacto.get(f.contacto.id) ?? [],
          afiliadoActivo: f.afiliado.estado === 'activo',
        })),
      ),
    );
    return { total: filas.length, aptos: filas.filter((f) => aptos.has(f.contacto.id)) };
  }

  router.get('/avisos', ...guardas, async (_pedido, respuesta) => {
    const { orgId } = sesionDe(respuesta);
    respuesta.json(
      await ctx.acceso.withOrg(orgId, async (tx) => ({
        cupo: await cupo(tx, ctx.ahora()),
        plantillas: await tx
          .select()
          .from(e.plantillas)
          .where(eq(e.plantillas.estadoAprobacion, 'aprobada')),
        zonas: (await tx.selectDistinct({ zona: e.afiliados.zona }).from(e.afiliados))
          .map((z) => z.zona)
          .filter(Boolean),
        avisos: await tx
          .select({
            id: e.avisos.id,
            titulo: e.avisos.titulo,
            estado: e.avisos.estado,
            creadoEn: e.avisos.creadoEn,
            programadoPara: e.avisos.programadoPara,
            destinatarios: sql<number>`(select count(*) from aviso_destinatarios d where d.aviso_id = ${e.avisos.id})::int`,
            leidos: sql<number>`(select count(*) from aviso_destinatarios d where d.aviso_id = ${e.avisos.id} and d.estado = 'leido')::int`,
            fallidos: sql<number>`(select count(*) from aviso_destinatarios d where d.aviso_id = ${e.avisos.id} and d.estado = 'fallido')::int`,
          })
          .from(e.avisos)
          .orderBy(desc(e.avisos.creadoEn)),
      })),
    );
  });

  router.get('/avisos/previa', ...guardas, async (pedido, respuesta) => {
    const f = z
      .object({ zona: z.string().optional(), empleador: z.string().optional() })
      .parse(pedido.query);
    const { orgId } = sesionDe(respuesta);
    respuesta.json(
      await ctx.acceso.withOrg(orgId, async (tx) => {
        const { total, aptos } = await elegibles(tx, f);
        return {
          total,
          conPermiso: aptos.length,
          sinPermiso: total - aptos.length,
          cupo: await cupo(tx, ctx.ahora()),
        };
      }),
    );
  });

  router.post('/avisos', ...guardas, async (pedido, respuesta) => {
    const datos = z
      .object({
        titulo: z.string().trim().min(1).max(120),
        plantillaId: z.string().uuid(),
        valor: z.string().trim().min(1).max(200),
        zona: z.string().optional(),
        empleador: z.string().optional(),
      })
      .parse(pedido.body);
    const sesion = sesionDe(respuesta);
    const ahora = ctx.ahora();
    const resultado = await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      const [plantilla] = await tx
        .select()
        .from(e.plantillas)
        .where(eq(e.plantillas.id, datos.plantillaId));
      if (plantilla?.estadoAprobacion !== 'aprobada') return null;
      const { aptos } = await elegibles(tx, datos);
      // Marketing consume el cupo; utilidad no (pendiente de confirmar con la política de Meta).
      const cuentaCupo = plantilla.categoria === 'marketing';
      const estado = await cupo(tx, ahora);
      if (cuentaCupo && aptos.length > estado.restante) throw new CupoAgotado();
      const avisoId = crypto.randomUUID();
      await tx.insert(e.avisos).values({
        id: avisoId,
        orgId: sesion.orgId,
        titulo: datos.titulo,
        plantillaId: plantilla.id,
        valoresVariables: { valor: datos.valor },
        estado: 'enviando',
        cuentaCupo,
        creadoPor: sesion.usuarioId,
      });
      const [cuenta] = await tx
        .select()
        .from(e.cuentasCanal)
        .where(eq(e.cuentasCanal.canal, 'whatsapp'));
      for (const { contacto, afiliado } of aptos) {
        const texto = render(plantilla.cuerpo, [afiliado.nombre.split(' ')[0] ?? '', datos.valor]);
        const claveIdempotencia = `aviso-${avisoId}-${contacto.id}`;
        const r = await ctx.adaptadores.whatsapp.enviar({
          canal: 'whatsapp',
          cuentaExterna: cuenta?.idExterno ?? '',
          idContacto: contacto.idCanal,
          texto,
          claveIdempotencia,
        });
        void r;
        await tx
          .insert(e.avisoDestinatarios)
          .values({ orgId: sesion.orgId, avisoId, contactoId: contacto.id, estado: 'enviado' });
      }
      await tx.update(e.avisos).set({ estado: 'enviado' }).where(eq(e.avisos.id, avisoId));
      await tx.insert(e.auditoria).values({
        orgId: sesion.orgId,
        usuarioId: sesion.usuarioId,
        accion: 'aviso.enviar',
        entidad: 'avisos',
        entidadId: avisoId,
      });
      return { id: avisoId, enviados: aptos.length };
    });
    if (!resultado) {
      respuesta
        .status(404)
        .json({ codigo: 'NO_ENCONTRADO', mensaje: 'La plantilla no existe o no está aprobada.' });
      return;
    }
    respuesta.status(201).json(resultado);
  });

  return router;
}
