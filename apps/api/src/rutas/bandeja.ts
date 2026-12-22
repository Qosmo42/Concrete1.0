import * as e from '@plataforma/db';
import {
  aDominio,
  cargarCalendario,
  enmascararDni,
  guardarConsulta,
  registrarTransicion,
} from '@plataforma/db';
import {
  type Consulta,
  estaAbierta,
  evaluarVentana,
  ordenarBandeja,
  plazoVencido,
  tienePermiso,
  transicionar,
  validarEnvioTexto,
} from '@plataforma/domain';
import type { Canal } from '@plataforma/shared';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import type { Contexto } from '../contexto';
import { enviarSaliente } from '../entrante';
import { exigirRol, ROLES_ATENCION, requiereSesion, sesionDe } from '../sesion';

const FILTROS = [
  'todas',
  'sin_asignar',
  'urgentes',
  'esperando_area',
  'esperando_afiliado',
  'vencidas',
] as const;

export function rutasDeBandeja(ctx: Contexto) {
  const router = Router();
  router.use(requiereSesion(ctx.entorno.SESSION_SECRET, ctx.ahora), exigirRol(...ROLES_ATENCION));

  router.get('/bandeja', async (pedido, respuesta) => {
    const { filtro, q } = z
      .object({ filtro: z.enum(FILTROS).default('todas'), q: z.string().optional() })
      .parse(pedido.query);
    const { orgId } = sesionDe(respuesta);
    const ahora = ctx.ahora();
    const items = await ctx.acceso.withOrg(orgId, async (tx) => {
      const calendario = await cargarCalendario(tx);
      const convs = await tx
        .select({ conv: e.conversaciones, contacto: e.contactos, afiliado: e.afiliados.nombre })
        .from(e.conversaciones)
        .innerJoin(e.contactos, eq(e.contactos.id, e.conversaciones.contactoId))
        .leftJoin(e.afiliados, eq(e.afiliados.id, e.contactos.afiliadoId));
      const consultas = await tx
        .select({ c: e.consultas, tema: e.temas.nombre })
        .from(e.consultas)
        .leftJoin(e.temas, eq(e.temas.id, e.consultas.temaId));
      const ultimos = await tx.execute<{
        conversacion_id: string;
        texto: string | null;
        direccion: string;
      }>(sql`
        select distinct on (conversacion_id) conversacion_id, texto, direccion::text
        from mensajes order by conversacion_id, creado_en desc`);
      const ultimoPorConv = new Map(ultimos.map((u) => [u.conversacion_id, u]));

      const armados = convs.flatMap(({ conv, contacto, afiliado }) => {
        const propias = consultas.filter((x) => x.c.conversacionId === conv.id);
        const abiertas = propias.filter((x) => estaAbierta(x.c.estado));
        const [principal] = ordenarBandeja(
          (abiertas.length > 0 ? abiertas : propias).map((x) => ({
            ...aDominio(x.c),
            tema: x.tema,
          })),
          ahora,
          calendario,
        );
        if (!principal) return [];
        const ventana = evaluarVentana({
          canal: conv.canal,
          ultimoEntranteEn: conv.ultimoEntranteEn,
          ahora,
        });
        const ultimo = ultimoPorConv.get(conv.id);
        return [
          {
            id: conv.id,
            canal: conv.canal,
            nombre: afiliado ?? contacto.nombrePerfil ?? 'Contacto sin nombre',
            validado: contacto.estadoValidacion === 'validado',
            extracto: ultimo?.texto ?? '',
            ultimoEsEntrante: ultimo?.direccion === 'entrante',
            ultimoMensajeEn: conv.ultimoMensajeEn,
            consulta: {
              id: principal.id,
              estado: principal.estado,
              prioridad: principal.prioridad,
              tema: principal.tema,
              plazoVenceEn: principal.plazoVenceEn,
              vencida: estaAbierta(principal.estado) && plazoVencido(principal.plazoVenceEn, ahora),
              reabierta: principal.reabiertaVeces > 0 && estaAbierta(principal.estado),
              sinAsignar: principal.responsableId === null && principal.estado === 'nueva',
            },
            consultasAbiertas: abiertas.length,
            ventana: {
              nivel: ventana.nivel,
              restanteMs: ventana.restanteMs,
              venceEn: ventana.venceEn,
            },
            _dominio: principal as Consulta,
          },
        ];
      });
      const ordenados = ordenarBandeja(
        armados.map((a) => ({ ...a._dominio, __item: a })),
        ahora,
        calendario,
      ).map((x) => x.__item);
      return ordenados.map(({ _dominio, ...resto }) => resto);
    });

    const termino = q?.trim().toLowerCase();
    const pasa = (i: (typeof items)[number]) => {
      if (termino && !`${i.nombre} ${i.extracto}`.toLowerCase().includes(termino)) return false;
      switch (filtro) {
        case 'sin_asignar':
          return i.consulta.sinAsignar;
        case 'urgentes':
          return i.consulta.prioridad === 'urgente' && estaAbierta(i.consulta.estado);
        case 'esperando_area':
          return i.consulta.estado === 'derivada' || i.consulta.estado === 'escalada';
        case 'esperando_afiliado':
          return i.consulta.estado === 'esperando_afiliado';
        case 'vencidas':
          return i.consulta.vencida;
        default:
          return true;
      }
    };
    respuesta.json(items.filter(pasa));
  });

  router.get('/conversaciones/:id', async (pedido, respuesta) => {
    const id = z.string().uuid().parse(pedido.params.id);
    const sesion = sesionDe(respuesta);
    const ahora = ctx.ahora();
    const detalle = await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      const [fila] = await tx
        .select({ conv: e.conversaciones, contacto: e.contactos })
        .from(e.conversaciones)
        .innerJoin(e.contactos, eq(e.contactos.id, e.conversaciones.contactoId))
        .where(eq(e.conversaciones.id, id));
      if (!fila) return null;
      const { conv, contacto } = fila;

      const consultas = await tx
        .select({
          c: e.consultas,
          tema: e.temas.nombre,
          area: e.areas.nombre,
          responsable: e.usuarios.nombre,
        })
        .from(e.consultas)
        .leftJoin(e.temas, eq(e.temas.id, e.consultas.temaId))
        .leftJoin(e.areas, eq(e.areas.id, e.consultas.areaId))
        .leftJoin(e.usuarios, eq(e.usuarios.id, e.consultas.responsableId))
        .where(eq(e.consultas.conversacionId, id))
        .orderBy(asc(e.consultas.creadoEn));
      const derivaciones = consultas.length
        ? await tx
            .select()
            .from(e.derivaciones)
            .where(
              inArray(
                e.derivaciones.consultaId,
                consultas.map((c) => c.c.id),
              ),
            )
            .orderBy(asc(e.derivaciones.creadoEn))
        : [];
      const mensajes = await tx
        .select({
          id: e.mensajes.id,
          consultaId: e.mensajes.consultaId,
          direccion: e.mensajes.direccion,
          origen: e.mensajes.origen,
          texto: e.mensajes.texto,
          estado: e.mensajes.estado,
          creadoEn: e.mensajes.creadoEn,
        })
        .from(e.mensajes)
        .where(eq(e.mensajes.conversacionId, id))
        .orderBy(asc(e.mensajes.creadoEn));
      const notas = consultas.length
        ? await tx
            .select({
              id: e.notas.id,
              consultaId: e.notas.consultaId,
              texto: e.notas.texto,
              creadoEn: e.notas.creadoEn,
              autor: e.usuarios.nombre,
            })
            .from(e.notas)
            .leftJoin(e.usuarios, eq(e.usuarios.id, e.notas.usuarioId))
            .where(
              inArray(
                e.notas.consultaId,
                consultas.map((c) => c.c.id),
              ),
            )
            .orderBy(asc(e.notas.creadoEn))
        : [];
      const registros = (
        await tx
          .select()
          .from(e.consentimientos)
          .where(eq(e.consentimientos.contactoId, contacto.id))
      ).map((c) => ({
        tipo: c.tipo,
        accion: c.accion,
        origen: c.origen,
        versionTexto: c.versionTexto,
        creadaEn: c.creadoEn,
        mensajeIdMeta: c.mensajeIdMeta,
      }));

      let afiliado = null;
      if (contacto.afiliadoId) {
        const [a] = await tx
          .select({
            id: e.afiliados.id,
            numero: e.afiliados.numero,
            nombre: e.afiliados.nombre,
            empleador: e.afiliados.empleador,
            zona: e.afiliados.zona,
            estado: e.afiliados.estado,
            preferenciaContacto: e.afiliados.preferenciaContacto,
            fechaAfiliacion: e.afiliados.fechaAfiliacion,
            dni: ctx.cifrador.descifrar(e.afiliados.dniCif),
          })
          .from(e.afiliados)
          .where(eq(e.afiliados.id, contacto.afiliadoId));
        if (a) {
          afiliado = { ...a, dni: enmascararDni(a.dni) };
          // Abrir una ficha queda auditado (Doc 5).
          await tx.insert(e.auditoria).values({
            orgId: sesion.orgId,
            usuarioId: sesion.usuarioId,
            accion: 'afiliado.abrir_ficha',
            entidad: 'afiliados',
            entidadId: a.id,
          });
        }
      }
      const ventana = evaluarVentana({
        canal: conv.canal,
        ultimoEntranteEn: conv.ultimoEntranteEn,
        ahora,
      });
      return {
        conversacion: { id: conv.id, canal: conv.canal, ultimoEntranteEn: conv.ultimoEntranteEn },
        contacto: {
          id: contacto.id,
          nombrePerfil: contacto.nombrePerfil,
          validado: contacto.estadoValidacion === 'validado',
          estadoValidacion: contacto.estadoValidacion,
        },
        afiliado,
        consentimientos: {
          atencion: tienePermiso(registros, 'atencion'),
          avisos: tienePermiso(registros, 'avisos'),
        },
        consultas: consultas.map(({ c, tema, area, responsable }) => ({
          id: c.id,
          estado: c.estado,
          prioridad: c.prioridad,
          temaId: c.temaId,
          tema,
          areaId: c.areaId,
          area,
          responsable,
          responsableId: c.responsableId,
          plazoVenceEn: c.plazoVenceEn,
          creadaEn: c.creadoEn,
          reabiertaVeces: c.reabiertaVeces,
          vencida: estaAbierta(c.estado) && plazoVencido(c.plazoVenceEn, ahora),
          derivacion: derivaciones.filter((d) => d.consultaId === c.id).at(-1) ?? null,
        })),
        mensajes,
        notas,
        ventana: {
          nivel: ventana.nivel,
          restanteMs: ventana.restanteMs,
          venceEn: ventana.venceEn,
          ofrece: ventana.ofrece,
          abierta: ventana.abierta,
        },
      };
    });
    if (!detalle) {
      respuesta
        .status(404)
        .json({ codigo: 'NO_ENCONTRADO', mensaje: 'La conversación no existe.' });
      return;
    }
    respuesta.json(detalle);
  });

  router.post('/conversaciones/:id/mensajes', async (pedido, respuesta) => {
    const id = z.string().uuid().parse(pedido.params.id);
    const datos = z
      .object({
        texto: z.string().trim().min(1).max(4000),
        consultaId: z.string().uuid().nullable().optional(),
        nota: z.boolean().default(false),
        etiquetaHumanAgent: z.boolean().default(false),
      })
      .parse(pedido.body);
    const sesion = sesionDe(respuesta);
    const ahora = ctx.ahora();
    const resultado = await ctx.acceso.withOrg(sesion.orgId, async (tx) => {
      const [fila] = await tx
        .select({ conv: e.conversaciones, contacto: e.contactos })
        .from(e.conversaciones)
        .innerJoin(e.contactos, eq(e.contactos.id, e.conversaciones.contactoId))
        .where(eq(e.conversaciones.id, id));
      if (!fila) return null;
      const abiertas = (
        await tx
          .select()
          .from(e.consultas)
          .where(eq(e.consultas.conversacionId, id))
          .orderBy(desc(e.consultas.creadoEn))
      ).filter((c) => estaAbierta(c.estado));
      const consultaFila = datos.consultaId
        ? abiertas.find((c) => c.id === datos.consultaId)
        : abiertas[0];

      if (datos.nota) {
        if (!consultaFila) throw new Error('La nota necesita una consulta abierta');
        await tx.insert(e.notas).values({
          orgId: sesion.orgId,
          consultaId: consultaFila.id,
          usuarioId: sesion.usuarioId,
          texto: datos.texto,
        });
        return { eventos: [{ evento: 'bandeja:cambio', datos: { conversacionId: id } }] };
      }

      validarEnvioTexto({
        canal: fila.conv.canal,
        ultimoEntranteEn: fila.conv.ultimoEntranteEn,
        ahora,
        etiquetaHumanAgent: datos.etiquetaHumanAgent,
      });
      await enviarSaliente(ctx, tx, sesion.orgId, {
        conversacionId: id,
        canal: fila.conv.canal as Canal,
        idContactoCanal: fila.contacto.idCanal,
        texto: datos.texto,
        origen: 'panel',
        consultaId: consultaFila?.id ?? null,
      });
      // Responder una consulta nueva la toma: pasa a En atención y queda a cargo de quien respondió.
      if (consultaFila?.estado === 'nueva') {
        const tomada = {
          ...transicionar(aDominio(consultaFila), 'en_atencion', ahora),
          responsableId: sesion.usuarioId,
        };
        await guardarConsulta(tx, tomada);
        await registrarTransicion(
          tx,
          sesion.orgId,
          consultaFila.id,
          'nueva',
          'en_atencion',
          sesion.usuarioId,
          'primera respuesta',
        );
      }
      return { eventos: [{ evento: 'bandeja:cambio', datos: { conversacionId: id } }] };
    });
    if (!resultado) {
      respuesta
        .status(404)
        .json({ codigo: 'NO_ENCONTRADO', mensaje: 'La conversación no existe.' });
      return;
    }
    for (const ev of resultado.eventos) ctx.emitir(sesion.orgId, ev.evento, ev.datos);
    respuesta.status(201).json({ ok: true });
  });

  router.post('/mensajes/:id/asignar', async (pedido, respuesta) => {
    const id = z.string().uuid().parse(pedido.params.id);
    const { consultaId } = z
      .object({ consultaId: z.string().uuid().nullable() })
      .parse(pedido.body);
    const { orgId } = sesionDe(respuesta);
    const conversacionId = await ctx.acceso.withOrg(orgId, async (tx) => {
      const [mensaje] = await tx.select().from(e.mensajes).where(eq(e.mensajes.id, id));
      if (!mensaje) return null;
      if (consultaId) {
        const [consulta] = await tx
          .select()
          .from(e.consultas)
          .where(
            and(
              eq(e.consultas.id, consultaId),
              eq(e.consultas.conversacionId, mensaje.conversacionId),
            ),
          );
        if (!consulta) throw new Error('La consulta no pertenece a la conversación');
      }
      await tx.update(e.mensajes).set({ consultaId }).where(eq(e.mensajes.id, id));
      return mensaje.conversacionId;
    });
    if (!conversacionId) {
      respuesta.status(404).json({ codigo: 'NO_ENCONTRADO', mensaje: 'El mensaje no existe.' });
      return;
    }
    ctx.emitir(orgId, 'bandeja:cambio', { conversacionId });
    respuesta.json({ ok: true });
  });

  router.get('/respuestas-rapidas', async (_pedido, respuesta) => {
    const { orgId } = sesionDe(respuesta);
    respuesta.json(
      await ctx.acceso.withOrg(orgId, (tx) =>
        tx.select().from(e.respuestasRapidas).orderBy(asc(e.respuestasRapidas.atajo)),
      ),
    );
  });

  return router;
}
