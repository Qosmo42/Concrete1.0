import * as e from '@plataforma/db';
import {
  aDominio,
  cargarCalendario,
  type crearAcceso,
  guardarConsulta,
  registrarTransicion,
} from '@plataforma/db';
import {
  type ConsultaConPlazos,
  consultasACerrar,
  escalarConsulta,
  evaluarVencimientos,
  transicionar,
} from '@plataforma/domain';
import { and, desc, eq, gte, inArray, isNotNull, isNull } from 'drizzle-orm';

export type Correo = (mensaje: { para: string; asunto: string; texto: string }) => Promise<void>;

export type Dependencias = {
  acceso: ReturnType<typeof crearAcceso>;
  ahora: () => Date;
  correo: Correo;
  urlPanel: string;
};

const ACCION_AVISO_ADMIN = 'plazo.aviso_admin';
const ACCION_AVISO_AREA = 'derivacion.aviso_area';
// Para no inundar de correos en la primera corrida, solo se avisan las derivaciones recientes.
const VENTANA_AVISO_AREA_MS = 48 * 3_600_000;

async function emailsDeAdministracion(tx: e.Tx): Promise<string[]> {
  const filas = await tx
    .select({ email: e.usuarios.email })
    .from(e.miembros)
    .innerJoin(e.usuarios, eq(e.usuarios.id, e.miembros.usuarioId))
    .where(and(eq(e.miembros.rol, 'admin'), eq(e.miembros.activo, true)));
  return filas.map((f) => f.email);
}

async function auditadas(tx: e.Tx, accion: string): Promise<Set<string>> {
  const filas = await tx
    .select({ id: e.auditoria.entidadId })
    .from(e.auditoria)
    .where(eq(e.auditoria.accion, accion));
  return new Set(filas.flatMap((f) => (f.id ? [f.id] : [])));
}

// Escala las derivaciones vencidas y avisa a la administración de las urgentes que vencieron
// fuera del horario de atención. Cada corrida es idempotente.
export async function procesarVencimientos(
  dep: Dependencias,
  orgId: string,
): Promise<{ escaladas: number; avisadas: number }> {
  const ahora = dep.ahora();
  const { escaladas, paraAvisar, destinatarios } = await dep.acceso.withOrg(orgId, async (tx) => {
    const calendario = await cargarCalendario(tx);
    const abiertas = await tx
      .select()
      .from(e.consultas)
      .where(
        inArray(e.consultas.estado, [
          'nueva',
          'en_atencion',
          'derivada',
          'respuesta_area',
          'esperando_afiliado',
          'escalada',
        ]),
      );
    const derivaciones = abiertas.length
      ? await tx
          .select()
          .from(e.derivaciones)
          .where(
            inArray(
              e.derivaciones.consultaId,
              abiertas.map((c) => c.id),
            ),
          )
          .orderBy(desc(e.derivaciones.creadoEn))
      : [];
    const plazoDeArea = new Map<string, Date | null>();
    for (const d of derivaciones) {
      if (!plazoDeArea.has(d.consultaId)) plazoDeArea.set(d.consultaId, d.plazoVenceEn);
    }
    const consultas: ConsultaConPlazos[] = abiertas.map((c) => ({
      ...aDominio(c),
      derivacionPlazoVenceEn: plazoDeArea.get(c.id) ?? null,
    }));
    const acciones = evaluarVencimientos({
      consultas,
      ahora,
      calendario,
      avisadas: await auditadas(tx, ACCION_AVISO_ADMIN),
    });

    let escaladas = 0;
    const paraAvisar: string[] = [];
    for (const accion of acciones) {
      if (accion.tipo === 'avisar_administracion') {
        paraAvisar.push(accion.consultaId);
        continue;
      }
      const fila = abiertas.find((c) => c.id === accion.consultaId);
      if (!fila) continue;
      const escalada = escalarConsulta({ consulta: aDominio(fila), ahora });
      await guardarConsulta(tx, escalada);
      await registrarTransicion(tx, orgId, fila.id, fila.estado, 'escalada', null, 'plazo vencido');
      escaladas++;
    }
    return {
      escaladas,
      paraAvisar,
      destinatarios: paraAvisar.length ? await emailsDeAdministracion(tx) : [],
    };
  });

  let avisadas = 0;
  if (paraAvisar.length > 0 && destinatarios.length > 0) {
    // El correo no lleva nombres ni contenido: solo la cantidad y el enlace al panel.
    const texto = `Hay ${paraAvisar.length} consulta(s) urgente(s) con el plazo vencido fuera del horario de atención. Revisalas en el panel: ${dep.urlPanel}/bandeja`;
    try {
      for (const para of destinatarios) {
        await dep.correo({ para, asunto: 'Consultas urgentes vencidas', texto });
      }
      await dep.acceso.withOrg(orgId, async (tx) => {
        await tx.insert(e.auditoria).values(
          paraAvisar.map((id) => ({
            orgId,
            accion: ACCION_AVISO_ADMIN,
            entidad: 'consultas',
            entidadId: id,
          })),
        );
      });
      avisadas = paraAvisar.length;
    } catch {
      // Sin marca de aviso: se reintenta en la próxima corrida.
    }
  }
  return { escaladas, avisadas };
}

// Resuelta y Esperando afiliado pasan a Cerrada tras los días configurados sin novedades.
export async function procesarCierres(
  dep: Dependencias,
  orgId: string,
): Promise<{ cerradas: number }> {
  const ahora = dep.ahora();
  return dep.acceso.withOrg(orgId, async (tx) => {
    const [config] = await tx.select().from(e.configuracionAtencion);
    const candidatas = await tx
      .select()
      .from(e.consultas)
      .where(inArray(e.consultas.estado, ['resuelta', 'esperando_afiliado']));
    const ids = consultasACerrar({
      consultas: candidatas.map(aDominio),
      ahora,
      dias: config?.diasCierreAutomatico ?? 7,
    });
    for (const id of ids) {
      const fila = candidatas.find((c) => c.id === id);
      if (!fila) continue;
      await guardarConsulta(tx, transicionar(aDominio(fila), 'cerrada', ahora));
      await registrarTransicion(tx, orgId, id, fila.estado, 'cerrada', null, 'cierre automático');
    }
    return { cerradas: ids.length };
  });
}

// Correo al área cuando le derivan una consulta. Sin nombres ni texto de la conversación.
export async function procesarAvisosAAreas(
  dep: Dependencias,
  orgId: string,
): Promise<{ enviados: number }> {
  const ahora = dep.ahora();
  const pendientes = await dep.acceso.withOrg(orgId, async (tx) => {
    const yaAvisadas = await auditadas(tx, ACCION_AVISO_AREA);
    const [org] = await tx.select({ zona: e.organizaciones.zonaHoraria }).from(e.organizaciones);
    const filas = await tx
      .select({
        id: e.derivaciones.id,
        plazoVenceEn: e.derivaciones.plazoVenceEn,
        area: e.areas.nombre,
        email: e.areas.emailAviso,
        tema: e.temas.nombre,
      })
      .from(e.derivaciones)
      .innerJoin(e.consultas, eq(e.consultas.id, e.derivaciones.consultaId))
      .innerJoin(e.areas, eq(e.areas.id, e.derivaciones.areaId))
      .leftJoin(e.temas, eq(e.temas.id, e.consultas.temaId))
      .where(
        and(
          eq(e.consultas.estado, 'derivada'),
          isNull(e.derivaciones.respondidaEn),
          isNotNull(e.areas.emailAviso),
          gte(e.derivaciones.creadoEn, new Date(ahora.getTime() - VENTANA_AVISO_AREA_MS)),
        ),
      );
    return {
      zona: org?.zona ?? 'America/Argentina/Buenos_Aires',
      filas: filas.filter((f) => !yaAvisadas.has(f.id)),
    };
  });

  let enviados = 0;
  for (const d of pendientes.filas) {
    if (!d.email) continue;
    const plazo = d.plazoVenceEn
      ? new Intl.DateTimeFormat('es-AR', {
          dateStyle: 'short',
          timeStyle: 'short',
          timeZone: pendientes.zona,
        }).format(d.plazoVenceEn)
      : 'sin plazo definido';
    try {
      await dep.correo({
        para: d.email,
        asunto: `Nueva consulta derivada a ${d.area}`,
        texto: `Te derivaron una consulta (${d.tema ?? 'sin tema'}). Plazo para responder: ${plazo}. Respondela desde el panel: ${dep.urlPanel}/area`,
      });
    } catch {
      continue;
    }
    await dep.acceso.withOrg(orgId, (tx) =>
      tx
        .insert(e.auditoria)
        .values({ orgId, accion: ACCION_AVISO_AREA, entidad: 'derivaciones', entidadId: d.id }),
    );
    enviados++;
  }
  return { enviados };
}
