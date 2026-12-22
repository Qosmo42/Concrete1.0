import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { crearCifrador, enmascararDni, soloDigitos } from '../src/cifrado';
import { crearBase } from '../src/cliente';
import { A, B, capturarError, crearAccesoDePrueba, orgId } from './ayudas';

const acceso = crearAccesoDePrueba();
let admin: postgres.Sql;

beforeAll(() => {
  admin = postgres(inject('urls').migrador, { max: 1, onnotice: () => undefined });
});
afterAll(async () => {
  await acceso.cerrar();
  await admin.end();
});

const hash = (texto: string) => createHash('sha256').update(texto).digest('hex');

describe('funciones SECURITY DEFINER de resolución', () => {
  it('resolver_organizacion devuelve solo el org_id, por slug exacto', async () => {
    expect(await acceso.resolverOrganizacion(A)).toBe(orgId(A));
    expect(await acceso.resolverOrganizacion(B)).toBe(orgId(B));
  });

  it('no sirve para listar organizaciones: comodines, vacío y desconocidos devuelven nada', async () => {
    for (const clave of ['%', '_', '', ' ', '*', 'comercio', "' or 1=1 --", 'comercio-litoral%']) {
      expect(await acceso.resolverOrganizacion(clave), clave).toBeNull();
    }
  });

  it('resolver_cuenta_canal devuelve el org_id de la cuenta y nada para las desconocidas', async () => {
    expect(await acceso.resolverCuentaCanal('whatsapp', `fake-whatsapp-${B}`)).toBe(orgId(B));
    expect(await acceso.resolverCuentaCanal('instagram', `fake-instagram-${A}`)).toBe(orgId(A));
    expect(await acceso.resolverCuentaCanal('whatsapp', 'no-existe')).toBeNull();
    expect(await acceso.resolverCuentaCanal('whatsapp', '%')).toBeNull();
  });

  it('un evento dirigido a la segunda organización queda en la segunda', async () => {
    const destino = await acceso.resolverCuentaCanal('whatsapp', `fake-whatsapp-${B}`);
    expect(destino).toBe(orgId(B));
    await acceso.withOrg(orgId(B), (tx) =>
      tx.execute(
        sql`insert into eventos_meta (id, org_id, id_evento, canal, payload) values (gen_random_uuid(), ${orgId(B)}, 'fake_evt_aislamiento', 'whatsapp', '{}'::jsonb)`,
      ),
    );
    const enA = await acceso.withOrg(orgId(A), (tx) =>
      tx.execute(sql`select 1 from eventos_meta where id_evento = 'fake_evt_aislamiento'`),
    );
    const enB = await acceso.withOrg(orgId(B), (tx) =>
      tx.execute(sql`select 1 from eventos_meta where id_evento = 'fake_evt_aislamiento'`),
    );
    expect(enA.length).toBe(0);
    expect(enB.length).toBe(1);
  });

  it('resolver_validacion devuelve solo la marca pública, nunca filas de negocio', async () => {
    const marca = await acceso.resolverValidacion(hash(`${A}-token-pendiente`));
    expect(marca).not.toBeNull();
    expect(Object.keys(marca ?? {}).sort()).toEqual(
      [
        'color_acento',
        'color_principal',
        'etiquetas_ui',
        'favicon_url',
        'logo_url',
        'nombre',
        'nombre_producto',
        'org_id',
        'zona_horaria',
      ].sort(),
    );
    expect(marca?.org_id).toBe(orgId(A));
    expect(await acceso.resolverValidacion('no-existe')).toBeNull();
    expect(await acceso.resolverValidacion('%')).toBeNull();
    expect(await acceso.resolverValidacion('')).toBeNull();
  });

  it('configuración de seguridad: dueño sin login, search_path fijo y EXECUTE solo para app', async () => {
    const funciones = await admin<
      {
        nombre: string;
        dueno: string;
        definer: boolean;
        config: string[] | null;
        devuelve_conjunto: boolean;
      }[]
    >`
      select p.proname as nombre, pg_get_userbyid(p.proowner) as dueno, p.prosecdef as definer,
             p.proconfig as config, p.proretset as devuelve_conjunto
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like 'resolver\_%'
      order by 1`;
    expect(funciones.map((f) => f.nombre)).toEqual([
      'resolver_cuenta_canal',
      'resolver_organizacion',
      'resolver_validacion',
    ]);
    for (const funcion of funciones) {
      expect(funcion.dueno, funcion.nombre).toBe('definidor');
      expect(funcion.definer, funcion.nombre).toBe(true);
      expect(funcion.config, funcion.nombre).toContain('search_path=pg_catalog, public');
    }
    // Las dos primeras devuelven un único valor escalar: no hay forma de listar.
    expect(funciones.filter((f) => f.devuelve_conjunto).map((f) => f.nombre)).toEqual([
      'resolver_validacion',
    ]);

    const [definidor] = await admin<
      { rolcanlogin: boolean; rolsuper: boolean; rolbypassrls: boolean }[]
    >`
      select rolcanlogin, rolsuper, rolbypassrls from pg_roles where rolname = 'definidor'`;
    expect(definidor).toEqual({ rolcanlogin: false, rolsuper: false, rolbypassrls: false });

    const permisos = await admin<{ funcion: string; rol: string; puede: boolean }[]>`
      select p.proname as funcion, r.rolname as rol, has_function_privilege(r.oid, p.oid, 'EXECUTE') as puede
      from pg_proc p, pg_roles r
      where p.proname like 'resolver\_%' and r.rolname in ('app', 'auth', 'plataforma')`;
    for (const permiso of permisos) {
      expect(permiso.puede, `${permiso.rol} ejecuta ${permiso.funcion}`).toBe(
        permiso.rol === 'app',
      );
    }
    const publicos = await admin<{ funcion: string }[]>`
      select p.proname as funcion from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.proname like 'resolver\_%' and a.grantee = 0`;
    expect(publicos).toEqual([]);
  });

  it('los roles auth y plataforma no pueden ejecutar las funciones', async () => {
    for (const url of [inject('urls').auth, inject('urls').plataforma]) {
      const base = crearBase(url, 1);
      try {
        const texto = await capturarError(() =>
          base.execute(sql`select resolver_organizacion('x')`),
        );
        expect(texto).toMatch(/permission denied/);
      } finally {
        await base.cerrar();
      }
    }
  });

  it('las funciones no dan acceso a filas de negocio de otra organización', async () => {
    // Con la organización A fijada, resolver la B devuelve solo un id; las tablas siguen cerradas.
    const idB = await acceso.resolverOrganizacion(B);
    expect(idB).toBe(orgId(B));
    const filas = await acceso.withOrg(orgId(A), (tx) =>
      tx.execute(sql`select 1 from afiliados where org_id = ${orgId(B)}`),
    );
    expect(filas.length).toBe(0);
  });
});

describe('cifrado de columnas', () => {
  const claves = () => inject('claves');

  it('el DNI se guarda cifrado, se descifra con la clave y se busca por hash', async () => {
    const cifrador = crearCifrador(claves().cifrado, claves().hash);
    await acceso.withOrg(orgId(A), async (tx) => {
      const [fila] = await tx.execute<{ dni_cif: Buffer; descifrado: string; dni_hash: string }>(
        sql`select dni_cif, pgp_sym_decrypt(dni_cif, ${claves().cifrado}) as descifrado, dni_hash from afiliados limit 1`,
      );
      expect(fila?.descifrado).toMatch(/^\d{8}$/);
      expect(Buffer.from(fila?.dni_cif ?? '').toString('latin1')).not.toContain(
        fila?.descifrado ?? 'x',
      );
      expect(fila?.dni_hash).toBe(
        cifrador.hashBuscable(orgId(A), soloDigitos(fila?.descifrado ?? '')),
      );
      const encontrada = await tx.execute(
        sql`select 1 from afiliados where dni_hash = ${cifrador.hashBuscable(orgId(A), soloDigitos(fila?.descifrado ?? ''))}`,
      );
      expect(encontrada.length).toBe(1);
    });
  });

  it('el mismo DNI tiene hash distinto en cada organización', () => {
    const cifrador = crearCifrador(claves().cifrado, claves().hash);
    expect(cifrador.hashBuscable(orgId(A), '00100001')).not.toBe(
      cifrador.hashBuscable(orgId(B), '00100001'),
    );
  });

  it('el DNI se muestra enmascarado', () => {
    expect(enmascararDni('00123456')).toBe('*****456');
  });
});
