import { randomUUID } from 'node:crypto';
import * as e from '@plataforma/db';
import { crearAcceso } from '@plataforma/db';
import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, inject, it } from 'vitest';
import {
  type Correo,
  procesarAvisosAAreas,
  procesarCierres,
  procesarVencimientos,
} from '../src/trabajos';

const A = inject('orgs')['comercio-litoral'] as string;
const B = inject('orgs')['mutual-parana'] as string;
const acceso = crearAcceso(inject('urls').app, 4);
afterAll(() => acceso.cerrar());

// Lunes 21/12/2026 10:00 en Argentina (dentro del horario sembrado).
const AHORA = new Date('2026-12-21T13:00:00Z');
const horas = (h: number) => new Date(AHORA.getTime() - h * 3_600_000);

function correoFalso() {
  const enviados: { para: string; asunto: string; texto: string }[] = [];
  const correo: Correo = async (m) => {
    enviados.push(m);
  };
  return { enviados, correo };
}

type Opciones = {
  org?: string;
  estado?: 'nueva' | 'en_atencion' | 'derivada' | 'resuelta' | 'esperando_afiliado';
  prioridad?: 'normal' | 'urgente';
  plazoDerivacion?: Date | null;
  plazoConsulta?: Date | null;
  resueltaEn?: Date;
  estadoDesde?: Date;
  nombrePerfil?: string;
};

// Crea contacto, conversación y consulta llevándola por transiciones válidas.
async function crearConsulta(o: Opciones = {}) {
  const org = o.org ?? A;
  const ids = { contacto: randomUUID(), conv: randomUUID(), consulta: randomUUID() };
  return acceso.withOrg(org, async (tx) => {
    await tx.insert(e.contactos).values({
      id: ids.contacto,
      orgId: org,
      canal: 'whatsapp',
      idCanal: `fake-${ids.contacto}`,
      nombrePerfil: o.nombrePerfil ?? 'Persona de prueba',
    });
    await tx
      .insert(e.conversaciones)
      .values({ id: ids.conv, orgId: org, contactoId: ids.contacto, canal: 'whatsapp' });
    await tx.insert(e.consultas).values({
      id: ids.consulta,
      orgId: org,
      conversacionId: ids.conv,
      estado: 'nueva',
      prioridad: o.prioridad ?? 'normal',
      plazoVenceEn: o.plazoConsulta ?? null,
    });
    const camino: Record<
      string,
      ('en_atencion' | 'derivada' | 'resuelta' | 'esperando_afiliado')[]
    > = {
      nueva: [],
      en_atencion: ['en_atencion'],
      derivada: ['en_atencion', 'derivada'],
      resuelta: ['en_atencion', 'resuelta'],
      esperando_afiliado: ['en_atencion', 'derivada'],
    };
    for (const estado of camino[o.estado ?? 'nueva'] ?? []) {
      await tx.update(e.consultas).set({ estado }).where(eq(e.consultas.id, ids.consulta));
    }
    if (o.estado === 'esperando_afiliado') {
      await tx
        .update(e.consultas)
        .set({ estado: 'respuesta_area' })
        .where(eq(e.consultas.id, ids.consulta));
      await tx
        .update(e.consultas)
        .set({ estado: 'esperando_afiliado' })
        .where(eq(e.consultas.id, ids.consulta));
    }
    if (o.estado === 'derivada') {
      const [area] = await tx.select().from(e.areas);
      await tx.insert(e.derivaciones).values({
        orgId: org,
        consultaId: ids.consulta,
        areaId: area?.id ?? '',
        nota: 'Nota de prueba confidencial',
        plazoVenceEn: o.plazoDerivacion ?? null,
        creadoEn: horas(1),
      });
    }
    if (o.resueltaEn) {
      await tx
        .update(e.consultas)
        .set({ resueltaEn: o.resueltaEn })
        .where(eq(e.consultas.id, ids.consulta));
    }
    if (o.estadoDesde) {
      await tx
        .update(e.consultas)
        .set({ estadoDesde: o.estadoDesde })
        .where(eq(e.consultas.id, ids.consulta));
    }
    return ids;
  });
}

const estadoDe = (org: string, id: string) =>
  acceso.withOrg(
    org,
    async (tx) => (await tx.select().from(e.consultas).where(eq(e.consultas.id, id)))[0]?.estado,
  );

describe('vencimientos de derivaciones', () => {
  it('escala una derivada con el plazo del área vencido y no toca las que están a tiempo', async () => {
    const vencida = await crearConsulta({ estado: 'derivada', plazoDerivacion: horas(2) });
    const aTiempo = await crearConsulta({
      estado: 'derivada',
      plazoDerivacion: new Date(AHORA.getTime() + 5 * 3_600_000),
    });
    const { correo } = correoFalso();
    const r = await procesarVencimientos(
      { acceso, ahora: () => AHORA, correo, urlPanel: 'http://panel' },
      A,
    );
    expect(r.escaladas).toBeGreaterThanOrEqual(1);
    expect(await estadoDe(A, vencida.consulta)).toBe('escalada');
    expect(await estadoDe(A, aTiempo.consulta)).toBe('derivada');

    const transiciones = await acceso.withOrg(A, (tx) =>
      tx
        .select()
        .from(e.transicionesConsulta)
        .where(eq(e.transicionesConsulta.consultaId, vencida.consulta)),
    );
    expect(transiciones.at(-1)).toMatchObject({ desde: 'derivada', hasta: 'escalada' });
  });

  it('es idempotente: una segunda corrida no vuelve a escalar', async () => {
    const c = await crearConsulta({ estado: 'derivada', plazoDerivacion: horas(3) });
    const dep = {
      acceso,
      ahora: () => AHORA,
      correo: correoFalso().correo,
      urlPanel: 'http://panel',
    };
    await procesarVencimientos(dep, A);
    const antes = await acceso.withOrg(A, (tx) =>
      tx
        .select()
        .from(e.transicionesConsulta)
        .where(eq(e.transicionesConsulta.consultaId, c.consulta)),
    );
    const segunda = await procesarVencimientos(dep, A);
    const despues = await acceso.withOrg(A, (tx) =>
      tx
        .select()
        .from(e.transicionesConsulta)
        .where(eq(e.transicionesConsulta.consultaId, c.consulta)),
    );
    expect(despues).toHaveLength(antes.length);
    expect(segunda.escaladas).toBe(0);
  });

  it('una urgente que vence fuera de horario avisa a la administración una sola vez, sin datos personales', async () => {
    // Domingo 20/12 a las 12:00: fuera del horario de atención.
    const domingo = new Date('2026-12-20T15:00:00Z');
    const c = await crearConsulta({
      estado: 'en_atencion',
      prioridad: 'urgente',
      plazoConsulta: domingo,
      nombrePerfil: 'Nombre Reservado',
    });
    const { enviados, correo } = correoFalso();
    const dep = { acceso, ahora: () => AHORA, correo, urlPanel: 'http://panel' };
    const primera = await procesarVencimientos(dep, A);
    expect(primera.avisadas).toBeGreaterThanOrEqual(1);
    const paraAdmin = enviados.filter((m) => m.para.startsWith('admin@'));
    expect(paraAdmin.length).toBeGreaterThanOrEqual(1);
    for (const m of enviados) {
      expect(m.texto).not.toMatch(/Nombre Reservado|Nota de prueba/);
      expect(m.texto).toContain('http://panel');
    }
    const enviadosAntes = enviados.length;
    await procesarVencimientos(dep, A);
    expect(enviados.length).toBe(enviadosAntes);
    expect(await estadoDe(A, c.consulta)).toBe('en_atencion');
  });
});

describe('cierre automático', () => {
  it('cierra Resuelta y Esperando afiliado tras los días configurados, no antes', async () => {
    const vieja = await crearConsulta({ estado: 'resuelta', resueltaEn: horas(24 * 8) });
    const reciente = await crearConsulta({ estado: 'resuelta', resueltaEn: horas(24 * 2) });
    const esperando = await crearConsulta({
      estado: 'esperando_afiliado',
      estadoDesde: horas(24 * 9),
    });
    const r = await procesarCierres(
      { acceso, ahora: () => AHORA, correo: correoFalso().correo, urlPanel: '' },
      A,
    );
    expect(r.cerradas).toBeGreaterThanOrEqual(2);
    expect(await estadoDe(A, vieja.consulta)).toBe('cerrada');
    expect(await estadoDe(A, esperando.consulta)).toBe('cerrada');
    expect(await estadoDe(A, reciente.consulta)).toBe('resuelta');
  });

  it('no actúa sobre otra organización', async () => {
    const deB = await crearConsulta({ org: B, estado: 'resuelta', resueltaEn: horas(24 * 30) });
    await procesarCierres(
      { acceso, ahora: () => AHORA, correo: correoFalso().correo, urlPanel: '' },
      A,
    );
    expect(await estadoDe(B, deB.consulta)).toBe('resuelta');
    await procesarCierres(
      { acceso, ahora: () => AHORA, correo: correoFalso().correo, urlPanel: '' },
      B,
    );
    expect(await estadoDe(B, deB.consulta)).toBe('cerrada');
  });
});

describe('aviso por correo a las áreas', () => {
  it('avisa al correo del área una sola vez, sin el texto de la nota ni datos de la persona', async () => {
    await crearConsulta({
      estado: 'derivada',
      plazoDerivacion: new Date(AHORA.getTime() + 9 * 3_600_000),
      nombrePerfil: 'Otra Persona Reservada',
    });
    const { enviados, correo } = correoFalso();
    const dep = { acceso, ahora: () => AHORA, correo, urlPanel: 'http://panel' };
    const r = await procesarAvisosAAreas(dep, A);
    expect(r.enviados).toBeGreaterThanOrEqual(1);
    expect(enviados[0]?.para).toMatch(/@comercio-litoral\.ejemplo\.test$/);
    for (const m of enviados) expect(m.texto).not.toMatch(/Otra Persona Reservada|Nota de prueba/);
    const total = enviados.length;
    const otra = await procesarAvisosAAreas(dep, A);
    expect(otra.enviados).toBe(0);
    expect(enviados.length).toBe(total);
  });

  it('si el correo falla, no marca la derivación como avisada y la reintenta después', async () => {
    await crearConsulta({
      estado: 'derivada',
      plazoDerivacion: new Date(AHORA.getTime() + 9 * 3_600_000),
    });
    const roto: Correo = async () => {
      throw new Error('smtp caído');
    };
    const fallida = await procesarAvisosAAreas(
      { acceso, ahora: () => AHORA, correo: roto, urlPanel: 'http://panel' },
      A,
    );
    expect(fallida.enviados).toBe(0);
    const { enviados, correo } = correoFalso();
    const ok = await procesarAvisosAAreas(
      { acceso, ahora: () => AHORA, correo, urlPanel: 'http://panel' },
      A,
    );
    expect(ok.enviados).toBeGreaterThanOrEqual(1);
    expect(enviados.length).toBe(ok.enviados);
  });
});
