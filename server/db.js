import { seed } from "./catalog.js";
const ddl = [
  "CREATE TABLE IF NOT EXISTS meta (name TEXT PRIMARY KEY)",
  "CREATE TABLE IF NOT EXISTS members(uid TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL, joined INTEGER, seen INTEGER)",
  "CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY,slug TEXT UNIQUE NOT NULL,kind TEXT,title TEXT,summary TEXT,icon TEXT,paid INTEGER,price INTEGER,target TEXT,cover TEXT DEFAULT '',lessons TEXT,subdomain INTEGER,hidden INTEGER,builtin INTEGER,created INTEGER)",
  "CREATE TABLE IF NOT EXISTS codes (hash TEXT PRIMARY KEY, hint TEXT, item TEXT REFERENCES items(id) ON DELETE CASCADE,created INTEGER,owner TEXT REFERENCES members(uid),claimed INTEGER,revoked INTEGER DEFAULT 0)",
  "CREATE INDEX IF NOT EXISTS access_lookup ON codes(item,owner,revoked)",
  "CREATE UNIQUE INDEX IF NOT EXISTS one_grant ON codes(owner,item) WHERE owner IS NOT NULL AND revoked=0",
  "CREATE TABLE IF NOT EXISTS admins (digest TEXT PRIMARY KEY,uid TEXT, expires INTEGER)",
  "CREATE TABLE IF NOT EXISTS attempts (name TEXT PRIMARY KEY,count INTEGER,expires INTEGER)",
  "CREATE TABLE IF NOT EXISTS daily (day TEXT PRIMARY KEY,visits INTEGER DEFAULT 0,logins INTEGER DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS views (day TEXT,item TEXT,count INTEGER DEFAULT 0,PRIMARY KEY(day,item))",
  "CREATE TABLE IF NOT EXISTS progress (uid TEXT,item TEXT REFERENCES items(id) ON DELETE CASCADE,idx INTEGER,PRIMARY KEY(uid,item,idx))",
];
export const q = (db, sql, ...params) =>
  params.length ? db.prepare(sql).bind(...params) : db.prepare(sql);
export const first = (...args) => q(...args).first();
export const rows = async (...args) => (await q(...args).all()).results;
const initialized = new WeakMap();
export function prepare(db) {
  if (!initialized.has(db)) {
    const promise = initialize(db).catch((err) => {
      initialized.delete(db);
      throw err;
    });
    initialized.set(db, promise);
  }
  return initialized.get(db);
}
export const fields = [
  "slug",
  "kind",
  "title",
  "summary",
  "icon",
  "paid",
  "price",
  "target",
  "cover",
  "lessons",
  "subdomain",
  "hidden",
];
export function values(item) {
  return fields.map((k) =>
    k === "lessons"
      ? JSON.stringify(item.lessons)
      : (item[k] ?? (["price", "hidden", "subdomain"].includes(k) ? 0 : "")),
  );
}
export function insert(db, item, id, created, init = false) {
  const valuesList = [id, ...values(item), item.builtin || 0, created];
  return q(
    db,
    "INSERT " +
      (init ? "OR IGNORE " : "") +
      "INTO items(id," +
      fields.join(",") +
      ",builtin,created) VALUES (" +
      valuesList.map(() => "?").join(",") +
      ")",
    ...valuesList,
  );
}
async function initialize(db) {
  // On an existing database only one schema-version read is needed per isolate.
  try {
    if (await first(db, "SELECT name FROM meta WHERE name='v2'")) return;
  } catch (err) {
    if (!String(err).includes("no such table")) throw err;
  }
  await db.batch(ddl.map((sql) => q(db, sql)));
  try {
    const cols = await rows(db, "PRAGMA table_info(items)");
    if (!cols.some((c) => c.name === "cover")) {
      await q(db, "ALTER TABLE items ADD COLUMN cover TEXT DEFAULT ''").run();
    }
  } catch {}
  await db.batch([
    ...seed.map((item, i) =>
      insert(db, { subdomain: 1, ...item }, item.slug, seed.length - i, true),
    ),
    q(db, "INSERT OR IGNORE INTO meta VALUES ('v2')"),
  ]);
}
export const summaryFields =
  "id,slug,kind,title,summary,icon,paid,price,cover,subdomain,builtin,json_array_length(lessons) AS lessonCount";
export async function stats(db, day) {
  const [totals, days, top, items, codes] = await Promise.all([
    first(
      db,
      `SELECT (SELECT COALESCE(SUM(visits),0) FROM daily) visits,(SELECT COUNT(*) FROM members) members,
 (SELECT COUNT(*) FROM codes WHERE owner IS NOT NULL AND revoked=0) activations,
 (SELECT COALESCE(SUM(count),0) FROM views) opens,(SELECT visits FROM daily WHERE day=?) today`,
      day,
    ),
    rows(
      db,
      "SELECT * FROM daily WHERE day>=date(?, '-13 days') ORDER BY day",
      day,
    ),
    rows(
      db,
      "SELECT items.title,SUM(views.count) n FROM views JOIN items ON items.id=views.item GROUP BY views.item ORDER BY n DESC LIMIT 10",
    ),
    rows(db, "SELECT * FROM items ORDER BY created DESC"),
    rows(
      db,
      "SELECT codes.hint,codes.item,codes.created,codes.claimed,codes.revoked,members.email,codes.hash AS ref FROM codes LEFT JOIN members ON members.uid=codes.owner ORDER BY codes.created DESC LIMIT 500",
    ),
  ]);
  return {
    totals,
    days,
    top,
    items: items.map((i) => ({ ...i, lessons: JSON.parse(i.lessons) })),
    codes,
  };
}
