import { createHash } from 'node:crypto';
import type { Canal, EstadoConsulta } from '@plataforma/shared';
import { eq } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import { crearAccesoAuth } from '../auth';
import { crearCifrador, soloDigitos } from '../cifrado';
import type { Tx } from '../cliente';
import { crearAcceso } from '../con-org';
import * as e from '../esquema';
import { crearAccesoPlataforma } from '../plataforma';
import {
  APELLIDOS,
  type DefinicionOrganizacion,
  NOMBRES,
  ORGANIZACIONES_FICTICIAS,
} from './definiciones';
import { crearAzar, DIA_MS, elegir, HORA_MS } from './utilidades';

export type OpcionesSemillas = {
  urlApp: string;
  urlAuth: string;
  urlPlataforma: string;
  claveCifrado: string;
  claveHash: string;
  ahora?: Date;
};

type FinalConsulta = EstadoConsulta | 'reabierta';

type Escenario = {
  tema: number;
  estado: FinalConsulta;
  canal?: Canal;
  entranteHace: number; // horas desde el último mensaje del afiliado
  estadoHace?: number; // horas desde que entró al estado actual
  plazoEn?: number; // horas hasta el plazo de la derivación (negativo = vencido)
  segundaConsulta?: boolean;
  mensajeSinAsignar?: boolean;
  sinValidar?: boolean;
};

// Cubre todos los estados, una consulta urgente, una vencida y una escalada.
const ESCENARIOS: readonly Escenario[] = [
  { tema: 2, estado: 'nueva', entranteHace: 0.5 },
  { tema: 3, estado: 'nueva', entranteHace: 22 },
  { tema: 2, estado: 'nueva', entranteHace: 2, canal: 'instagram', sinValidar: true },
  { tema: 0, estado: 'nueva', entranteHace: 1 },
  { tema: 2, estado: 'en_atencion', entranteHace: 5 },
  { tema: 3, estado: 'en_atencion', entranteHace: 30 },
  { tema: 1, estado: 'en_atencion', entranteHace: 3 },
  { tema: 2, estado: 'reabierta', entranteHace: 3 },
  { tema: 2, estado: 'derivada', entranteHace: 8, plazoEn: 20 },
  { tema: 3, estado: 'derivada', entranteHace: 60, plazoEn: -6, estadoHace: 40 },
  { tema: 0, estado: 'escalada', entranteHace: 12, plazoEn: -3, estadoHace: 2 },
  { tema: 2, estado: 'respuesta_area', entranteHace: 20, plazoEn: 4, estadoHace: 1 },
  { tema: 4, estado: 'respuesta_area', entranteHace: 18, plazoEn: 6, estadoHace: 3 },
  { tema: 3, estado: 'esperando_afiliado', entranteHace: 50, estadoHace: 46 },
  { tema: 2, estado: 'esperando_afiliado', entranteHace: 10, canal: 'messenger', estadoHace: 9 },
  { tema: 2, estado: 'resuelta', entranteHace: 52, estadoHace: 48 },
  { tema: 4, estado: 'resuelta', entranteHace: 150, estadoHace: 144 },
  { tema: 3, estado: 'cerrada', entranteHace: 400, estadoHace: 200 },
  { tema: 2, estado: 'cerrada', entranteHace: 500, estadoHace: 300, canal: 'messenger' },
  { tema: 3, estado: 'en_atencion', entranteHace: 4, segundaConsulta: true },
  { tema: 2, estado: 'en_atencion', entranteHace: 6, mensajeSinAsignar: true },
  { tema: 0, estado: 'derivada', entranteHace: 2, plazoEn: 1 },
  { tema: 5, estado: 'nueva', entranteHace: 7 },
  { tema: 2, estado: 'derivada', entranteHace: 9, canal: 'instagram', plazoEn: 30 },
  { tema: 4, estado: 'resuelta', entranteHace: 30, canal: 'instagram', estadoHace: 26 },
  { tema: 1, estado: 'cerrada', entranteHace: 700, estadoHace: 600 },
];

const CAMINOS: Record<FinalConsulta, readonly EstadoConsulta[]> = {
  nueva: [],
  en_atencion: ['en_atencion'],
  derivada: ['derivada'],
  escalada: ['derivada', 'escalada'],
  respuesta_area: ['derivada', 'respuesta_area'],
  esperando_afiliado: ['en_atencion', 'esperando_afiliado'],
  resuelta: ['en_atencion', 'resuelta'],
  cerrada: ['en_atencion', 'resuelta', 'cerrada'],
  reabierta: ['en_atencion', 'resuelta', 'en_atencion'],
};

const hash = (texto: string) => createHash('sha256').update(texto).digest('hex');

export async function sembrarTodo(opciones: OpcionesSemillas) {
  const plataforma = crearAccesoPlataforma(opciones.urlPlataforma);
  const auth = crearAccesoAuth(opciones.urlAuth);
  const acceso = crearAcceso(opciones.urlApp, 4);
  const resultados: { slug: string; orgId: string; creada: boolean }[] = [];
  try {
    for (const definicion of ORGANIZACIONES_FICTICIAS) {
      const existente = await plataforma
        .select({ id: e.organizaciones.id })
        .from(e.organizaciones)
        .where(eq(e.organizaciones.slug, definicion.slug));
      const previa = existente[0];
      if (previa) {
        resultados.push({ slug: definicion.slug, orgId: previa.id, creada: false });
        continue;
      }
      const orgId = uuidv7();
      await plataforma.insert(e.organizaciones).values({
        id: orgId,
        nombre: definicion.nombre,
        slug: definicion.slug,
        nombreProducto: definicion.nombreProducto,
        logoUrl: definicion.logoUrl,
        colorPrincipal: definicion.colorPrincipal,
        colorAcento: definicion.colorAcento,
        etiquetasUi: definicion.etiquetasUi,
        zonaHoraria: definicion.zonaHoraria,
        plan: null,
      });
      const usuarioPorClave = new Map<string, string>();
      for (const u of definicion.usuarios) {
        const id = uuidv7();
        usuarioPorClave.set(u.clave, id);
        await auth.insert(e.usuarios).values({
          id,
          nombre: u.nombre,
          email: `${u.clave}@${definicion.slug}.ejemplo.test`,
          emailVerificado: true,
          // En desarrollo el TOTP se resuelve cuando se conecte Better Auth (Paso 4).
          totpActivado: false,
        });
      }
      await acceso.withOrg(orgId, (tx) =>
        sembrarOrganizacion(tx, orgId, definicion, usuarioPorClave, opciones),
      );
      resultados.push({ slug: definicion.slug, orgId, creada: true });
    }
  } finally {
    await Promise.all([plataforma.cerrar(), auth.cerrar(), acceso.cerrar()]);
  }
  return resultados;
}

async function sembrarOrganizacion(
  tx: Tx,
  orgId: string,
  def: DefinicionOrganizacion,
  usuarios: Map<string, string>,
  opciones: OpcionesSemillas,
) {
  const ahora = opciones.ahora ?? new Date();
  const hace = (horas: number) => new Date(ahora.getTime() - horas * HORA_MS);
  const dentroDe = (horas: number) => new Date(ahora.getTime() + horas * HORA_MS);
  const azar = crearAzar(def.semilla);
  const cifrador = crearCifrador(opciones.claveCifrado, opciones.claveHash);
  const usuario = (clave: string) => {
    const id = usuarios.get(clave);
    if (!id) throw new Error(`Usuario sembrado inexistente: ${clave}`);
    return id;
  };

  // Configuración
  await tx.insert(e.configuracionAtencion).values({
    orgId,
    textoBienvenida: def.config.textoBienvenida,
    mensajeFueraDeHorario: def.config.mensajeFueraDeHorario,
    telefonoUrgencias: def.config.telefonoUrgencias,
    cupoAvisosMensual: def.config.cupoAvisosMensual,
    campoValidacion: def.campoValidacion,
  });
  const textos = [
    ...def.textosConsentimiento.atencion.map((texto, i) => ({
      tipo: 'atencion' as const,
      version: i + 1,
      texto,
    })),
    ...def.textosConsentimiento.avisos.map((texto, i) => ({
      tipo: 'avisos' as const,
      version: i + 1,
      texto,
    })),
  ];
  await tx
    .insert(e.textosConsentimiento)
    .values(textos.map((t) => ({ orgId, ...t, vigenteDesde: hace((24 * 90) / t.version) })));
  await tx
    .insert(e.horarios)
    .values(def.horarios.map((h) => ({ orgId, diaSemana: h.dia, desde: h.desde, hasta: h.hasta })));
  await tx.insert(e.feriados).values(def.feriados.map((f) => ({ orgId, ...f })));
  await tx.insert(e.respuestasRapidas).values(def.respuestas.map((r) => ({ orgId, ...r })));

  const areaId = new Map<string, string>();
  for (const a of def.areas) {
    const id = uuidv7();
    areaId.set(a.nombre, id);
    await tx.insert(e.areas).values({ id, orgId, nombre: a.nombre, emailAviso: a.email });
  }
  const area = (nombre: string | null) => {
    if (nombre === null) return null;
    const id = areaId.get(nombre);
    if (!id) throw new Error(`Área sembrada inexistente: ${nombre}`);
    return id;
  };

  await tx.insert(e.miembros).values(
    def.usuarios.map((u) => ({
      orgId,
      usuarioId: usuario(u.clave),
      rol: u.rol,
      areaId: u.area ? area(u.area) : null,
    })),
  );

  const primero = def.usuarios[0];
  if (primero) {
    await tx.insert(e.graficosGuardados).values({
      orgId,
      usuarioId: usuario(primero.clave),
      titulo: 'Consultas por canal',
      medida: 'porCanal',
      tipo: 'dona',
      orden: 1,
    });
  }

  const temas = def.temas.map((t, i) => ({ definicion: t, id: uuidv7(), orden: i }));
  await tx.insert(e.temas).values(
    temas.map(({ definicion: t, id, orden }) => ({
      id,
      orgId,
      nombre: t.nombre,
      areaId: area(t.area),
      prioridadDefecto: t.urgente ? ('urgente' as const) : ('normal' as const),
      plazoHoras: t.plazoHoras,
      tipoPlazo: t.tipoPlazo,
      fueraDeCanal: t.fueraDeCanal,
      orden,
    })),
  );
  await tx
    .insert(e.conocimiento)
    .values(def.conocimiento.map((c, i) => ({ orgId, ...c, temaId: elegir(temas, i + 3).id })));
  const etiquetasIds = def.etiquetas.map(() => uuidv7());
  await tx
    .insert(e.etiquetas)
    .values(def.etiquetas.map((et, i) => ({ id: elegir(etiquetasIds, i), orgId, ...et })));
  const segmentoIds = def.segmentos.map(() => uuidv7());
  await tx
    .insert(e.segmentos)
    .values(def.segmentos.map((s, i) => ({ id: elegir(segmentoIds, i), orgId, ...s })));
  const plantillaIds = def.plantillas.map(() => uuidv7());
  await tx.insert(e.plantillas).values(
    def.plantillas.map((p, i) => ({
      id: elegir(plantillaIds, i),
      orgId,
      nombreMeta: p.nombreMeta,
      categoria: p.categoria,
      estadoAprobacion: 'aprobada' as const,
      cuerpo: p.cuerpo,
      variables: p.variables,
    })),
  );
  await tx.insert(e.cuentasCanal).values(
    (['whatsapp', 'instagram', 'messenger'] as const).map((canal) => ({
      orgId,
      canal,
      idExterno: `fake-${canal}-${def.slug}`,
      estado: 'activa' as const,
    })),
  );

  // Afiliados (50, datos inventados)
  const importacionId = uuidv7();
  await tx.insert(e.importaciones).values({
    id: importacionId,
    orgId,
    archivo: 'padron-inicial.csv',
    filas: 50,
    altas: 50,
    usuarioId: usuario('admin'),
  });
  const afiliados = Array.from({ length: 50 }, (_, i) => {
    const dni = `00${String(100001 + i * 7)}`;
    return {
      id: uuidv7(),
      dni,
      nombre: `${elegir(NOMBRES, i * 3 + azar.entero(0, 5))} ${elegir(APELLIDOS, i * 5 + azar.entero(0, 7))}`,
      empleador: elegir(def.empleadores, azar.entero(0, 50)),
      zona: elegir(def.zonas, azar.entero(0, 50)),
      inactivo: i % 17 === 16,
    };
  });
  await tx.insert(e.afiliados).values(
    afiliados.map((a, i) => ({
      id: a.id,
      orgId,
      numero: String(1000 + i),
      dniCif: cifrador.cifrar(a.dni),
      dniHash: cifrador.hashBuscable(orgId, soloDigitos(a.dni)),
      nombre: a.nombre,
      empleador: a.empleador,
      zona: a.zona,
      fechaAfiliacion: `${2010 + (i % 15)}-${String((i % 12) + 1).padStart(2, '0')}-15`,
      estado: a.inactivo ? ('inactivo' as const) : ('activo' as const),
      preferenciaContacto: elegir(['whatsapp', 'whatsapp', 'correo', 'telefono'] as const, i),
      email: i % 3 === 0 ? `socio${i}@ejemplo.test` : null,
    })),
  );
  await tx.insert(e.afiliadosHistorial).values(
    afiliados.slice(0, 5).map((a) => ({
      orgId,
      afiliadoId: a.id,
      importacionId,
      campo: 'alta',
      valorAnterior: null,
      valorNuevo: 'padron-inicial.csv',
    })),
  );

  // Contactos: 40 validados (afiliados 0..39) y 4 sin validar
  const contactos = afiliados.slice(0, 40).map((a, i) => ({
    id: uuidv7(),
    afiliado: a,
    telefono: `5490000${String(10000 + i)}`,
  }));
  await tx.insert(e.contactos).values(
    contactos.map((c, i) => ({
      id: c.id,
      orgId,
      canal: 'whatsapp' as const,
      idCanal: c.telefono,
      bsuid: i % 9 === 0 ? `bsuid-${def.slug}-${i}` : null,
      telefonoCif: cifrador.cifrar(c.telefono),
      telefonoHash: cifrador.hashBuscable(orgId, c.telefono),
      nombrePerfil: c.afiliado.nombre.split(' ')[0] ?? null,
      afiliadoId: c.afiliado.id,
      estadoValidacion: 'validado' as const,
    })),
  );
  const contactosSinValidar = [
    { canal: 'instagram' as const, idCanal: `ig-${def.slug}-1`, nombrePerfil: 'visitante_ig' },
    { canal: 'instagram' as const, idCanal: `ig-${def.slug}-2`, nombrePerfil: 'consulta_ig' },
    { canal: 'messenger' as const, idCanal: `fb-${def.slug}-1`, nombrePerfil: 'visitante_fb' },
    { canal: 'whatsapp' as const, idCanal: '5490000999001', nombrePerfil: 'Número nuevo' },
  ].map((c) => ({ ...c, id: uuidv7() }));
  await tx.insert(e.contactos).values(
    contactosSinValidar.map((c) => ({
      id: c.id,
      orgId,
      canal: c.canal,
      idCanal: c.idCanal,
      telefonoCif: c.canal === 'whatsapp' ? cifrador.cifrar(c.idCanal) : null,
      telefonoHash: c.canal === 'whatsapp' ? cifrador.hashBuscable(orgId, c.idCanal) : null,
      nombrePerfil: c.nombrePerfil,
      estadoValidacion: c.canal === 'whatsapp' ? ('pendiente' as const) : ('sin_validar' as const),
    })),
  );
  const contactoWhatsappNuevo = contactosSinValidar[3];
  if (contactoWhatsappNuevo) {
    await tx.insert(e.validaciones).values([
      {
        orgId,
        contactoId: contactoWhatsappNuevo.id,
        tokenHash: hash(`${def.slug}-token-pendiente`),
        expiraEn: dentroDe(0.4),
      },
      {
        orgId,
        contactoId: elegir(contactos, 0).id,
        tokenHash: hash(`${def.slug}-token-usado`),
        expiraEn: hace(200),
        usadoEn: hace(200.5),
        intentos: 1,
        resultado: 'validado' as const,
      },
    ]);
  }
  await tx.insert(e.contactoEtiquetas).values(
    contactos.slice(0, 9).map((c, i) => ({
      orgId,
      contactoId: c.id,
      etiquetaId: elegir(etiquetasIds, i),
    })),
  );

  // Consentimientos: altas y bajas (solo se agregan filas)
  const consentimientos: (typeof e.consentimientos.$inferInsert)[] = [];
  contactos.forEach((c, i) => {
    const base = hace(24 * (120 - i));
    const origen = elegir(['enlace', 'qr', 'delegado'] as const, i);
    consentimientos.push({
      orgId,
      contactoId: c.id,
      tipo: 'atencion',
      accion: 'alta',
      origen,
      versionTexto: 1,
      creadoEn: base,
    });
    if (i % 5 !== 4) {
      consentimientos.push({
        orgId,
        contactoId: c.id,
        tipo: 'avisos',
        accion: 'alta',
        origen,
        versionTexto: 1,
        creadoEn: base,
      });
    }
    if (i % 8 === 3) {
      consentimientos.push({
        orgId,
        contactoId: c.id,
        tipo: 'avisos',
        accion: 'baja',
        origen: 'mensaje',
        versionTexto: 1,
        mensajeIdMeta: `fake_baja_${def.slug}_${i}`,
        creadoEn: hace(24 * 10),
      });
    }
    if (i === 30) {
      consentimientos.push({
        orgId,
        contactoId: c.id,
        tipo: 'atencion',
        accion: 'baja',
        origen: 'papel',
        versionTexto: 1,
        creadoEn: hace(24 * 3),
      });
    }
    if (i === 11) {
      // Dio de baja y volvió a dar el alta con el texto vigente.
      consentimientos.push({
        orgId,
        contactoId: c.id,
        tipo: 'avisos',
        accion: 'baja',
        origen: 'mensaje',
        versionTexto: 1,
        creadoEn: hace(24 * 40),
      });
      consentimientos.push({
        orgId,
        contactoId: c.id,
        tipo: 'avisos',
        accion: 'alta',
        origen: 'enlace',
        versionTexto: def.textosConsentimiento.avisos.length,
        creadoEn: hace(24 * 2),
      });
    }
  });
  await tx.insert(e.consentimientos).values(consentimientos);

  // Conversaciones, consultas y mensajes
  const filasMensajes: (typeof e.mensajes.$inferInsert)[] = [];
  const consultasPorEscenario: string[] = [];
  let secuencia = 0;
  const siguienteIdMeta = () => `fake_msg_${def.slug}_${++secuencia}`;
  const responsableArea = (nombre: string | null) => {
    const resp = def.usuarios.find((u) => u.rol === 'area' && u.area === nombre);
    return resp ? usuario(resp.clave) : null;
  };

  for (const [indice, esc] of ESCENARIOS.entries()) {
    const canal = esc.canal ?? 'whatsapp';
    const base = elegir(contactos, indice);
    let contactoId = base.id;
    if (esc.sinValidar) {
      contactoId = elegir(
        contactosSinValidar.filter((c) => c.canal === canal),
        indice,
      ).id;
    } else if (canal !== 'whatsapp') {
      contactoId = uuidv7();
      await tx.insert(e.contactos).values({
        id: contactoId,
        orgId,
        canal,
        idCanal: `${canal}-${def.slug}-${indice}`,
        nombrePerfil: base.afiliado.nombre.split(' ')[0] ?? null,
        afiliadoId: base.afiliado.id,
        estadoValidacion: 'validado',
      });
    }
    const conversacionId = uuidv7();
    const ultimoEntrante = hace(esc.entranteHace);
    await tx.insert(e.conversaciones).values({
      id: conversacionId,
      orgId,
      contactoId,
      canal,
      ultimoEntranteEn: ultimoEntrante,
      ventanaVenceEn: new Date(ultimoEntrante.getTime() + DIA_MS),
      ultimoMensajeEn: ultimoEntrante,
      ultimaRespuestaAutomaticaEn: indice === 1 ? hace(esc.entranteHace + 2.9) : null,
      creadoEn: hace(esc.entranteHace + (esc.segundaConsulta ? 401 : 3)),
    });

    let ultimoMensaje = ultimoEntrante.getTime();
    const agregarMensaje = (
      consultaId: string | null,
      direccion: 'entrante' | 'saliente',
      origen: 'afiliado' | 'panel' | 'sistema',
      texto: string,
      cuando: Date,
      estado: 'enviado' | 'entregado' | 'leido' | 'fallido' = 'leido',
    ) => {
      ultimoMensaje = Math.max(ultimoMensaje, cuando.getTime());
      filasMensajes.push({
        id: uuidv7(),
        orgId,
        conversacionId,
        consultaId,
        direccion,
        origen,
        tipo: 'texto',
        texto,
        idMeta: siguienteIdMeta(),
        estado: direccion === 'entrante' ? 'leido' : estado,
        estadoEn: cuando,
        error: estado === 'fallido' ? 'fake: destinatario no disponible' : null,
        creadoEn: cuando,
      });
    };

    const crearConsulta = async (
      final: FinalConsulta,
      posicionTema: number,
      creadaHace: number,
      estadoHace: number,
      plazoEn: number | undefined,
    ) => {
      const { definicion: tema, id: temaId } = elegir(temas, posicionTema);
      const consultaId = uuidv7();
      const creada = hace(creadaHace);
      const horasPlazo = tema.plazoHoras ?? 24;
      await tx.insert(e.consultas).values({
        id: consultaId,
        orgId,
        conversacionId,
        temaId,
        prioridad: tema.urgente ? 'urgente' : 'normal',
        areaId: area(tema.area),
        responsableId:
          final === 'nueva' ? null : usuario(indice % 2 === 0 ? 'operadora' : 'suplente'),
        plazoVenceEn: new Date(creada.getTime() + horasPlazo * HORA_MS),
        creadoEn: creada,
      });
      await tx
        .insert(e.transicionesConsulta)
        .values({ orgId, consultaId, desde: null, hasta: 'nueva', creadoEn: creada });
      let anterior: EstadoConsulta = 'nueva';
      const pasos = CAMINOS[final];
      for (const [paso, estado] of pasos.entries()) {
        // El trigger de la base valida cada transición contra la tabla de transiciones válidas.
        await tx.update(e.consultas).set({ estado }).where(eq(e.consultas.id, consultaId));
        await tx.insert(e.transicionesConsulta).values({
          orgId,
          consultaId,
          desde: anterior,
          hasta: estado,
          creadoEn: hace(creadaHace - (paso + 1) * ((creadaHace - estadoHace) / pasos.length)),
        });
        anterior = estado;
      }
      const estadoEn = hace(estadoHace);
      await tx
        .update(e.consultas)
        .set({
          estadoDesde: estadoEn,
          reabiertaVeces: final === 'reabierta' ? 1 : 0,
          resueltaEn:
            final === 'resuelta' ? estadoEn : final === 'cerrada' ? hace(estadoHace + 168) : null,
          cerradaEn: final === 'cerrada' ? estadoEn : null,
          escaladaEn: final === 'escalada' ? estadoEn : null,
          ...(plazoEn !== undefined ? { plazoVenceEn: dentroDe(plazoEn) } : {}),
        })
        .where(eq(e.consultas.id, consultaId));
      if (['derivada', 'escalada', 'respuesta_area'].includes(final)) {
        await tx.insert(e.derivaciones).values({
          orgId,
          consultaId,
          areaId: area(tema.area) ?? elegir([...areaId.values()], 0),
          responsableId: responsableArea(tema.area),
          nota: 'Revisá el caso y respondé antes del plazo.',
          respuesta:
            final === 'respuesta_area'
              ? 'Ya revisamos tu caso: te pedimos que te acerques con la documentación.'
              : null,
          respondidaEn: final === 'respuesta_area' ? estadoEn : null,
          plazoVenceEn: dentroDe(plazoEn ?? 24),
          creadoEn: hace(estadoHace + 1),
        });
      }
      if (['en_atencion', 'derivada', 'escalada', 'reabierta'].includes(final)) {
        await tx.insert(e.notas).values({
          orgId,
          consultaId,
          usuarioId: usuario('operadora'),
          texto: 'Nota interna: llamar si no responde por el chat.',
          creadoEn: hace(estadoHace),
        });
      }
      return { consultaId, tema };
    };

    if (esc.segundaConsulta) {
      const previa = await crearConsulta(
        'cerrada',
        2,
        esc.entranteHace + 401,
        esc.entranteHace + 300,
        undefined,
      );
      agregarMensaje(
        previa.consultaId,
        'entrante',
        'afiliado',
        elegir(previa.tema.mensajes, 0),
        hace(esc.entranteHace + 400),
      );
      agregarMensaje(
        previa.consultaId,
        'saliente',
        'panel',
        'Listo, ya quedó resuelto. ¡Gracias por escribir!',
        hace(esc.entranteHace + 399),
      );
    }

    const esNueva = esc.estado === 'nueva';
    const creadaHace = esNueva ? esc.entranteHace : esc.entranteHace + 3;
    const estadoHace = esc.estadoHace ?? (esNueva ? esc.entranteHace : esc.entranteHace - 0.5);
    const principal = await crearConsulta(
      esc.estado,
      esc.tema,
      creadaHace,
      estadoHace,
      esc.plazoEn,
    );
    consultasPorEscenario.push(principal.consultaId);
    const nombreCorto = base.afiliado.nombre.split(' ')[0] ?? '';
    const texto = elegir(principal.tema.mensajes, indice);
    if (esNueva) {
      agregarMensaje(principal.consultaId, 'entrante', 'afiliado', texto, hace(esc.entranteHace));
    } else {
      agregarMensaje(principal.consultaId, 'entrante', 'afiliado', texto, hace(creadaHace));
      if (indice === 1) {
        agregarMensaje(
          principal.consultaId,
          'saliente',
          'sistema',
          def.config.mensajeFueraDeHorario,
          hace(creadaHace - 0.01),
          'entregado',
        );
      }
      agregarMensaje(
        principal.consultaId,
        'saliente',
        'panel',
        `Hola ${nombreCorto}, recibimos tu consulta.`,
        hace(creadaHace - 1),
      );
      agregarMensaje(
        esc.mensajeSinAsignar ? null : principal.consultaId,
        'entrante',
        'afiliado',
        'Gracias, quedo atento.',
        hace(esc.entranteHace),
      );
      if (['esperando_afiliado', 'resuelta', 'cerrada'].includes(esc.estado)) {
        agregarMensaje(
          principal.consultaId,
          'saliente',
          'panel',
          esc.estado === 'esperando_afiliado'
            ? '¿Nos podés enviar la documentación que te pedimos?'
            : 'Dejamos resuelta tu consulta. ¡Gracias!',
          hace(estadoHace),
          indice === 13 ? 'fallido' : 'entregado',
        );
      }
    }
    await tx
      .update(e.conversaciones)
      .set({ ultimoMensajeEn: new Date(ultimoMensaje) })
      .where(eq(e.conversaciones.id, conversacionId));
  }

  await tx.insert(e.mensajes).values(filasMensajes);
  const salientesPanel = filasMensajes.filter((m) => m.origen === 'panel');
  await tx.insert(e.adjuntos).values(
    filasMensajes
      .filter((m) => m.direccion === 'entrante')
      .slice(0, 3)
      .map((m, i) => ({
        orgId,
        mensajeId: m.id ?? '',
        tipoMime: i === 1 ? 'application/pdf' : 'image/png',
        tamanio: 120_000 + i * 5_000,
        ruta: `ficticio/${def.slug}/adjunto-${i}`,
        sha256: hash(`${def.slug}-adjunto-${i}`),
      })),
  );
  await tx.insert(e.envios).values(
    salientesPanel.map((m, i) => ({
      orgId,
      claveIdempotencia: `fake-envio-${def.slug}-${i}`,
      mensajeId: m.id,
      intentos: m.estado === 'fallido' ? 3 : 1,
      ultimoError: m.estado === 'fallido' ? 'fake: destinatario no disponible' : null,
      enviadoEn: m.estado === 'fallido' ? null : m.creadoEn,
    })),
  );
  await tx.insert(e.eventosMeta).values(
    [0, 1, 2].map((i) => ({
      orgId,
      idEvento: `fake_evt_${def.slug}_${i}`,
      canal: 'whatsapp' as const,
      payload: { simulado: true, secuencia: i },
      recibidoEn: hace(2 + i),
      procesadoEn: hace(2 + i - 0.01),
    })),
  );

  // Avisos: uno enviado a quienes tienen el permiso vigente y uno en borrador
  const permisoVigente = new Set<string>();
  for (const c of consentimientos.filter((fila) => fila.tipo === 'avisos')) {
    if (c.accion === 'alta') permisoVigente.add(c.contactoId);
    else permisoVigente.delete(c.contactoId);
  }
  const marketingId = plantillaIds[1] ?? uuidv7();
  const avisoEnviadoId = uuidv7();
  await tx.insert(e.avisos).values([
    {
      id: avisoEnviadoId,
      orgId,
      titulo: def.avisoTitulo,
      plantillaId: marketingId,
      segmentoId: segmentoIds[1] ?? null,
      programadoPara: hace(72),
      estado: 'enviado',
      cuentaCupo: true,
      creadoPor: usuario('admin'),
    },
    {
      orgId,
      titulo: `${def.avisoTitulo} (recordatorio)`,
      plantillaId: plantillaIds[0] ?? marketingId,
      segmentoId: segmentoIds[0] ?? null,
      estado: 'borrador',
      cuentaCupo: false,
      creadoPor: usuario('admin'),
    },
  ]);
  const destinatarios = contactos.filter((c) => permisoVigente.has(c.id));
  const enviosAviso = destinatarios.map((c, i) => ({ id: uuidv7(), contacto: c, indice: i }));
  await tx.insert(e.envios).values(
    enviosAviso.map(({ id, indice }) => ({
      id,
      orgId,
      claveIdempotencia: `fake-aviso-${def.slug}-${indice}`,
      intentos: 1,
      enviadoEn: hace(72),
    })),
  );
  await tx.insert(e.avisoDestinatarios).values(
    enviosAviso.map(({ id, contacto, indice }) => ({
      orgId,
      avisoId: avisoEnviadoId,
      contactoId: contacto.id,
      envioId: id,
      estado: elegir(['leido', 'entregado', 'entregado', 'leido', 'fallido'] as const, indice),
      costoEstimado: '0.0620',
    })),
  );
  const mes = `${ahora.getUTCFullYear()}-${String(ahora.getUTCMonth() + 1).padStart(2, '0')}-01`;
  await tx.insert(e.usoMensajeria).values([
    {
      orgId,
      mes,
      categoria: 'marketing',
      cantidad: destinatarios.length,
      costo: (destinatarios.length * 0.062).toFixed(4),
    },
    { orgId, mes, categoria: 'servicio', cantidad: filasMensajes.length, costo: '0' },
  ]);
  await tx.insert(e.publicacionesCanal).values([
    {
      orgId,
      texto: 'Recordatorio: la semana próxima cambian los horarios de atención.',
      publicadoEn: hace(96),
      usuarioId: usuario('admin'),
    },
    {
      orgId,
      texto: 'Ya está disponible el calendario del próximo mes.',
      publicadoEn: hace(30),
      usuarioId: usuario('admin'),
    },
  ]);
  await tx.insert(e.auditoria).values([
    {
      orgId,
      usuarioId: usuario('admin'),
      accion: 'configuracion.actualizar',
      entidad: 'organizaciones',
      entidadId: orgId,
      detalle: { campo: 'marca' },
      ip: '127.0.0.1',
    },
    {
      orgId,
      usuarioId: usuario('operadora'),
      accion: 'afiliado.abrir_ficha',
      entidad: 'afiliados',
      entidadId: elegir(afiliados, 0).id,
      ip: '127.0.0.1',
    },
    {
      orgId,
      usuarioId: usuario('admin'),
      accion: 'padron.importar',
      entidad: 'importaciones',
      entidadId: importacionId,
      ip: '127.0.0.1',
    },
  ]);
}
