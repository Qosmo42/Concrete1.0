import { verify, sha, checkPin, randomHex, Failure, insist } from "./auth.js";
import {
  prepare,
  q,
  first,
  rows,
  summaryFields,
  fields,
  values,
  insert,
  stats,
} from "./db.js";
import { cleanItem } from "./catalog.js";
const OWNER_HASH =
  "82ad2457b774a03c01438544d34d93d4c924638d23aee271b9c489d780790e05";
const owner = async (u, digest) => u && (await sha(u.email)) === digest;
const json = (payload, status = 200, headers = {}) =>
  Response.json(payload, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
function date() {
  return new Date().toISOString().slice(0, 10);
}
function cookie(r) {
  return (
    r.headers
      .get("Cookie")
      ?.match(/(?:^|;\s*)kt_admin=([0-9a-f]{64})(?:;|$)/)?.[1] || ""
  );
}
function giveCookie(r, value, age) {
  return {
    "Set-Cookie":
      "kt_admin=" +
      value +
      "; HttpOnly; Path=/api; SameSite=Strict; Max-Age=" +
      age +
      (new URL(r.url).protocol === "https:" ? "; Secure" : ""),
  };
}
async function admin(r, db, u, digest) {
  const key = cookie(r);
  return Boolean(
    key &&
      (await owner(u, digest)) &&
      (await first(
        db,
        "SELECT 1 FROM admins WHERE digest=? AND uid=? AND expires>?",
        await sha(key),
        u.uid,
        Date.now(),
      )),
  );
}
async function limit(db, name, max) {
  const now = Date.now();
  const record = await first(
    db,
    `INSERT INTO attempts(name,count,expires) VALUES(?,1,?)
 ON CONFLICT(name) DO UPDATE SET count=CASE WHEN expires<=? THEN 1 ELSE count+1 END,
 expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING count`,
    name,
    now + 600000,
    now,
    now,
  );
  insist(record.count <= max, 429, "محاولات كتير. جرّب بعد عشر دقايق.");
}
async function member(db, u) {
  const now = Date.now();
  await q(
    db,
    "INSERT INTO members(uid,email,name,joined,seen) VALUES(?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET email=excluded.email,name=excluded.name,seen=excluded.seen",
    u.uid,
    u.email,
    u.name,
    now,
    now,
  ).run();
}
async function has(db, item, uid) {
  return Boolean(
    uid &&
      (await first(
        db,
        "SELECT 1 FROM codes WHERE item=? AND owner=? AND revoked=0",
        item,
        uid,
      )),
  );
}
async function payload(r) {
  insist(r.headers.get("Content-Type")?.startsWith("application/json"), 415);
  insist(Number(r.headers.get("Content-Length") || 0) <= 150000, 413);
  const text = await r.text();
  insist(text.length <= 150000, 413);
  let result;
  try {
    result = JSON.parse(text);
  } catch {}
  insist(result && typeof result === "object");
  return result;
}
async function api(r, env, url, auth, digest) {
  const db = env.DB,
    day = date(),
    path = url.pathname.slice(4);
  const get = r.method === "GET";
  insist(get || r.method === "POST", 405);
  const origin = r.headers.get("Origin");
  insist(
    (!origin || origin === url.origin) &&
      r.headers.get("Sec-Fetch-Site") !== "cross-site",
    403,
    "المصدر غير مسموح.",
  );
  const b = get ? {} : await payload(r);
  await prepare(db);
  if (path === "/catalog" && get) {
    const items = await rows(
      db,
      "SELECT " +
        summaryFields +
        " FROM items WHERE hidden=0 ORDER BY created DESC",
    );
    return json({ items, domain: env.ROOT_DOMAIN });
  }
  if (path === "/visit" && !get) {
    // Daily totals only. Do not store IP, fingerprint or URL history.
    await q(
      db,
      "INSERT INTO daily(day,visits) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET visits=visits+1",
      day,
    ).run();
    return json({ ok: true });
  }
  const bearer = r.headers.get("Authorization")?.match(/^Bearer (\S+)$/)?.[1];
  const u = bearer ? await auth(bearer, env.FIREBASE_PROJECT_ID) : null;
  if (path === "/item" && get) {
    const item = await first(
      db,
      "SELECT " +
        summaryFields +
        ",target,lessons FROM items WHERE slug=? AND hidden=0",
      url.searchParams.get("slug") || "",
    );
    insist(item, 404, "المحتوى غير موجود.");
    const open =
      !item.paid ||
      (await has(db, item.id, u?.uid)) ||
      (await admin(r, db, u, digest));
    const { lessons, target, ...safe } = item;
    if (!open) return json({ ...safe, locked: true });
    const progress =
      u && item.kind === "course"
        ? (
            await rows(
              db,
              "SELECT idx FROM progress WHERE uid=? AND item=?",
              u.uid,
              item.id,
            )
          ).map((x) => x.idx)
        : [];
    return json({
      ...safe,
      lessons: JSON.parse(lessons),
      target,
      progress,
      locked: false,
    });
  }
  if (path === "/view" && !get) {
    const item = await first(
      db,
      "SELECT id,paid FROM items WHERE id=? AND hidden=0",
      String(b.id),
    );
    insist(item, 404);
    insist(
      !item.paid ||
        (await has(db, item.id, u?.uid)) ||
        (await admin(r, db, u, digest)),
      403,
    );
    await q(
      db,
      "INSERT INTO views(day,item,count) VALUES(?,?,1) ON CONFLICT(day,item) DO UPDATE SET count=count+1",
      day,
      item.id,
    ).run();
    return json({ ok: true });
  }
  insist(u, 401, "سجّل الدخول بحساب Google الأول.");
  if (path === "/me" && !get) {
    await member(db, u);
    if (b.login === true)
      await q(
        db,
        "INSERT INTO daily(day,logins) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET logins=logins+1",
        day,
      ).run();
    const grants = await rows(
      db,
      "SELECT item FROM codes WHERE owner=? AND revoked=0",
      u.uid,
    );
    return json({
      name: u.name,
      email: u.email,
      canManage: !!(await owner(u, digest)),
      admin: await admin(r, db, u, digest),
      grants: grants.map((x) => x.item),
    });
  }
  if (path === "/progress" && !get) {
    const it = await first(
      db,
      "SELECT id,paid,json_array_length(lessons) n FROM items WHERE id=? AND kind='course' AND hidden=0",
      String(b.id),
    );
    insist(it && Number.isInteger(b.idx) && b.idx >= 0 && b.idx < it.n);
    insist(
      !it.paid ||
        (await has(db, it.id, u.uid)) ||
        (await admin(r, db, u, digest)),
      403,
    );
    await q(
      db,
      b.done
        ? "INSERT OR IGNORE INTO progress(uid,item,idx) VALUES(?,?,?)"
        : "DELETE FROM progress WHERE uid=? AND item=? AND idx=?",
      u.uid,
      it.id,
      b.idx,
    ).run();
    return json({ ok: true });
  }
  if (path === "/redeem" && !get) {
    const id = String(b.item);
    if (await has(db, id, u.uid)) return json({ ok: true });
    await limit(db, "code:" + u.uid, 20);
    const code = String(b.code || "")
      .replace(/[\s-]/g, "")
      .toUpperCase();
    insist(/^KT[A-F0-9]{24}$/.test(code), 400, "اكتب الكود كاملًا.");
    await member(db, u);
    const claim = await first(
      db,
      `UPDATE OR IGNORE codes SET owner=?,claimed=? WHERE hash=? AND item=? AND revoked=0 AND owner IS NULL
  AND EXISTS (SELECT id FROM items WHERE id=? AND paid=1 AND hidden=0) RETURNING item`,
      u.uid,
      Date.now(),
      await sha(code),
      id,
      id,
    );
    insist(
      claim || (await has(db, id, u.uid)),
      409,
      "الكود مستخدم أو غير صالح للمحتوى ده.",
    );
    return json({ ok: true });
  }
  if (path === "/logout" && !get) {
    if (cookie(r))
      await q(
        db,
        "DELETE FROM admins WHERE digest=?",
        await sha(cookie(r)),
      ).run();
    return json({ ok: true }, 200, giveCookie(r, "", 0));
  }
  insist(await owner(u, digest), 403, "الحساب غير مصرح له بالإدارة.");
  if (path === "/admin/unlock" && !get) {
    insist(
      env.ADMIN_PIN ||
        (["localhost", "127.0.0.1"].includes(url.hostname) &&
          env.LOCAL_PIN_VERIFY),
      503,
      "رمز الإدارة غير مُعدّ على الخادم. أضف ADMIN_PIN في إعدادات النشر.",
    );
    const key = "admin:" + u.uid;
    await limit(db, key, 6);
    insist(
      await checkPin(env, b.pin, url.hostname),
      403,
      "رمز الإدارة غير صحيح.",
    );
    const session = randomHex(32);
    await db.batch([
      q(db, "DELETE FROM attempts WHERE name=? OR expires<=?", key, Date.now()),
      q(db, "DELETE FROM admins WHERE expires<=?", Date.now()),
      q(
        db,
        "INSERT INTO admins VALUES(?,?,?)",
        await sha(session),
        u.uid,
        Date.now() + 1800000,
      ),
    ]);
    return json({ ok: true }, 200, giveCookie(r, session, 1800));
  }
  insist(
    await admin(r, db, u, digest),
    403,
    "افتح لوحة الإدارة برمز الأدمن من جديد.",
  );
  if (path === "/admin/data" && get) return json(await stats(db, day));
  if (path === "/admin/members" && get) {
    const page = Math.max(
      0,
      Math.floor(Number(url.searchParams.get("page")) || 0),
    );
    const term = "%" + (url.searchParams.get("q") || "").slice(0, 100) + "%";
    const filter = " FROM members WHERE email LIKE ? OR name LIKE ?";
    const [list, n] = await Promise.all([
      rows(
        db,
        "SELECT name,email,joined,seen,(SELECT count(*) FROM codes WHERE owner=members.uid AND revoked=0) n" +
          filter +
          " ORDER BY joined DESC LIMIT 50 OFFSET ?",
        term,
        term,
        page * 50,
      ),
      first(db, "SELECT COUNT(*) n" + filter, term, term),
    ]);
    return json({ list, total: n.n });
  }
  insist(!get, 405);
  if (path === "/admin/save") {
    const item = cleanItem(b);
    const id = String(b.id || crypto.randomUUID());
    insist(
      !(await first(
        db,
        "SELECT 1 FROM items WHERE slug=? AND id<>?",
        item.slug,
        id,
      )),
      409,
      "اسم الرابط مستخدم بالفعل.",
    );
    if (b.id) {
      const old = await first(db, "SELECT * FROM items WHERE id=?", id);
      insist(
        old && !old.builtin && old.kind === item.kind,
        400,
        "لا يمكن تغيير نوع المحتوى أو تعديل أداة مدمجة.",
      );
      const changes = [
        q(
          db,
          "UPDATE items SET " +
            fields.map((f) => f + "=?").join(",") +
            " WHERE id=? AND builtin=0",
          ...values(item),
          id,
        ),
      ];
      if (old.lessons !== JSON.stringify(item.lessons))
        changes.push(q(db, "DELETE FROM progress WHERE item=?", id));
      await db.batch(changes);
    } else await insert(db, item, id, Date.now()).run();
    return json({ ok: true, id });
  }
  if (path === "/admin/delete") {
    const deleted = await first(
      db,
      "DELETE FROM items WHERE id=? AND builtin=0 RETURNING id",
      String(b.id),
    );
    insist(deleted, 400, "تعذّر حذف هذا العنصر.");
    return json({ ok: true });
  }
  if (path === "/admin/generate") {
    const count = Number(b.count);
    insist(Number.isInteger(count) && count >= 1 && count <= 50);
    const item = await first(
      db,
      "SELECT id FROM items WHERE id=? AND paid=1",
      String(b.item),
    );
    insist(item, 400, "اختار محتوى مدفوع.");
    const codes = Array.from(
      { length: count },
      () => "KT-" + randomHex(12).toUpperCase().match(/.{4}/g).join("-"),
    );
    await db.batch(
      await Promise.all(
        codes.map(async (code) =>
          q(
            db,
            "INSERT INTO codes(hash,hint,item,created) VALUES(?,?,?,?)",
            await sha(code.replaceAll("-", "")),
            code.slice(-6),
            item.id,
            Date.now(),
          ),
        ),
      ),
    );
    return json({ codes });
  }
  if (path === "/admin/revoke") {
    await q(db, "UPDATE codes SET revoked=1 WHERE hash=?", String(b.ref)).run();
    return json({ ok: true });
  }
  throw new Failure(404, "الصفحة غير موجودة.");
}
export function createApp(auth = verify, digest = OWNER_HASH) {
  return {
    async fetch(request, env) {
      try {
        const url = new URL(request.url),
          root = env.ROOT_DOMAIN;
        if (url.hostname.endsWith("." + root)) {
          const sub = url.hostname.slice(0, -root.length - 1);
          if (sub === "www")
            return Response.redirect(
              "https://" + root + url.pathname + url.search,
              302,
            );
          await prepare(env.DB);
          const item = await first(
            env.DB,
            "SELECT slug FROM items WHERE slug=? AND hidden=0 AND subdomain=1",
            sub,
          );
          insist(item, 404, "النطاق الفرعي غير موجود.");
          // All authentication stays on the canonical domain, including paid entries.
          return Response.redirect(
            "https://" + root + "/p/" + encodeURIComponent(item.slug),
            302,
          );
        }
        if (url.pathname.startsWith("/api/"))
          return await api(request, env, url, auth, digest);
        insist(["GET", "HEAD"].includes(request.method), 405);
        if (url.pathname === "/clips")
          return Response.redirect(url.origin + "/clips/", 302);
        if (url.pathname === "/clips/") url.pathname = "/clips/index.html";
        if (!url.pathname.includes(".")) url.pathname = "/index.html";
        const res = await env.ASSETS.fetch(new Request(url, request));
        const out = new Response(res.body, res);
        out.headers.set("X-Content-Type-Options", "nosniff");
        out.headers.set(
          "Content-Security-Policy",
          "base-uri 'self'; frame-ancestors 'none'; object-src 'none'",
        );
        out.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
        out.headers.set(
          "Cross-Origin-Opener-Policy",
          "same-origin-allow-popups",
        );
        if (url.pathname.endsWith(".html"))
          out.headers.set("Cache-Control", "no-cache");
        return out;
      } catch (e) {
        if (e instanceof Failure) return json({ error: e.message }, e.status);
        console.error("Platform request failed", e.name);
        return json(
          { error: "تعذّر تنفيذ الطلب. راجع اتصال قاعدة البيانات وحاول تاني." },
          500,
        );
      }
    },
  };
}
export default createApp();
