import { type SQL, sql } from 'drizzle-orm';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { crearBase } from '../src/cliente';
import { A, B, capturarError, crearAccesoDePrueba, orgId, textoDeError } from './ayudas';

// Tablas sin org_id, cada una con su regla propia (se prueban abajo).
const TABLAS_ESPECIALES = [
  'organizaciones',
  'usuarios',
  'sesiones',
  'consulta_transiciones_validas',
];
const APPEND_ONLY = ['consentimientos', 'auditoria'];

const acceso = crearAccesoDePrueba();
let admin: postgres.Sql;
let tablasDeNegocio: string[] = [];
let todas: string[] = [];

async function filasAfectadas(slug: string, consulta: SQL): Promise<number | 'bloqueada'> {
  try {
    return (await acceso.withOrg(orgId(slug), (tx) => tx.execute(consulta))).length;
  } catch (error) {
    if (/permission denied/.test(textoDeError(error))) return 'bloqueada';
    throw error;
  }
}

beforeAll(async () => {
  admin = postgres(inject('urls').migrador, { max: 1, onnotice: () => undefined });
  const filas = await admin<{ tabla: string; con_org: boolean }[]>`
    select c.relname as tabla,
           exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped) as con_org
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
    order by 1`;
  todas = filas.map((f) => f.tabla);
  tablasDeNegocio = filas.filter((f) => f.con_org).map((f) => f.tabla);
});

afterAll(async () => {
  await acceso.cerrar();
  await admin.end();
});

describe('cobertura: la prueba recorre el esquema real', () => {
  it('toda tabla es de negocio (con org_id) o está en la lista de especiales', () => {
    const sinClasificar = todas.filter(
      (t) => !tablasDeNegocio.includes(t) && !TABLAS_ESPECIALES.includes(t),
    );
    expect(sinClasificar).toEqual([]);
    expect(tablasDeNegocio.length).toBeGreaterThanOrEqual(34);
  });

  it('toda tabla de negocio tiene RLS habilitada, forzada y al menos una política', async () => {
    const filas = await admin<
      { tabla: string; rls: boolean; forzada: boolean; politicas: number }[]
    >`
      select c.relname as tabla, c.relrowsecurity as rls, c.relforcerowsecurity as forzada,
             (select count(*)::int from pg_policy p where p.polrelid = c.oid) as politicas
      from pg_class c where c.relname = any(${tablasDeNegocio}) and c.relkind = 'r'`;
    expect(filas.length).toBe(tablasDeNegocio.length);
    for (const fila of filas) {
      expect(fila, fila.tabla).toMatchObject({ rls: true, forzada: true });
      expect(fila.politicas, fila.tabla).toBeGreaterThan(0);
    }
  });

  it('los roles de ejecución no pueden saltear RLS', async () => {
    const roles = await admin<{ rolname: string; rolbypassrls: boolean; rolsuper: boolean }[]>`
      select rolname, rolbypassrls, rolsuper from pg_roles
      where rolname in ('app', 'auth', 'plataforma', 'definidor')`;
    expect(roles.map((r) => r.rolname).sort()).toEqual(['app', 'auth', 'definidor', 'plataforma']);
    for (const rol of roles) {
      expect(rol, rol.rolname).toMatchObject({ rolbypassrls: false, rolsuper: false });
    }
  });
});

describe('lectura: una organización no ve las filas de la otra', () => {
  it('en cada tabla de negocio, la organización A no ve nada de B (y viceversa)', async () => {
    for (const [propia, ajena] of [
      [A, B],
      [B, A],
    ] as const) {
      await acceso.withOrg(orgId(propia), async (tx) => {
        for (const tabla of tablasDeNegocio) {
          const t = sql.identifier(tabla);
          const [conteo] = await tx.execute<{ total: number; propias: number; ajenas: number }>(sql`
            select count(*)::int as total,
                   count(*) filter (where org_id = ${orgId(propia)})::int as propias,
                   count(*) filter (where org_id = ${orgId(ajena)})::int as ajenas
            from ${t}`);
          expect(conteo, `${propia}/${tabla}`).toBeDefined();
          expect(conteo?.ajenas, `${propia}/${tabla}: filas ajenas`).toBe(0);
          expect(conteo?.total, `${propia}/${tabla}: total`).toBe(conteo?.propias);
          // La semilla carga datos en todas las tablas: una tabla vacía no probaría nada.
          expect(conteo?.propias, `${propia}/${tabla}: sin datos de prueba`).toBeGreaterThan(0);
        }
      });
    }
  });

  it('sin organización fijada no se ve ninguna fila', async () => {
    const sinOrg = crearBase(inject('urls').app, 1);
    try {
      for (const tabla of tablasDeNegocio) {
        const [conteo] = await sinOrg.execute<{ total: number }>(
          sql`select count(*)::int as total from ${sql.identifier(tabla)}`,
        );
        expect(conteo?.total, tabla).toBe(0);
      }
    } finally {
      await sinOrg.cerrar();
    }
  });

  it('organizaciones: cada una ve solo la suya', async () => {
    await acceso.withOrg(orgId(A), async (tx) => {
      const filas = await tx.execute<{ id: string }>(sql`select id from organizaciones`);
      expect(filas.map((f) => f.id)).toEqual([orgId(A)]);
    });
  });

  it('usuarios: la aplicación ve solo a los miembros de su organización', async () => {
    await acceso.withOrg(orgId(A), async (tx) => {
      const filas = await tx.execute<{ email: string }>(sql`select email from usuarios`);
      expect(filas.length).toBeGreaterThan(0);
      for (const fila of filas) expect(fila.email.endsWith(`@${A}.ejemplo.test`)).toBe(true);
    });
  });

  it('sesiones y tablas de otros roles: la aplicación no tiene privilegios', async () => {
    await acceso.withOrg(orgId(A), async (tx) => {
      await expect(
        tx.transaction((sp) => sp.execute(sql`select * from sesiones`)),
      ).rejects.toThrow();
    });
    const texto = await capturarError(() =>
      acceso.withOrg(orgId(A), (tx) => tx.execute(sql`select * from sesiones`)),
    );
    expect(texto).toMatch(/permission denied/);
  });

  it('los roles auth y plataforma no leen datos de negocio', async () => {
    for (const url of [inject('urls').auth, inject('urls').plataforma]) {
      const base = crearBase(url, 1);
      try {
        const texto = await capturarError(() => base.execute(sql`select count(*) from afiliados`));
        expect(texto).toMatch(/permission denied/);
      } finally {
        await base.cerrar();
      }
    }
  });
});

describe('escritura: una organización no modifica las filas de la otra', () => {
  it('en cada tabla: insertar con org_id ajeno falla, y actualizar o borrar filas ajenas no afecta nada', async () => {
    for (const [propia, ajena] of [
      [A, B],
      [B, A],
    ] as const) {
      for (const tabla of tablasDeNegocio) {
        const t = sql.identifier(tabla);
        const [muestra] = await acceso.withOrg(orgId(ajena), (tx) =>
          tx.execute<{ fila: Record<string, unknown> }>(
            sql`select to_jsonb(x) as fila from ${t} x limit 1`,
          ),
        );
        expect(muestra, `${ajena}/${tabla}`).toBeDefined();

        // Insertar una copia de una fila ajena (org_id ajeno).
        const insercion = await capturarError(() =>
          acceso.withOrg(orgId(propia), (tx) =>
            tx.execute(
              sql`insert into ${t} select * from jsonb_populate_record(null::${t}, ${JSON.stringify(muestra?.fila)}::jsonb)`,
            ),
          ),
        );
        expect(insercion, `${propia} inserta en ${tabla} de ${ajena}`).toMatch(
          /row-level security/,
        );

        // Mover una fila propia a la otra organización.
        const traslado = await capturarError(() =>
          acceso.withOrg(orgId(propia), (tx) =>
            tx.execute(
              sql`update ${t} set org_id = ${orgId(ajena)} where org_id = ${orgId(propia)}`,
            ),
          ),
        );
        expect(traslado, `${propia} mueve filas de ${tabla}`).toMatch(
          /row-level security|permission denied|violates/,
        );

        // Actualizar y borrar filas ajenas: no se ven, no se afectan.
        const ajenasActualizadas = await filasAfectadas(
          propia,
          sql`update ${t} set org_id = org_id where org_id = ${orgId(ajena)} returning 1`,
        );
        const ajenasBorradas = await filasAfectadas(
          propia,
          sql`delete from ${t} where org_id = ${orgId(ajena)} returning 1`,
        );
        for (const resultado of [ajenasActualizadas, ajenasBorradas]) {
          // Las tablas solo-agregar bloquean por privilegios; el resto, por RLS (0 filas).
          if (resultado === 'bloqueada') expect(APPEND_ONLY, tabla).toContain(tabla);
          else expect(resultado, `${propia} modifica ${tabla} de ${ajena}`).toBe(0);
        }

        // Nada cambió en la organización ajena.
        const [despues] = await acceso.withOrg(orgId(ajena), (tx) =>
          tx.execute<{ total: number }>(sql`select count(*)::int as total from ${t}`),
        );
        expect(despues?.total, `${ajena}/${tabla} intacta`).toBeGreaterThan(0);
      }
    }
  });

  it('las referencias entre tablas no cruzan organizaciones (FK compuestas)', async () => {
    const [conversacionAjena] = await acceso.withOrg(orgId(B), (tx) =>
      tx.execute<{ id: string }>(sql`select id from conversaciones limit 1`),
    );
    const texto = await capturarError(() =>
      acceso.withOrg(orgId(A), (tx) =>
        tx.execute(
          sql`insert into consultas (id, org_id, conversacion_id) values (gen_random_uuid(), ${orgId(A)}, ${conversacionAjena?.id})`,
        ),
      ),
    );
    expect(texto).toMatch(/foreign key|fk_consultas_conversacion/);
  });

  it('organizaciones: solo se actualiza la marca propia y no se puede crear ni borrar', async () => {
    await acceso.withOrg(orgId(A), async (tx) => {
      const ajena = await tx.execute(
        sql`update organizaciones set nombre = nombre where id = ${orgId(B)} returning 1`,
      );
      expect(ajena.length).toBe(0);
    });
    const slug = await capturarError(() =>
      acceso.withOrg(orgId(A), (tx) => tx.execute(sql`update organizaciones set slug = 'otro'`)),
    );
    expect(slug).toMatch(/permission denied/);
    const plan = await capturarError(() =>
      acceso.withOrg(orgId(A), (tx) => tx.execute(sql`update organizaciones set plan = 'x'`)),
    );
    expect(plan).toMatch(/permission denied/);
    const alta = await capturarError(() =>
      acceso.withOrg(orgId(A), (tx) =>
        tx.execute(sql`insert into organizaciones (nombre, slug) values ('x', 'x')`),
      ),
    );
    expect(alta).toMatch(/permission denied/);
  });

  it('consentimientos y auditoría solo admiten altas: no se editan ni se borran', async () => {
    for (const tabla of APPEND_ONLY) {
      const t = sql.identifier(tabla);
      const edicion = await capturarError(() =>
        acceso.withOrg(orgId(A), (tx) => tx.execute(sql`update ${t} set org_id = org_id`)),
      );
      expect(edicion, tabla).toMatch(/permission denied/);
      const borrado = await capturarError(() =>
        acceso.withOrg(orgId(A), (tx) => tx.execute(sql`delete from ${t}`)),
      );
      expect(borrado, tabla).toMatch(/permission denied/);
    }
  });
});
