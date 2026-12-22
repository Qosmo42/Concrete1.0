import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as e from '@plataforma/db';
import { cargarEntorno } from '@plataforma/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { crearApp } from '../src/app';
import type { Contexto } from '../src/contexto';
import { crearContexto } from '../src/crear-contexto';
import { recibirEvento } from '../src/entrante';

const A = 'comercio-litoral';
const B = 'mutual-parana';
// Lunes 21/12/2026, 10:00 en Argentina: dentro del horario de atención sembrado.
const LUNES_10 = new Date('2026-12-21T13:00:00Z');

let servidor: Server;
let contexto: Contexto;
let base = '';
const eventos: { orgId: string; evento: string }[] = [];

async function pedir(
  ruta: string,
  opciones: { metodo?: string; cuerpo?: unknown; cookie?: string } = {},
) {
  const respuesta = await fetch(`${base}${ruta}`, {
    method: opciones.metodo ?? (opciones.cuerpo ? 'POST' : 'GET'),
    headers: {
      'content-type': 'application/json',
      ...(opciones.cookie ? { cookie: opciones.cookie } : {}),
    },
    body: opciones.cuerpo ? JSON.stringify(opciones.cuerpo) : undefined,
  });
  const texto = await respuesta.text();
  return {
    estado: respuesta.status,
    json: texto ? JSON.parse(texto) : null,
    cabeceras: respuesta.headers,
  };
}

async function ingresar(slug: string, clave: string): Promise<string> {
  const r = await pedir('/api/dev/sesion', {
    cuerpo: { slug, email: `${clave}@${slug}.ejemplo.test` },
  });
  expect(r.estado).toBe(200);
  return (r.cabeceras.get('set-cookie') ?? '').split(';')[0] ?? '';
}

const simular = (
  slug: string,
  texto: string,
  idContacto = '5493400000001',
  canal = 'whatsapp',
  perfil = 'Contacto de prueba',
) =>
  pedir('/api/dev/simulador/mensaje', {
    cuerpo: { slug, canal, idContacto, nombrePerfil: perfil, texto },
  });

beforeAll(async () => {
  const urls = inject('urls');
  const claves = inject('claves');
  const entorno = cargarEntorno({
    NODE_ENV: 'test',
    APP_DATABASE_URL: urls.app,
    CLAVE_CIFRADO: claves.cifrado,
    CLAVE_HASH: claves.hash,
    DEV_ORG_SLUGS: `${A},${B}`,
  });
  const ctx = crearContexto(entorno, (orgId, evento) => {
    eventos.push({ orgId, evento });
  });
  ctx.ahora = () => LUNES_10;
  contexto = ctx;
  await new Promise<void>((resolver) => {
    servidor = crearApp(ctx).listen(0, () => resolver());
  });
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});

afterAll(() => {
  servidor.close();
});

describe('flujo desde el simulador', () => {
  it('un mensaje nuevo crea contacto, conversación y consulta, y responde con el menú de temas', async () => {
    const r = await simular(A, 'Hola, necesito consultar algo');
    expect(r.estado).toBe(201);
    expect(r.json.resultados[0]).toMatchObject({ duplicado: false });

    const cookie = await ingresar(A, 'operadora');
    const bandeja = await pedir('/api/bandeja?q=consultar', { cookie });
    expect(bandeja.estado).toBe(200);
    const item = bandeja.json.find((i: { nombre: string }) => i.nombre === 'Contacto de prueba');
    expect(item).toBeDefined();
    expect(item.consulta.estado).toBe('nueva');
    expect(item.consulta.sinAsignar).toBe(true);
    expect(eventos.some((e) => e.evento === 'bandeja:cambio')).toBe(true);

    const detalle = await pedir(`/api/conversaciones/${item.id}`, { cookie });
    const textos = detalle.json.mensajes.map(
      (m: { origen: string; texto: string }) => `${m.origen}:${m.texto}`,
    );
    expect(textos[0]).toBe('afiliado:Hola, necesito consultar algo');
    expect(textos[1]).toMatch(/^sistema:¡Hola! Te escribimos de Sindicato/);
    expect(detalle.json.consentimientos).toBeDefined();
  });

  it('elegir un número del menú clasifica la consulta con su tema y su plazo', async () => {
    await simular(A, '1');
    const cookie = await ingresar(A, 'operadora');
    const bandeja = await pedir('/api/bandeja', { cookie });
    const item = bandeja.json.find((i: { nombre: string }) => i.nombre === 'Contacto de prueba');
    expect(item.consulta.tema).toBeTruthy();
    expect(item.consulta.plazoVenceEn).toBeTruthy();
  });

  it('la operadora responde: la consulta pasa a En atención y queda a su cargo', async () => {
    const cookie = await ingresar(A, 'operadora');
    const bandeja = await pedir('/api/bandeja', { cookie });
    const item = bandeja.json.find((i: { nombre: string }) => i.nombre === 'Contacto de prueba');
    const r = await pedir(`/api/conversaciones/${item.id}/mensajes`, {
      cuerpo: { texto: 'Hola, te ayudamos enseguida' },
      cookie,
    });
    expect(r.estado).toBe(201);
    const detalle = await pedir(`/api/conversaciones/${item.id}`, { cookie });
    expect(detalle.json.consultas.at(-1).estado).toBe('en_atencion');
    expect(detalle.json.mensajes.at(-1)).toMatchObject({
      origen: 'panel',
      texto: 'Hola, te ayudamos enseguida',
    });
  });

  it('una nota interna no sale al canal', async () => {
    const cookie = await ingresar(A, 'operadora');
    const bandeja = await pedir('/api/bandeja', { cookie });
    const item = bandeja.json.find((i: { nombre: string }) => i.nombre === 'Contacto de prueba');
    const antes = (await pedir(`/api/conversaciones/${item.id}`, { cookie })).json.mensajes.length;
    await pedir(`/api/conversaciones/${item.id}/mensajes`, {
      cuerpo: { texto: 'Revisar con legales', nota: true },
      cookie,
    });
    const despues = await pedir(`/api/conversaciones/${item.id}`, { cookie });
    expect(despues.json.mensajes).toHaveLength(antes);
    expect(despues.json.notas.at(-1).texto).toBe('Revisar con legales');
  });

  it('el mismo evento recibido dos veces se procesa una sola vez', async () => {
    const payload = contexto.adaptadores.whatsapp.construirEvento({
      cuentaExterna: `fake-whatsapp-${A}`,
      idContacto: '5493400000002',
      nombrePerfil: 'Contacto duplicado',
      texto: 'mensaje único',
      ahora: LUNES_10,
    });
    const primero = await recibirEvento(contexto, 'whatsapp', payload);
    const segundo = await recibirEvento(contexto, 'whatsapp', payload);
    expect(primero[0]?.duplicado).toBe(false);
    expect(segundo[0]?.duplicado).toBe(true);

    const cookie = await ingresar(A, 'operadora');
    const bandeja = await pedir('/api/bandeja', { cookie });
    const item = bandeja.json.find((i: { nombre: string }) => i.nombre === 'Contacto duplicado');
    const detalle = await pedir(`/api/conversaciones/${item.id}`, { cookie });
    const entrantes = detalle.json.mensajes.filter(
      (m: { direccion: string }) => m.direccion === 'entrante',
    );
    expect(entrantes).toHaveLength(1);
  });

  it('BAJA responde una confirmación, y deja al contacto sin permiso de avisos', async () => {
    const orgId = inject('orgs')[A] as string;
    await simular(A, 'Hola', '5493400000003');
    await contexto.acceso.withOrg(orgId, async (tx) => {
      const [contacto] = await tx
        .select()
        .from(e.contactos)
        .where(eq(e.contactos.idCanal, '5493400000003'));
      await tx.insert(e.consentimientos).values({
        orgId,
        contactoId: contacto?.id ?? '',
        tipo: 'avisos',
        accion: 'alta',
        origen: 'enlace',
        versionTexto: 1,
      });
    });
    await simular(A, 'BAJA', '5493400000003');
    const { respuestas, registros } = await contexto.acceso.withOrg(orgId, async (tx) => {
      const [contacto] = await tx
        .select()
        .from(e.contactos)
        .where(eq(e.contactos.idCanal, '5493400000003'));
      const [conv] = await tx
        .select()
        .from(e.conversaciones)
        .where(eq(e.conversaciones.contactoId, contacto?.id ?? ''));
      const mensajes = await tx
        .select()
        .from(e.mensajes)
        .where(eq(e.mensajes.conversacionId, conv?.id ?? ''));
      return {
        respuestas: mensajes.filter((m) => m.origen === 'sistema').map((m) => m.texto),
        consultas: await tx
          .select()
          .from(e.consultas)
          .where(eq(e.consultas.conversacionId, conv?.id ?? '')),
        registros: await tx
          .select()
          .from(e.consentimientos)
          .where(eq(e.consentimientos.contactoId, contacto?.id ?? '')),
      };
    });
    expect(respuestas.at(-1)).toMatch(/no vas a recibir más avisos/);
    const avisos = registros
      .filter((r) => r.tipo === 'avisos')
      .sort((a, b) => +a.creadoEn - +b.creadoEn);
    expect(avisos.map((r) => r.accion)).toEqual(['alta', 'baja']);
    expect(avisos.at(-1)?.origen).toBe('mensaje');
    expect(registros.filter((r) => r.tipo === 'atencion').every((r) => r.accion !== 'baja')).toBe(
      true,
    );
  });
});

describe('aislamiento entre organizaciones y permisos', () => {
  it('la sesión de una organización no ve ni abre conversaciones de la otra', async () => {
    await simular(A, 'consulta de A', '5493400000004');
    const cookieA = await ingresar(A, 'operadora');
    const cookieB = await ingresar(B, 'operadora');
    const deA = await pedir('/api/bandeja', { cookie: cookieA });
    const idDeA = deA.json[0].id as string;

    const deB = await pedir('/api/bandeja', { cookie: cookieB });
    expect(deB.json.map((i: { id: string }) => i.id)).not.toContain(idDeA);
    const abrir = await pedir(`/api/conversaciones/${idDeA}`, { cookie: cookieB });
    expect(abrir.estado).toBe(404);
    const escribir = await pedir(`/api/conversaciones/${idDeA}/mensajes`, {
      cuerpo: { texto: 'intruso' },
      cookie: cookieB,
    });
    expect(escribir.estado).toBe(404);
  });

  it('sin sesión no hay acceso, y un rol sin permiso de atención recibe 403', async () => {
    expect((await pedir('/api/bandeja')).estado).toBe(401);
    const comision = await ingresar(A, 'comision');
    expect((await pedir('/api/bandeja', { cookie: comision })).estado).toBe(403);
  });

  it('una cookie manipulada se rechaza', async () => {
    const cookie = await ingresar(A, 'operadora');
    const [nombre, valor] = cookie.split('=');
    const [cuerpo] = (valor ?? '').split('.');
    const falsa = `${nombre}=${cuerpo}.firmafalsa`;
    expect((await pedir('/api/sesion', { cookie: falsa })).estado).toBe(401);
  });

  it('el simulador rechaza una organización fuera de la lista de desarrollo', async () => {
    const r = await simular('otra-org', 'hola');
    expect(r.estado).toBe(404);
  });
});

describe('circuito de derivación y revisión', () => {
  it('operadora deriva, el área responde, la operadora revisa y envía, y la consulta se resuelve', async () => {
    await simular(
      A,
      'Necesito ayuda con un despido',
      '5493400000010',
      'whatsapp',
      'Caso de derivación',
    );
    const operadora = await ingresar(A, 'operadora');
    const lista = (await pedir('/api/bandeja', { cookie: operadora })).json as {
      id: string;
      nombre: string;
    }[];
    const propia = lista.find((i) => i.nombre === 'Caso de derivación');
    expect(propia).toBeDefined();
    const detalle = await pedir(`/api/conversaciones/${propia?.id}`, { cookie: operadora });
    const consultaId = detalle.json.consultas.at(-1).id as string;

    const areas = (await pedir('/api/areas', { cookie: operadora })).json as {
      id: string;
      nombre: string;
    }[];
    const legal = areas.find((a) => a.nombre === 'Asesoría Legal');
    const gremial = areas.find((a) => a.nombre === 'Secretaría Gremial');
    expect(legal && gremial).toBeTruthy();

    // Sin nota no se puede derivar.
    const sinNota = await pedir(`/api/consultas/${consultaId}/derivar`, {
      cuerpo: { areaId: legal?.id, nota: '  ' },
      cookie: operadora,
    });
    expect(sinNota.estado).toBe(400);

    const derivar = await pedir(`/api/consultas/${consultaId}/derivar`, {
      cuerpo: { areaId: legal?.id, nota: 'Consulta por despido, revisar indemnización' },
      cookie: operadora,
    });
    expect(derivar.estado).toBe(201);

    // El área ve su derivación; otra área no.
    const areaLegal = await ingresar(A, 'legal');
    const pendientes = (await pedir('/api/area/derivaciones', { cookie: areaLegal })).json as {
      id: string;
      nota: string;
      consultaId: string;
    }[];
    const mia = pendientes.find((d) => d.consultaId === consultaId);
    expect(mia?.nota).toContain('indemnización');
    const areaGremial = await ingresar(A, 'gremial');
    const deGremial = (await pedir('/api/area/derivaciones', { cookie: areaGremial })).json as {
      consultaId: string;
    }[];
    expect(deGremial.some((d) => d.consultaId === consultaId)).toBe(false);
    const intruso = await pedir(`/api/area/derivaciones/${mia?.id}/responder`, {
      cuerpo: { texto: 'no me corresponde' },
      cookie: areaGremial,
    });
    expect(intruso.estado).toBe(404);

    // El área responde; la consulta queda en "Respuesta del área".
    const responde = await pedir(`/api/area/derivaciones/${mia?.id}/responder`, {
      cuerpo: { texto: 'Corresponde indemnización completa' },
      cookie: areaLegal,
    });
    expect(responde.estado).toBe(200);
    const trasRespuesta = await pedir(`/api/conversaciones/${propia?.id}`, { cookie: operadora });
    expect(trasRespuesta.json.consultas.at(-1).estado).toBe('respuesta_area');

    // La operadora revisa, ajusta el texto y lo envía resolviendo la consulta.
    const revisar = await pedir(`/api/consultas/${consultaId}/revisar`, {
      cuerpo: { texto: 'Te confirmamos que te corresponde la indemnización.', resolver: true },
      cookie: operadora,
    });
    expect(revisar.estado).toBe(200);
    const final = await pedir(`/api/conversaciones/${propia?.id}`, { cookie: operadora });
    expect(final.json.consultas.at(-1).estado).toBe('resuelta');
    expect(final.json.mensajes.at(-1).texto).toContain('indemnización');
  });

  it('no se puede revisar una consulta que no está en Respuesta del área', async () => {
    await simular(A, 'Consulta sin derivar', '5493400000011', 'whatsapp', 'Sin derivar');
    const operadora = await ingresar(A, 'operadora');
    const lista = (await pedir('/api/bandeja', { cookie: operadora })).json as {
      nombre: string;
      consulta: { id: string };
    }[];
    const item = lista.find((i) => i.nombre === 'Sin derivar');
    expect(item).toBeDefined();
    const r = await pedir(`/api/consultas/${item?.consulta.id}/revisar`, {
      cuerpo: { texto: 'x', resolver: false },
      cookie: operadora,
    });
    expect(r.estado).toBe(404);
  });
});

describe('afiliados, configuración, avisos e indicadores', () => {
  it('la ficha muestra el DNI enmascarado y se busca por nombre sin exponer el DNI completo', async () => {
    const cookie = await ingresar(A, 'operadora');
    const lista = await pedir('/api/afiliados?q=a', { cookie });
    expect(lista.estado).toBe(200);
    expect(lista.json.length).toBeGreaterThan(0);
    expect(JSON.stringify(lista.json)).not.toMatch(/dni/i);
    const ficha = await pedir(`/api/afiliados/${lista.json[0].id}`, { cookie });
    expect(ficha.estado).toBe(200);
    expect(ficha.json.afiliado.dni).toMatch(/^\*+\d{3}$/);
    expect(ficha.json.permisos).toHaveProperty('avisos');
  });

  it('una persona de otra organización no se puede abrir', async () => {
    const a = await ingresar(A, 'operadora');
    const b = await ingresar(B, 'operadora');
    const id = (await pedir('/api/afiliados?q=a', { cookie: a })).json[0].id;
    expect((await pedir(`/api/afiliados/${id}`, { cookie: b })).estado).toBe(404);
  });

  it('solo la administración cambia la configuración', async () => {
    const operadora = await ingresar(A, 'operadora');
    expect((await pedir('/api/configuracion', { cookie: operadora })).estado).toBe(403);
    const admin = await ingresar(A, 'admin');
    const conf = await pedir('/api/configuracion', { cookie: admin });
    expect(conf.estado).toBe(200);
    expect(conf.json.marca.colorPrincipal).toMatch(/^#/);
    const malColor = await pedir('/api/configuracion/marca', {
      metodo: 'PUT',
      cuerpo: { ...conf.json.marca, colorPrincipal: 'verde' },
      cookie: admin,
    });
    expect(malColor.estado).toBe(400);
    const nuevo = await pedir('/api/configuracion/textos', {
      cuerpo: { tipo: 'atencion', texto: 'Aceptás que respondamos tus consultas por este canal.' },
      cookie: admin,
    });
    expect(nuevo.estado).toBe(201);
    expect(nuevo.json.version).toBeGreaterThan(1);
  });

  it('el aviso llega solo a quienes dieron permiso y respeta el cupo', async () => {
    const admin = await ingresar(A, 'admin');
    const vista = await pedir('/api/avisos', { cookie: admin });
    expect(vista.estado).toBe(200);
    const marketing = vista.json.plantillas.find(
      (p: { categoria: string }) => p.categoria === 'marketing',
    );
    const previa = await pedir('/api/avisos/previa', { cookie: admin });
    expect(previa.json.conPermiso + previa.json.sinPermiso).toBe(previa.json.total);
    expect(previa.json.sinPermiso).toBeGreaterThan(0);

    // Cupo en cero: un aviso de marketing con destinatarios no sale.
    await pedir('/api/configuracion/atencion', {
      metodo: 'PUT',
      cuerpo: {
        ...(await pedir('/api/configuracion', { cookie: admin })).json.atencion,
        cupoAvisosMensual: 0,
      },
      cookie: admin,
    });
    const sinCupo = await pedir('/api/avisos', {
      cuerpo: { titulo: 'Prueba', plantillaId: marketing.id, valor: 'viernes' },
      cookie: admin,
    });
    expect(previa.json.conPermiso).toBeGreaterThan(0);
    expect(sinCupo.estado).toBe(409);
    expect(sinCupo.json.codigo).toBe('CUPO_AGOTADO');
  });

  it('los indicadores no traen nombres ni mensajes, y la comisión sí puede verlos', async () => {
    const comision = await ingresar(A, 'comision');
    const r = await pedir('/api/indicadores', { cookie: comision });
    expect(r.estado).toBe(200);
    expect(r.json.resumen.abiertas).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(r.json)).not.toMatch(/texto|nombre|dni/i);
    expect((await pedir('/api/bandeja', { cookie: comision })).estado).toBe(403);
    expect((await pedir('/api/afiliados', { cookie: comision })).estado).toBe(403);
  });
});

describe('reportes estadísticos con filtros', () => {
  const rango = (extra = '') => `desde=2026-01-01&hasta=2026-12-31${extra}`;

  it('devuelve todas las series del panel, sin nombres ni textos de mensajes', async () => {
    await simular(A, 'Consulta para el reporte', '5493400000777', 'whatsapp', 'Persona Reporte');
    const comision = await ingresar(A, 'comision');
    const r = await pedir(`/api/indicadores/reporte?${rango()}&agrupar=mes`, { cookie: comision });
    expect(r.estado).toBe(200);
    expect(r.json.resumen.creadas).toBeGreaterThan(0);
    for (const clave of [
      'serie',
      'porEstado',
      'porTema',
      'porCanal',
      'porArea',
      'porPrioridad',
      'porOperadora',
      'mapaCalor',
      'dispersion',
      'histograma',
      'avisos',
      'altas',
    ]) {
      expect(r.json, clave).toHaveProperty(clave);
    }
    expect(r.json.anterior).toBeNull();
    expect(r.json.serie[0].periodo).toMatch(/^\d{4}-\d{2}-01$/);
    const texto = JSON.stringify(r.json);
    expect(texto).not.toMatch(/Persona Reporte|Consulta para el reporte|5493400000777|dni/i);
    for (const o of r.json.porOperadora as { etiqueta: string }[]) {
      expect(o.etiqueta).toMatch(/^Operadora \d+$/);
    }
  });

  it('un rango sin actividad da ceros y el filtro por canal acota el total', async () => {
    const admin = await ingresar(A, 'admin');
    const vacio = await pedir('/api/indicadores/reporte?desde=2001-01-01&hasta=2001-01-31', {
      cookie: admin,
    });
    expect(vacio.json.resumen.creadas).toBe(0);
    expect(vacio.json.serie.every((p: { creadas: number }) => p.creadas === 0)).toBe(true);
    const todo = await pedir(`/api/indicadores/reporte?${rango()}`, { cookie: admin });
    const soloIg = await pedir(`/api/indicadores/reporte?${rango('&canal=instagram')}`, {
      cookie: admin,
    });
    expect(soloIg.json.resumen.creadas).toBeLessThan(todo.json.resumen.creadas);
    const ids = await pedir(`/api/indicadores/reporte?${rango('&canal=whatsapp')}`, {
      cookie: admin,
    });
    expect(ids.json.porCanal.every((c: { clave: string }) => c.clave === 'whatsapp')).toBe(true);
  });

  it('compara con el período anterior de igual duración', async () => {
    const admin = await ingresar(A, 'admin');
    const r = await pedir('/api/indicadores/reporte?desde=2026-12-01&hasta=2026-12-31&comparar=1', {
      cookie: admin,
    });
    expect(r.estado).toBe(200);
    expect(r.json.anterior.desde).toBe('2026-10-31');
    expect(r.json.anterior.hasta).toBe('2026-11-30');
    expect(r.json.anterior.resumen).toHaveProperty('creadas');
  });

  it('valida el rango y los filtros', async () => {
    const admin = await ingresar(A, 'admin');
    expect(
      (await pedir('/api/indicadores/reporte?desde=2026-12-31&hasta=2026-12-01', { cookie: admin }))
        .estado,
    ).toBe(400);
    expect(
      (await pedir('/api/indicadores/reporte?desde=2020-01-01&hasta=2026-12-31', { cookie: admin }))
        .estado,
    ).toBe(400);
    expect(
      (await pedir('/api/indicadores/reporte?desde=hoy&hasta=2026-12-31', { cookie: admin }))
        .estado,
    ).toBe(400);
    expect(
      (await pedir(`/api/indicadores/reporte?${rango('&canal=telegrama')}`, { cookie: admin }))
        .estado,
    ).toBe(400);
  });

  it('exige sesión y rol permitido, y cada organización ve solo lo suyo', async () => {
    expect((await pedir(`/api/indicadores/reporte?${rango()}`)).estado).toBe(401);
    const area = await ingresar(A, 'legal');
    expect((await pedir(`/api/indicadores/reporte?${rango()}`, { cookie: area })).estado).toBe(403);
    const adminA = await ingresar(A, 'admin');
    const adminB = await ingresar(B, 'admin');
    const a = await pedir(`/api/indicadores/reporte?${rango()}`, { cookie: adminA });
    const b = await pedir(`/api/indicadores/reporte?${rango()}`, { cookie: adminB });
    expect(a.json.resumen.creadas).not.toBe(b.json.resumen.creadas);
  });
});

describe('alta y validación en la página pública', () => {
  async function nuevoEnlace(idContacto: string) {
    await simular(A, 'Hola', idContacto, 'whatsapp', `Alta ${idContacto.slice(-3)}`);
    const operadora = await ingresar(A, 'operadora');
    const lista = (await pedir('/api/bandeja', { cookie: operadora })).json as {
      id: string;
      nombre: string;
    }[];
    const conv = lista.find((i) => i.nombre === `Alta ${idContacto.slice(-3)}`);
    const r = await pedir(`/api/conversaciones/${conv?.id}/enlace-validacion`, {
      cuerpo: {},
      cookie: operadora,
    });
    expect(r.estado).toBe(201);
    return {
      token: (r.json.enlace as string).split('/v/')[1] as string,
      convId: conv?.id as string,
      operadora,
    };
  }

  async function afiliadoConocido() {
    const orgId = inject('orgs')[A] as string;
    return contexto.acceso.withOrg(orgId, async (tx) => {
      const [a] = await tx
        .select({
          dni: contexto.cifrador.descifrar(e.afiliados.dniCif),
          empleador: e.afiliados.empleador,
          estado: e.afiliados.estado,
        })
        .from(e.afiliados)
        .where(eq(e.afiliados.estado, 'activo'));
      return a as { dni: string; empleador: string };
    });
  }

  it('el enlace muestra la marca y los textos de la organización, sin datos de la persona', async () => {
    const { token } = await nuevoEnlace('5493400000020');
    const r = await pedir(`/api/publico/validacion/${token}`);
    expect(r.estado).toBe(200);
    expect(r.json.marca.nombre).toMatch(/Sindicato/);
    expect(r.json.textos.atencion.texto.length).toBeGreaterThan(10);
    expect(JSON.stringify(r.json)).not.toMatch(/5493400000020/);
    expect((await pedir('/api/publico/validacion/enlace-inventado-123456')).estado).toBe(404);
  });

  it('valida con el DNI del padrón y deja los permisos registrados con su versión de texto', async () => {
    const { token, convId, operadora } = await nuevoEnlace('5493400000021');
    const a = await afiliadoConocido();
    const r = await pedir(`/api/publico/validacion/${token}`, {
      cuerpo: { dni: a.dni, dato: a.empleador, permisoAtencion: true, permisoAvisos: true },
    });
    expect(r.json).toEqual({ estado: 'recibida' });
    const detalle = await pedir(`/api/conversaciones/${convId}`, { cookie: operadora });
    expect(detalle.json.contacto.validado).toBe(true);
    expect(detalle.json.consentimientos).toEqual({ atencion: true, avisos: true });
    expect(detalle.json.mensajes.at(-1).texto).toMatch(/validamos tus datos/);
  });

  it('un DNI que no está en el padrón recibe la misma respuesta y no valida a nadie', async () => {
    const { token, convId, operadora } = await nuevoEnlace('5493400000022');
    const a = await afiliadoConocido();
    const r = await pedir(`/api/publico/validacion/${token}`, {
      cuerpo: { dni: '1111111', dato: a.empleador, permisoAtencion: true, permisoAvisos: false },
    });
    expect(r.estado).toBe(200);
    expect(r.json).toEqual({ estado: 'recibida' });
    const detalle = await pedir(`/api/conversaciones/${convId}`, { cookie: operadora });
    expect(detalle.json.contacto.validado).toBe(false);
  });

  it('el enlace es de un solo uso y se bloquea tras 5 intentos', async () => {
    const a = await afiliadoConocido();
    const cuerpoOk = { dni: a.dni, dato: a.empleador, permisoAtencion: true, permisoAvisos: false };
    const uno = await nuevoEnlace('5493400000023');
    await pedir(`/api/publico/validacion/${uno.token}`, { cuerpo: cuerpoOk });
    const antes = (await pedir(`/api/conversaciones/${uno.convId}`, { cookie: uno.operadora })).json
      .mensajes.length;
    await pedir(`/api/publico/validacion/${uno.token}`, { cuerpo: cuerpoOk });
    const despues = (await pedir(`/api/conversaciones/${uno.convId}`, { cookie: uno.operadora }))
      .json.mensajes.length;
    expect(despues).toBe(antes);

    const dos = await nuevoEnlace('5493400000024');
    for (let i = 0; i < 5; i++) {
      await pedir(`/api/publico/validacion/${dos.token}`, {
        cuerpo: { ...cuerpoOk, dni: '2222222' },
      });
    }
    await pedir(`/api/publico/validacion/${dos.token}`, { cuerpo: cuerpoOk });
    const detalle = await pedir(`/api/conversaciones/${dos.convId}`, { cookie: dos.operadora });
    expect(detalle.json.contacto.validado).toBe(false);
  });

  it('sin aceptar el permiso de atención no se procesa', async () => {
    const { token } = await nuevoEnlace('5493400000025');
    const a = await afiliadoConocido();
    const r = await pedir(`/api/publico/validacion/${token}`, {
      cuerpo: { dni: a.dni, dato: a.empleador, permisoAtencion: false, permisoAvisos: false },
    });
    expect(r.estado).toBe(400);
  });
});

describe('gráficos propios de Indicadores', () => {
  const cuerpo = { titulo: 'Canales', medida: 'porCanal', tipo: 'torta' };

  it('cada persona crea, edita y borra los suyos; las demás no los ven ni los tocan', async () => {
    const admin = await ingresar(A, 'admin');
    const operadora = await ingresar(A, 'operadora');
    const otraOrg = await ingresar(B, 'admin');

    const creado = await pedir('/api/indicadores/graficos', { cuerpo, cookie: admin });
    expect(creado.estado).toBe(201);
    const id = creado.json.id as string;

    expect((await pedir('/api/indicadores/graficos', { cookie: admin })).json).toContainEqual({
      id,
      ...cuerpo,
    });
    expect(
      (await pedir('/api/indicadores/graficos', { cookie: operadora })).json.map(
        (g: { id: string }) => g.id,
      ),
    ).not.toContain(id);
    expect(
      (await pedir('/api/indicadores/graficos', { cookie: otraOrg })).json.map(
        (g: { id: string }) => g.id,
      ),
    ).not.toContain(id);

    const ajeno = { metodo: 'PUT', cuerpo: { ...cuerpo, titulo: 'Otro' } };
    expect(
      (await pedir(`/api/indicadores/graficos/${id}`, { ...ajeno, cookie: operadora })).estado,
    ).toBe(404);
    expect(
      (await pedir(`/api/indicadores/graficos/${id}`, { metodo: 'DELETE', cookie: otraOrg }))
        .estado,
    ).toBe(404);

    const editado = await pedir(`/api/indicadores/graficos/${id}`, {
      metodo: 'PUT',
      cuerpo: { ...cuerpo, titulo: 'Por canal', tipo: 'barras' },
      cookie: admin,
    });
    expect(editado.json).toMatchObject({ titulo: 'Por canal', tipo: 'barras' });

    expect(
      (await pedir(`/api/indicadores/graficos/${id}`, { metodo: 'DELETE', cookie: admin })).estado,
    ).toBe(200);
    const quedan = (await pedir('/api/indicadores/graficos', { cookie: admin })).json;
    expect(quedan.map((g: { id: string }) => g.id)).not.toContain(id);
  });

  it('rechaza medidas y tipos que no existen, y exige sesión', async () => {
    const admin = await ingresar(A, 'admin');
    const mala = await pedir('/api/indicadores/graficos', {
      cuerpo: { ...cuerpo, medida: 'dni' },
      cookie: admin,
    });
    expect(mala.estado).toBe(400);
    expect((await pedir('/api/indicadores/graficos')).estado).toBe(401);
  });
});
