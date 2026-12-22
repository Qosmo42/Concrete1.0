import * as e from '@plataforma/db';
import { CANALES } from '@plataforma/shared';
import { and, eq } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import type { Contexto } from '../contexto';
import { recibirEvento } from '../entrante';

// Simulador de DESARROLLO: reemplaza a Meta. Genera eventos con el adaptador falso y los
// manda por el mismo camino que usará el webhook real. Nunca se monta en producción.
export function rutasDeSimulador(ctx: Contexto) {
  const router = Router();
  const slugs = ctx.entorno.DEV_ORG_SLUGS.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  router.get('/dev/simulador/cuentas', async (pedido, respuesta) => {
    const { slug } = z.object({ slug: z.string() }).parse(pedido.query);
    const orgId = slugs.includes(slug) ? await ctx.acceso.resolverOrganizacion(slug) : null;
    if (!orgId) {
      respuesta.status(404).json({ codigo: 'NO_ENCONTRADO', mensaje: 'Organización inexistente.' });
      return;
    }
    const cuentas = await ctx.acceso.withOrg(orgId, (tx) =>
      tx
        .select({ canal: e.cuentasCanal.canal, idExterno: e.cuentasCanal.idExterno })
        .from(e.cuentasCanal),
    );
    respuesta.json(cuentas);
  });

  router.post('/dev/simulador/mensaje', async (pedido, respuesta) => {
    const datos = z
      .object({
        slug: z.string(),
        canal: z.enum(CANALES),
        idContacto: z.string().min(1).max(64),
        nombrePerfil: z.string().max(80).nullable().optional(),
        texto: z.string().min(1).max(4000),
      })
      .parse(pedido.body);
    const orgId = slugs.includes(datos.slug)
      ? await ctx.acceso.resolverOrganizacion(datos.slug)
      : null;
    if (!orgId) {
      respuesta.status(404).json({ codigo: 'NO_ENCONTRADO', mensaje: 'Organización inexistente.' });
      return;
    }
    const [cuenta] = await ctx.acceso.withOrg(orgId, (tx) =>
      tx
        .select()
        .from(e.cuentasCanal)
        .where(and(eq(e.cuentasCanal.canal, datos.canal))),
    );
    if (!cuenta) {
      respuesta.status(404).json({
        codigo: 'NO_ENCONTRADO',
        mensaje: 'La organización no tiene una cuenta para ese canal.',
      });
      return;
    }
    const adaptador = ctx.adaptadores[datos.canal];
    const payload = adaptador.construirEvento({
      cuentaExterna: cuenta.idExterno,
      idContacto: datos.idContacto,
      nombrePerfil: datos.nombrePerfil ?? null,
      texto: datos.texto,
      ahora: ctx.ahora(),
    });
    const resultados = await recibirEvento(ctx, datos.canal, payload);
    respuesta.status(201).json({ resultados });
  });

  return router;
}
