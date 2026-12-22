import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { generateKeyPair, SignJWT } from "jose";
import { createApp } from "../server/index.js";
import { sha, verify } from "../server/auth.js";
import { cleanItem } from "../server/catalog.js";

function database() {
  const db = new DatabaseSync(":memory:");
  const prepare = (sql, params = []) => ({
    bind: (...p) => prepare(sql, p),
    run: async () => db.prepare(sql).run(...params),
    first: async () => db.prepare(sql).get(...params),
    all: async () => ({ results: db.prepare(sql).all(...params) }),
  });
  return {
    prepare,
    batch: async (list) => {
      db.exec("BEGIN");
      try {
        const results = await Promise.all(list.map((q) => q.run()));
        db.exec("COMMIT");
        return results;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
const project = "seismic-tube-xgcdj";
const keys = await generateKeyPair("RS256");
const token = (name, overrides = {}) =>
  new SignJWT({
    email: name + "@gmail.com",
    email_verified: true,
    firebase: { sign_in_provider: "google.com" },
    auth_time: Math.floor(Date.now() / 1000),
    ...overrides,
  })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer("https://securetoken.google.com/" + project)
    .setAudience(project)
    .setSubject(name)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(keys.privateKey);
test("rejects forged, non-Google, unverified and cross-project tokens", async () => {
  for (const [t, p] of [
    ["not-a-token", project],
    [await token("alex", { email_verified: false }), project],
    [
      await token("alex", { firebase: { sign_in_provider: "password" } }),
      project,
    ],
    [await token("alex"), "other"],
  ])
    await assert.rejects(verify(t, p, keys.publicKey));
});
test("link and slug validation", () => {
  for (const change of [
    { target: "javascript:alert(1)" },
    { slug: "mail" },
    { slug: "a.b" },
    { target: "http://test.com" },
  ])
    assert.throws(() =>
      cleanItem({
        slug: "new-tool",
        kind: "site",
        title: "test",
        summary: "description",
        target: "https://example.com",
        icon: "globe",
        ...change,
      }),
    );
});
test("members, admin, protected URL, enrollment, revocation, wildcard, progress", async () => {
  const config = {
    ROOT_DOMAIN: "kimotechnology.net",
    DB: database(),
    ADMIN_PIN: crypto.randomUUID(),
    FIREBASE_PROJECT_ID: project,
  };
  const app = createApp(
    (t, p) => verify(t, p, keys.publicKey),
    await sha("kt-test-admin@gmail.com"),
  );
  const [root, user, user2] = await Promise.all(
    ["kt-test-admin", "example-one", "example-two"].map((name) => token(name)),
  );
  let session = "";
  async function call(endpoint, auth, body, status = 200) {
    const headers = { "Content-Type": "application/json", Cookie: session };
    if (auth) headers.Authorization = "Bearer " + auth;
    const req = new Request("https://kimotechnology.net/api/" + endpoint, {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const response = await app.fetch(req, config);
    const out = await response.json();
    assert.equal(response.status, status, endpoint + " " + (out.error || ""));
    if (response.headers.has("set-cookie"))
      session = response.headers.get("set-cookie").split(";")[0];
    return out;
  }
  assert.ok(
    (await call("catalog")).items.some((i) => i.slug === "clips" && !i.paid),
  );
  await call("visit", null, {});
  await call("me", user, { login: true });
  await call("admin/data", user, null, 403);
  await call("admin/data", null, null, 401);
  await call("admin/unlock", user, { pin: config.ADMIN_PIN }, 403);
  await call("admin/unlock", root, { pin: "wrong" }, 403);
  await call("admin/unlock", root, { pin: config.ADMIN_PIN });
  await call("admin/data", user, null, 403);
  const item = {
    title: "مدرسة التقنية",
    kind: "site",
    summary: "أدوات رقمية للتعلم",
    icon: "globe",
    paid: true,
    price: 230,
    slug: "study",
    target: "https://example.com/private",
    subdomain: true,
  };
  const { id } = await call("admin/save", root, item);
  const redirect = await app.fetch(
    new Request("https://study.kimotechnology.net/"),
    config,
  );
  assert.equal(
    redirect.headers.get("location"),
    "https://kimotechnology.net/p/study",
  );
  assert.ok(!JSON.stringify(await call("catalog")).includes(item.target));
  assert.equal((await call("item?slug=study", user)).target, undefined);
  assert.ok(
    !(await call("catalog")).items.some((i) => i.kind === "course" && i.paid),
  );
  const paidCourse = {
    title: "كورس اختبار مدفوع",
    kind: "course",
    summary: "كورس تجريبي للتأكد من الحماية والغلاف",
    icon: "chart",
    cover: "https://example.com/cover.jpg",
    paid: true,
    price: 150,
    slug: "paid-sample",
    lessons: [{ title: "مقدمة", body: "محتوى تجريبي" }],
    subdomain: true,
  };
  const { id: paidCourseId } = await call("admin/save", root, paidCourse);
  assert.equal(
    (await call("item?slug=paid-sample", user)).cover,
    paidCourse.cover,
  );
  const codes = (await call("admin/generate", root, { item: id, count: 10 }))
    .codes;
  assert.equal(new Set(codes).size, 10);
  await call("redeem", user, { item: paidCourseId, code: codes[0] }, 409);
  await call("redeem", user, { item: id, code: codes[0] });
  await call("redeem", user2, { item: id, code: codes[0] }, 409);
  assert.equal((await call("item?slug=study", user)).target, item.target);
  const report = await call("admin/data", root);
  assert.equal(report.totals.visits, 1);
  assert.equal(report.totals.activations, 1);
  assert.equal((await call("admin/members", root)).total, 2);
  await call("admin/revoke", root, {
    ref: report.codes.find((c) => c.claimed).ref,
  });
  assert.equal((await call("item?slug=study", user)).locked, true);
  await call("progress", user, { id: "first-reel", idx: 1, done: true });
  assert.deepEqual((await call("item?slug=first-reel", user)).progress, [1]);
  await call("progress", user, { id: paidCourseId, idx: 0, done: true }, 403);
  await call("admin/save", root, { ...item, id, paid: false });
  assert.equal((await call("item?slug=study")).target, item.target);
  await call("admin/delete", root, { id });
  await call("item?slug=study", null, null, 404);
  await call("logout", root, {});
  await call("admin/data", root, null, 403);
});
