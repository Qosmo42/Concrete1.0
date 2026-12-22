import type { MensajeEntrante } from '@plataforma/channels';
import type { Tx } from '@plataforma/db';
import * as e from '@plataforma/db';
import {
  aDominio,
  cargarCalendario,
  guardarConsulta,
  insertarConsulta,
  registrarTransicion,
} from '@plataforma/db';
import {
  type Consulta,
  calcularPlazo,
  crearConsulta,
  debeResponderFueraDeHorario,
  prioridadInicial,
  procesarPalabraBaja,
  reabrir,
  resolverAsignacionMensaje,
  transicionar,
} from '@plataforma/domain';
import type { Canal } from '@plataforma/shared';
import { and, asc, eq } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import type { Contexto, Evento } from './contexto';
import {
  textoBajaRecibida,
  textoFueraDeCanal,
  textoMenuDeTemas,
  textoTemaRegistrado,
} from './textos';

type EnvioSaliente = {
  conversacionId: string;
  canal: Canal;
  idContactoCanal: string;
  texto: string;
  origen: 'panel' | 'sistema';
  consultaId: string | null;
};

// Todo envío crea el mensaje, su registro de idempotencia y llama al canal una sola vez.
export async function enviarSaliente(
  ctx: Contexto,
  tx: Tx,
  orgId: string,
  datos: EnvioSaliente,
): Promise<string> {
  const ahora = ctx.ahora();
  const [cuenta] = await tx
    .select()
    .from(e.cuentasCanal)
    .where(eq(e.cuentasCanal.canal, datos.canal));
  const mensajeId = uuidv7();
  await tx.insert(e.mensajes).values({
    id: mensajeId,
    orgId,
    conversacionId: datos.conversacionId,
    consultaId: datos.consultaId,
    direccion: 'saliente',
    origen: datos.origen,
    tipo: 'texto',
    texto: datos.texto,
    estado: 'pendiente',
    creadoEn: ahora,
  });
  const claveIdempotencia = `envio-${mensajeId}`;
  await tx.insert(e.envios).values({ orgId, claveIdempotencia, mensajeId, intentos: 1 });
  const resultado = await ctx.adaptadores[datos.canal].enviar({
    canal: datos.canal,
    cuentaExterna: cuenta?.idExterno ?? '',
    idContacto: datos.idContactoCanal,
    texto: datos.texto,
    claveIdempotencia,
  });
  await tx
    .update(e.mensajes)
    .set({ idMeta: resultado.idMeta, estado: 'entregado', estadoEn: ahora })
    .where(eq(e.mensajes.id, mensajeId));
  await tx
    .update(e.envios)
    .set({ enviadoEn: ahora })
    .where(eq(e.envios.claveIdempotencia, claveIdempotencia));
  await tx
    .update(e.conversaciones)
    .set({ ultimoMensajeEn: ahora })
    .where(eq(e.conversaciones.id, datos.conversacionId));
  return mensajeId;
}

export type ResultadoRecepcion = { orgId: string | null; duplicado: boolean; motivo?: string };

// Lo que hará el webhook real: valida, guarda el evento por su ID único y procesa.
export async function recibirEvento(
  ctx: Contexto,
  canal: Canal,
  payload: unknown,
): Promise<ResultadoRecepcion[]> {
  const mensajes = ctx.adaptadores[canal].normalizarEntrante(payload);
  const resultados: ResultadoRecepcion[] = [];
  for (const mensaje of mensajes) {
    const orgId = await ctx.acceso.resolverCuentaCanal(canal, mensaje.cuentaExterna);
    if (!orgId) {
      resultados.push({ orgId: null, duplicado: false, motivo: 'cuenta_desconocida' });
      continue;
    }
    const nuevo = await ctx.acceso.withOrg(orgId, async (tx) => {
      const filas = await tx
        .insert(e.eventosMeta)
        .values({
          orgId,
          idEvento: mensaje.idEvento,
          canal,
          payload: payload as Record<string, unknown>,
        })
        .onConflictDoNothing()
        .returning({ id: e.eventosMeta.id });
      return filas.length > 0;
    });
    if (!nuevo) {
      resultados.push({ orgId, duplicado: true });
      continue;
    }
    const eventos = await ctx.acceso.withOrg(orgId, async (tx) => {
      const salida = await procesarEntrante(ctx, tx, orgId, mensaje);
      await tx
        .update(e.eventosMeta)
        .set({ procesadoEn: ctx.ahora() })
        .where(eq(e.eventosMeta.idEvento, mensaje.idEvento));
      return salida;
    });
    for (const evento of eventos) ctx.emitir(orgId, evento.evento, evento.datos);
    resultados.push({ orgId, duplicado: false });
  }
  return resultados;
}

const NUMERO_DE_MENU = /^\s*(\d{1,2})\s*$/;

async function procesarEntrante(
  ctx: Contexto,
  tx: Tx,
  orgId: string,
  msg: MensajeEntrante,
): Promise<Evento[]> {
  const ahora = ctx.ahora();
  const [config] = await tx.select().from(e.configuracionAtencion);
  const [org] = await tx.select().from(e.organizaciones);
  const nombreOrg = org?.nombre ?? '';

  // Contacto y conversación
  let [contacto] = await tx
    .select()
    .from(e.contactos)
    .where(and(eq(e.contactos.canal, msg.canal), eq(e.contactos.idCanal, msg.idContacto)));
  if (!contacto) {
    const id = uuidv7();
    await tx.insert(e.contactos).values({
      id,
      orgId,
      canal: msg.canal,
      idCanal: msg.idContacto,
      nombrePerfil: msg.nombrePerfil,
      telefonoCif: msg.telefono ? ctx.cifrador.cifrar(msg.telefono) : null,
      telefonoHash: msg.telefono ? ctx.cifrador.hashBuscable(orgId, msg.telefono) : null,
      estadoValidacion: 'sin_validar',
    });
    [contacto] = await tx.select().from(e.contactos).where(eq(e.contactos.id, id));
  }
  if (!contacto) throw new Error('No se pudo crear el contacto');

  let [conversacion] = await tx
    .select()
    .from(e.conversaciones)
    .where(
      and(eq(e.conversaciones.contactoId, contacto.id), eq(e.conversaciones.canal, msg.canal)),
    );
  if (!conversacion) {
    const id = uuidv7();
    await tx
      .insert(e.conversaciones)
      .values({ id, orgId, contactoId: contacto.id, canal: msg.canal });
    [conversacion] = await tx.select().from(e.conversaciones).where(eq(e.conversaciones.id, id));
  }
  if (!conversacion) throw new Error('No se pudo crear la conversación');
  const conversacionId = conversacion.id;

  // Mensaje entrante (idempotente por id de Meta)
  const mensajeId = uuidv7();
  const insertado = await tx
    .insert(e.mensajes)
    .values({
      id: mensajeId,
      orgId,
      conversacionId,
      direccion: 'entrante',
      origen: 'afiliado',
      tipo: 'texto',
      texto: msg.texto,
      idMeta: msg.idMensaje,
      estado: 'leido',
      estadoEn: msg.recibidoEn,
      creadoEn: msg.recibidoEn,
    })
    .onConflictDoNothing()
    .returning({ id: e.mensajes.id });
  if (insertado.length === 0) return [];

  await tx
    .update(e.conversaciones)
    .set({
      ultimoEntranteEn: msg.recibidoEn,
      ventanaVenceEn: new Date(msg.recibidoEn.getTime() + 24 * 3_600_000),
      ultimoMensajeEn: msg.recibidoEn,
    })
    .where(eq(e.conversaciones.id, conversacionId));

  const cambio: Evento = { evento: 'bandeja:cambio', datos: { conversacionId } };
  const responder = (texto: string, consultaId: string | null) =>
    enviarSaliente(ctx, tx, orgId, {
      conversacionId,
      canal: msg.canal,
      idContactoCanal: contacto.idCanal,
      texto,
      origen: 'sistema',
      consultaId,
    });

  // BAJA: retira solo el permiso de avisos; el afiliado sigue pudiendo consultar.
  const registros = (
    await tx.select().from(e.consentimientos).where(eq(e.consentimientos.contactoId, contacto.id))
  ).map((c) => ({
    tipo: c.tipo,
    accion: c.accion,
    origen: c.origen,
    versionTexto: c.versionTexto,
    creadaEn: c.creadoEn,
    mensajeIdMeta: c.mensajeIdMeta,
  }));
  const baja = procesarPalabraBaja(registros, {
    texto: msg.texto,
    ahora,
    mensajeIdMeta: msg.idMensaje,
  });
  if (baja.esBaja) {
    if (baja.registro) {
      await tx.insert(e.consentimientos).values({
        orgId,
        contactoId: contacto.id,
        tipo: baja.registro.tipo,
        accion: baja.registro.accion,
        origen: baja.registro.origen,
        versionTexto: baja.registro.versionTexto,
        mensajeIdMeta: baja.registro.mensajeIdMeta,
      });
    }
    await responder(textoBajaRecibida(nombreOrg), null);
    return [cambio];
  }

  // Asignación a una consulta
  const calendario = await cargarCalendario(tx);
  const temas = await tx
    .select()
    .from(e.temas)
    .where(eq(e.temas.activo, true))
    .orderBy(asc(e.temas.orden), asc(e.temas.nombre));
  const filasConsultas = await tx
    .select()
    .from(e.consultas)
    .where(eq(e.consultas.conversacionId, conversacionId));
  const asignacion = resolverAsignacionMensaje({
    consultas: filasConsultas.map(aDominio),
    ahora,
    diasReapertura: config?.diasReapertura ?? 7,
  });

  let consultaId: string;
  let consulta: Consulta;
  let creada = false;
  if (asignacion.accion === 'crear') {
    consultaId = uuidv7();
    consulta = crearConsulta({ id: consultaId, tema: null, ahora, calendario });
    await insertarConsulta(tx, orgId, conversacionId, consulta);
    await registrarTransicion(tx, orgId, consultaId, null, 'nueva', null);
    creada = true;
  } else {
    consultaId = asignacion.consultaId;
    const fila = filasConsultas.find((c) => c.id === consultaId);
    if (!fila) throw new Error('Consulta inexistente');
    consulta = aDominio(fila);
    if (asignacion.accion === 'reabrir') {
      const reabierta = reabrir(consulta, ahora, config?.diasReapertura ?? 7);
      await guardarConsulta(tx, reabierta);
      await registrarTransicion(
        tx,
        orgId,
        consultaId,
        consulta.estado,
        reabierta.estado,
        null,
        'reapertura',
      );
      consulta = reabierta;
    } else if (asignacion.reactivar) {
      const reactivada = transicionar(consulta, 'en_atencion', ahora);
      await guardarConsulta(tx, reactivada);
      await registrarTransicion(
        tx,
        orgId,
        consultaId,
        consulta.estado,
        'en_atencion',
        null,
        'el afiliado respondió',
      );
      consulta = reactivada;
    }
  }
  await tx.update(e.mensajes).set({ consultaId }).where(eq(e.mensajes.id, mensajeId));

  // Menú de temas al primer mensaje; el afiliado elige respondiendo con el número.
  const eligio = NUMERO_DE_MENU.exec(msg.texto);
  if (creada && filasConsultas.length === 0) {
    await responder(
      textoMenuDeTemas(
        nombreOrg,
        temas.map((t) => t.nombre),
      ),
      consultaId,
    );
  } else if (eligio && consulta.temaId === null) {
    const tema = temas[Number(eligio[1]) - 1];
    if (tema) {
      const prioridad = prioridadInicial(tema);
      const clasificada: Consulta = {
        ...consulta,
        temaId: tema.id,
        prioridad,
        areaId: tema.areaId,
        plazoVenceEn: calcularPlazo({
          prioridad,
          plazoHoras: tema.plazoHoras,
          tipoPlazo: tema.tipoPlazo,
          desde: ahora,
          calendario,
        }),
      };
      await guardarConsulta(tx, clasificada);
      await responder(
        tema.fueraDeCanal ? textoFueraDeCanal(nombreOrg) : textoTemaRegistrado(tema.nombre),
        consultaId,
      );
    }
  }

  // Respuesta automática fuera de horario: una sola vez por conversación y por día.
  if (
    config &&
    config.mensajeFueraDeHorario !== '' &&
    debeResponderFueraDeHorario({
      ahora,
      calendario,
      ultimaRespuestaAutomaticaEn: conversacion.ultimaRespuestaAutomaticaEn,
    })
  ) {
    await responder(config.mensajeFueraDeHorario, consultaId);
    await tx
      .update(e.conversaciones)
      .set({ ultimaRespuestaAutomaticaEn: ahora })
      .where(eq(e.conversaciones.id, conversacionId));
  }
  return [cambio];
}
