// Voert het schema uit in een tijdelijke Postgres en test de toegangsregels per rol.
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs"; import assert from "node:assert/strict";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users (id uuid primary key, raw_user_meta_data jsonb); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$; grant usage on schema auth to anon, authenticated; alter default privileges in schema public grant all on tables to anon, authenticated; alter default privileges in schema public grant all on sequences to anon, authenticated;`);
await db.exec(fs.readFileSync(new URL("../supabase/migrations/0001_init.sql", import.meta.url), "utf8"));
const id = (n) => `00000000-0000-0000-0000-00000000000${n}`, [A, B, ST, S1, S2] = [1, 2, 3, 4, 5].map(id), [V1, V2] = [6, 7].map(id);
for (const u of [A, B, ST, S1, S2]) await db.query("insert into auth.users values ($1, '{}')", [u]);
await db.exec(`insert into suppliers (id, name, authorized) values ('${V1}', 'Ja', true), ('${V2}', 'Nee', false); update profiles set role='staff' where id='${ST}'; update profiles set role='supplier', supplier_id='${V1}' where id='${S1}'; update profiles set role='supplier', supplier_id='${V2}' where id='${S2}';
insert into orders (id, number, customer, email, ship_to, status, subtotal_cents, shipping_cents, total_cents) values ('${id(8)}', 'T1', '${A}', 'a@example.com', '{}', 'received', 100, 0, 100); insert into order_lines (id, order_id, design_snapshot, title, detail, qty, unit_cents) values ('${id(9)}', '${id(8)}', '{}', 'x', 'y', 1, 100); insert into production_jobs (line_id, supplier_id, sheet) values ('${id(9)}', '${V1}', '{"a":1}'); insert into designs (owner, data) values ('${A}', '{"v":1}');`);
const as = async (u, f) => { await db.exec(`set role ${u ? "authenticated" : "anon"}; set app.uid = '${u ?? ""}'`); try { return await f(); } finally { await db.exec("reset role; reset app.uid"); } };
const n = (q) => db.query(q).then((r) => r.rows.length), no = (q, m) => assert.rejects(db.query(q), m);
await as(A, async () => { assert.equal(await n("select 1 from orders"), 1); assert.equal(await n("select 1 from designs"), 1); assert.equal((await db.query("update orders set status='paid'")).affectedRows, 0); assert.equal((await db.query("update profiles set role='admin'")).affectedRows, 0); assert.equal(await n("select 1 from audit_log"), 0); });
await as(B, async () => { for (const t of ["orders", "order_lines", "designs", "production_jobs"]) assert.equal(await n(`select 1 from ${t}`), 0, t); });
await as(null, async () => { for (const t of ["orders", "designs", "profiles", "production_jobs"]) assert.equal(await n(`select 1 from ${t}`), 0, t); });
await as(S1, async () => assert.equal(await n("select 1 from production_jobs"), 0));
await as(ST, async () => {
  await no("update production_jobs set status='sent'", /niet betaald/); await db.query("update orders set status='paid'"); await no("update production_jobs set status='sent'", /niet gevalideerd/);
  await no(`update production_jobs set status='sent', validated_by='${ST}', supplier_id='${V2}'`, /niet geautoriseerd/); await db.query(`update production_jobs set status='sent', validated_by='${ST}'`);
});
await as(S1, async () => { assert.equal(await n("select 1 from production_jobs"), 1); await no("update production_jobs set sheet='{}'", /niet wijzigen|row-level/); await db.query("update production_jobs set status='accepted'"); assert.equal(await n("select 1 from orders"), 0); });
await as(S2, async () => assert.equal(await n("select 1 from production_jobs"), 0));
console.log("ok   databaseschema en toegangsregels");
