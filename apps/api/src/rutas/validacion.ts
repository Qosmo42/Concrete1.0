import { createHash, randomBytes } from 'node:crypto';
import * as e from '@plataforma/db';
import { soloDigitos } from '@plataforma/db';
import { evaluarValidacion, RESPUESTA_PUBLICA_VALIDACION } from '@plataforma/domain';
import { resolverEtiquetasUi } from '@plataforma/shared';
import { and, desc, eq } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import type { Contexto } from '../contexto';
import { enviarSaliente } from '../entrante';
import { exigirRol, ROLES_ATENCION, requiereSesion, sesionDe } from '../sesion';

const VALIDEZ_MS = 30 * 60_000;
const hashDeToken = (token: string) => createHash('sha256').update(token).digest('hex');
const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();

export function rutasDeValidacion(ctx: Contexto) {
  const router = Router();

  // La operadora genera el enlace; llega por el chat. Nunca se pide el DNI por el chat.
  router.post(
    '/conversaciones/:id/enlace-validacion',
    requiereSesion(ctx.entorno.SESSION_SECRET, ctx.ahora),
    exigirRol(...ROLES_ATENCION),
    async (pedido, respuesta) => {
      const id = z.string().uuid().parse(pedido.params.id);
      const sesion = sesionDe(respuesta);
      const ahora = ctx.ahora();
      const resultado = await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
        const [fila] = await tx
          .select({ conv: e.conversaciones, contacto: e.contactos })
          .from(e.conversaciones)
          .innerJoin(e.contactos, eq(e.contactos.id, e.conversaciones.contactoId))
          .where(eq(e.conversaciones.id, id));
        if (!fila) return null;
        const token = randomBytes(24).toString('base64url');
        await tx.insert(e.validaciones).values({
          orgId: sesion.orgId,
          contactoId: fila.contacto.id,
          tokenHash: hashDeToken(token),
          expiraEn: new Date(ahora.getTime() + VALIDEZ_MS),
        });
        await tx
          .update(e.contactos)
          .set({ estadoValidacion: 'pendiente' })
          .where(eq(e.contactos.id, fila.contacto.id));
        const enlace = `${ctx.entorno.PUBLIC_URL}/v/${token}`;
        await enviarSaliente(ctx, tx, sesion.orgId, {
          conversacionId: fila.conv.id,
          canal: fila.conv.canal,
          idContactoCanal: fila.contacto.idCanal,
          texto: `Para ayudarte mejor necesitamos validar tus datos. Entrá a este enlace (vale 30 minutos): ${enlace}`,
          origen: 'sistema',
          consultaId: null,
        });
        return { enlace };
      });
      if (!resultado) {
        respuesta
          .status(404)
          .json({ codigo: 'NO_ENCONTRADO', mensaje: 'La conversación no existe.' });
        return;
      }
      ctx.emitir(sesion.orgId, 'bandeja:cambio', { conversacionId: id });
      respuesta.status(201).json(resultado);
    },
  );

  // Página pública: lo mínimo para mostrar la marca y los textos. Nada del afiliado.
  router.get('/publico/validacion/:token', async (pedido, respuesta) => {
    const token = z.string().min(10).max(100).parse(pedido.params.token);
    const marca = await ctx.acceso.resolverValidacion(hashDeToken(token));
    if (!marca) {
      respuesta
        .status(404)
        .json({ codigo: 'ENLACE_INVALIDO', mensaje: 'Este enlace no es válido o ya venció.' });
      return;
    }
    const textos = await ctx.acceso.withOrg(marca.org_id, async (tx) => {
      const lista = await tx
        .select()
        .from(e.textosConsentimiento)
        .orderBy(desc(e.textosConsentimiento.version));
      const [conf] = await tx.select().from(e.configuracionAtencion);
      return {
        atencion: lista.find((t) => t.tipo === 'atencion') ?? null,
        avisos: lista.find((t) => t.tipo === 'avisos') ?? null,
        campo: conf?.campoValidacion ?? 'empleador',
      };
    });
    const etiquetas = resolverEtiquetasUi(marca.etiquetas_ui);
    respuesta.json({
      marca: {
        nombre: marca.nombre,
        nombreProducto: marca.nombre_producto ?? ctx.entorno.APP_NAME,
        logoUrl: marca.logo_url,
        colorPrincipal: marca.color_principal,
        colorAcento: marca.color_acento,
      },
      etiquetaCampo: textos.campo === 'zona' ? etiquetas.delegacion : etiquetas.empleador,
      textos: {
        atencion: textos.atencion && {
          version: textos.atencion.version,
          texto: textos.atencion.texto,
        },
        avisos: textos.avisos && { version: textos.avisos.version, texto: textos.avisos.texto },
      },
    });
  });

  router.post('/publico/validacion/:token', async (pedido, respuesta) => {
    const token = z.string().min(10).max(100).parse(pedido.params.token);
    const datos = z
      .object({
        dni: z.string().min(1).max(20),
        dato: z.string().min(1).max(120),
        permisoAtencion: z.literal(true),
        permisoAvisos: z.boolean(),
      })
      .parse(pedido.body);
    const ahora = ctx.ahora();
    const marca = await ctx.acceso.resolverValidacion(hashDeToken(token));
    // La respuesta es siempre la misma: no revela si el DNI existe ni si el enlace estaba vencido.
    const constante = { estado: RESPUESTA_PUBLICA_VALIDACION };
    if (!marca) {
      respuesta.json(constante);
      return;
    }
    const orgId = marca.org_id;
    await ctx.acceso.withOrg(orgId, async (tx) => {
      const [v] = await tx
        .select()
        .from(e.validaciones)
        .where(eq(e.validaciones.tokenHash, hashDeToken(token)));
      if (!v) return;
      const digitos = soloDigitos(datos.dni);
      const [conf] = await tx.select().from(e.configuracionAtencion);
      const [afiliado] = await tx
        .select()
        .from(e.afiliados)
        .where(eq(e.afiliados.dniHash, ctx.cifrador.hashBuscable(orgId, digitos)));
      const campo = conf?.campoValidacion === 'zona' ? afiliado?.zona : afiliado?.empleador;
      const coincide = Boolean(
        afiliado &&
          afiliado.estado === 'activo' &&
          campo &&
          normalizar(campo) === normalizar(datos.dato),
      );
      const evaluacion = evaluarValidacion({
        validacion: { expiraEn: v.expiraEn, usadoEn: v.usadoEn, intentos: v.intentos },
        ahora,
        dniCoincide: coincide,
      });
      await tx
        .update(e.validaciones)
        .set({
          intentos: evaluacion.validacion.intentos,
          usadoEn: evaluacion.validacion.usadoEn,
          resultado: evaluacion.resultado,
        })
        .where(eq(e.validaciones.id, v.id));
      if (evaluacion.resultado !== 'validado' || !afiliado) return;

      await tx
        .update(e.contactos)
        .set({ afiliadoId: afiliado.id, estadoValidacion: 'validado' })
        .where(eq(e.contactos.id, v.contactoId));
      const textos = await tx
        .select()
        .from(e.textosConsentimiento)
        .orderBy(desc(e.textosConsentimiento.version));
      const version = (tipo: 'atencion' | 'avisos') =>
        textos.find((t) => t.tipo === tipo)?.version ?? 1;
      await tx.insert(e.consentimientos).values([
        {
          orgId,
          contactoId: v.contactoId,
          tipo: 'atencion',
          accion: 'alta',
          origen: 'enlace',
          versionTexto: version('atencion'),
        },
        ...(datos.permisoAvisos
          ? [
              {
                orgId,
                contactoId: v.contactoId,
                tipo: 'avisos' as const,
                accion: 'alta' as const,
                origen: 'enlace' as const,
                versionTexto: version('avisos'),
              },
            ]
          : []),
      ]);
      const [conv] = await tx
        .select()
        .from(e.conversaciones)
        .where(eq(e.conversaciones.contactoId, v.contactoId));
      const [contacto] = await tx
        .select()
        .from(e.contactos)
        .where(and(eq(e.contactos.id, v.contactoId)));
      if (conv && contacto) {
        await enviarSaliente(ctx, tx, orgId, {
          conversacionId: conv.id,
          canal: conv.canal,
          idContactoCanal: contacto.idCanal,
          texto: '¡Gracias! Ya validamos tus datos. Contanos en qué te podemos ayudar.',
          origen: 'sistema',
          consultaId: null,
        });
      }
      ctx.emitir(orgId, 'bandeja:cambio', { conversacionId: conv?.id });
    });
    respuesta.json(constante);
  });

  return router;
}
