import * as e from '@plataforma/db';
import { resolverEtiquetasUi } from '@plataforma/shared';
import { and, eq } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import type { Contexto } from '../contexto';
import { cookieDeSalida, crearCookie, requiereSesion, sesionDe } from '../sesion';

export async function cargarMarca(ctx: Contexto, orgId: string) {
  return ctx.acceso.withOrg(orgId, async (tx) => {
    const [org] = await tx.select().from(e.organizaciones);
    if (!org) throw new Error('Organización inexistente');
    return {
      nombre: org.nombre,
      slug: org.slug,
      nombreProducto: org.nombreProducto ?? ctx.entorno.APP_NAME,
      logoUrl: org.logoUrl,
      faviconUrl: org.faviconUrl,
      colorPrincipal: org.colorPrincipal,
      colorAcento: org.colorAcento,
      etiquetasUi: resolverEtiquetasUi(org.etiquetasUi),
      zonaHoraria: org.zonaHoraria,
    };
  });
}

// Ingreso de DESARROLLO: elige organización y usuario sembrado. Sin contraseña.
// La autenticación real (Better Auth + TOTP obligatorio) llega en la etapa de integración.
export function rutasDeSesionDeDesarrollo(ctx: Contexto) {
  const router = Router();
  const slugs = ctx.entorno.DEV_ORG_SLUGS.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  router.get('/dev/organizaciones', async (_pedido, respuesta) => {
    const lista = [];
    for (const slug of slugs) {
      const orgId = await ctx.acceso.resolverOrganizacion(slug);
      if (!orgId) continue;
      const marca = await cargarMarca(ctx, orgId);
      lista.push({
        slug,
        nombre: marca.nombre,
        colorPrincipal: marca.colorPrincipal,
        colorAcento: marca.colorAcento,
        logoUrl: marca.logoUrl,
      });
    }
    respuesta.json(lista);
  });

  router.get('/dev/usuarios', async (pedido, respuesta) => {
    const { slug } = z.object({ slug: z.string() }).parse(pedido.query);
    const orgId = await ctx.acceso.resolverOrganizacion(slug);
    if (!orgId || !slugs.includes(slug)) {
      respuesta.status(404).json({ codigo: 'NO_ENCONTRADO', mensaje: 'Organización inexistente.' });
      return;
    }
    const miembros = await ctx.acceso.withOrg(orgId, (tx) =>
      tx
        .select({ email: e.usuarios.email, nombre: e.usuarios.nombre, rol: e.miembros.rol })
        .from(e.miembros)
        .innerJoin(e.usuarios, eq(e.usuarios.id, e.miembros.usuarioId))
        .where(eq(e.miembros.activo, true)),
    );
    respuesta.json(miembros);
  });

  router.post('/dev/sesion', async (pedido, respuesta) => {
    const datos = z.object({ slug: z.string(), email: z.string().email() }).parse(pedido.body);
    const orgId = await ctx.acceso.resolverOrganizacion(datos.slug);
    if (!orgId || !slugs.includes(datos.slug)) {
      respuesta.status(404).json({ codigo: 'NO_ENCONTRADO', mensaje: 'Organización inexistente.' });
      return;
    }
    const [miembro] = await ctx.acceso.withOrg(orgId, (tx) =>
      tx
        .select({
          id: e.usuarios.id,
          nombre: e.usuarios.nombre,
          rol: e.miembros.rol,
          areaId: e.miembros.areaId,
        })
        .from(e.miembros)
        .innerJoin(e.usuarios, eq(e.usuarios.id, e.miembros.usuarioId))
        .where(and(eq(e.usuarios.email, datos.email), eq(e.miembros.activo, true))),
    );
    if (!miembro) {
      respuesta.status(404).json({ codigo: 'NO_ENCONTRADO', mensaje: 'Usuario inexistente.' });
      return;
    }
    respuesta.setHeader(
      'Set-Cookie',
      crearCookie(
        {
          usuarioId: miembro.id,
          orgId,
          rol: miembro.rol,
          areaId: miembro.areaId,
          nombre: miembro.nombre,
        },
        ctx.entorno.SESSION_SECRET,
        ctx.ahora(),
      ),
    );
    respuesta.json({ ok: true });
  });
  return router;
}

export function rutasDeSesion(ctx: Contexto) {
  const router = Router();
  const conSesion = requiereSesion(ctx.entorno.SESSION_SECRET, ctx.ahora);

  router.get('/sesion', conSesion, async (_pedido, respuesta) => {
    const sesion = sesionDe(respuesta);
    respuesta.json({
      usuario: {
        id: sesion.usuarioId,
        nombre: sesion.nombre,
        rol: sesion.rol,
        areaId: sesion.areaId,
      },
      organizacion: await cargarMarca(ctx, sesion.orgId),
    });
  });

  router.post('/sesion/salir', (_pedido, respuesta) => {
    respuesta.setHeader('Set-Cookie', cookieDeSalida);
    respuesta.json({ ok: true });
  });
  return router;
}
