/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test, vi, beforeEach, afterEach } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
const modules = import.meta.glob("./**/*.ts");
const make = () => convexTest(schema, modules);
const song = {
  title: "Airport",
  artist: "Cloud",
  style: "keigo" as const,
  idea: "The queue",
};
const lines = [{ ja: "ネコ", en: "Cat", start: 0, end: 2 }];
const revision = "a".repeat(64);
const mp3 = new Uint8Array([73, 68, 51, 0]).buffer;
const q = api.queue;
const w = internal.queue;
beforeEach(() => {
  vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:9131");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function browser(subject: string) {
  return {
    session: Array.from(new TextEncoder().encode(subject), (b) =>
      b.toString(16).padStart(2, "0"),
    )
      .join("")
      .padEnd(64, "0"),
  };
}
test("cloud requires a matching single-use challenge before writes", async () => {
  vi.stubEnv("CONVEX_CLOUD_URL", "https://test.convex.cloud");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "test-only");
  const t = make(),
    input = { ...song, ...browser("one"), token: "challenge" };
  const verify = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ success: false }))
    .mockResolvedValueOnce(
      Response.json({
        success: true,
        hostname: "other.example",
        action: "generate",
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        success: true,
        hostname: "bakaraoke.app",
        action: "other",
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        success: true,
        hostname: "bakaraoke.app",
        action: "generate",
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        success: false,
        "error-codes": ["timeout-or-duplicate"],
      }),
    );
  vi.stubGlobal("fetch", verify);
  await expect(t.action(q.request, { ...input, token: "" })).rejects.toThrow();
  for (let i = 0; i < 3; i++)
    await expect(t.action(q.request, input)).rejects.toThrow();
  expect(await t.mutation(w.claim, { kind: "lyrics" })).toBeNull();
  const id = await t.action(q.request, input);
  await expect(t.action(q.request, input)).rejects.toThrow();
  expect((await t.query(q.mine, browser("one")))[0].id).toBe(id);
  expect((await t.run((ctx) => ctx.db.get("drafts", id)))?.owner).not.toBe(
    input.session,
  );
});
test("rejects excess queued work across new sessions", async () => {
  const t = make();
  for (let i = 0; i < 50; i++)
    await t.action(q.request, { ...browser(String(i)), ...song, token: "" });
  await expect(
    t.action(q.request, { ...browser("next"), ...song, token: "" }),
  ).rejects.toThrow(/full/);
});

async function write(
  t: ReturnType<typeof make>,
  subject = "one",
  name = "Airport",
) {
  const user = browser(subject);
  const id = await t.action(q.request, {
    ...user,
    token: "",
    ...song,
    title: name,
  });
  const task = await t.mutation(w.claim, { kind: "lyrics" });
  if (!task) throw Error("No writing job");
  await t.mutation(w.finish, { ...task.ticket, lines, revision });
  return { user, id };
}

test("anonymous shelves, deduplicated writing, no automatic audio, edits branch", async () => {
  const t = make();
  await expect(
    t.action(q.request, { ...song, session: "short", token: "" }),
  ).rejects.toThrow(/session/);
  const { user, id } = await write(t);
  expect(await t.action(q.request, { ...user, token: "", ...song })).toEqual(
    id,
  );
  expect(await t.mutation(w.claim, { kind: "audio" })).toBeNull();
  const other = browser("two");
  expect(await t.query(q.mine, other)).toEqual([]);
  await expect(
    t.action(q.sing, { ...other, token: "", id, singer: 6000 }),
  ).rejects.toThrow();
  const copy = await t.action(q.save, {
    ...user,
    token: "",
    id,
    lines: [{ ja: "イヌ", en: "Dog" }],
  });
  const rows = await t.query(q.mine, user);
  expect(rows.find((row) => row.id === copy)?.lines).toEqual([
    { ...lines[0], ja: "イヌ", en: "Dog" },
  ]);
  expect(rows.find((row) => row.id === id)?.lines).toEqual(lines);
});

test("one render for concurrent requests, cache replay and singer separation", async () => {
  const t = make();
  const { user, id } = await write(t);
  const b = await write(t, "two");
  const [a1, a2] = await Promise.all([
    t.action(q.sing, { ...user, token: "", id, singer: 6000 }),
    t.action(q.sing, { ...b.user, token: "", id: b.id, singer: 6000 }),
  ]);
  expect(a1).toBe(a2);
  const task = await t.mutation(w.claim, { kind: "audio" });
  expect(await t.mutation(w.claim, { kind: "audio" })).toBeNull();
  await t.mutation(w.finish, { ...task!.ticket, mp3 });
  expect(
    await t.action(q.sing, { ...user, token: "", id, singer: 6000 }),
  ).toEqual(a1);
  expect(await t.mutation(w.claim, { kind: "audio" })).toBeNull();
  expect(await t.mutation(q.play, { ...user, id, job: a1 })).toBeTruthy();
  expect(
    await t.action(q.sing, { ...user, token: "", id, singer: 3013 }),
  ).not.toEqual(a1);
  await expect(t.mutation(q.play, { ...user, id, job: a1 })).rejects.toThrow();
});

test("expired lease retries once, stale results cannot publish, untimed songs cannot render", async () => {
  vi.useFakeTimers();
  const t = make();
  const user = browser("one");
  const id = await t.action(q.request, { ...user, token: "", ...song });
  const a = await t.mutation(w.claim, { kind: "lyrics" });
  vi.advanceTimersByTime(600000);
  const b = await t.mutation(w.claim, { kind: "lyrics" });
  expect(b!.ticket).not.toEqual(a!.ticket);
  expect(await t.mutation(w.finish, { ...a!.ticket, lines, revision })).toBe(
    false,
  );
  await t.mutation(w.fail, b!.ticket);
  expect(await t.mutation(w.claim, { kind: "lyrics" })).toBeNull();
  expect((await t.query(q.mine, user))[0].phase).toEqual("failed");
  await t.action(q.request, { ...user, token: "", ...song });
  const c = await t.mutation(w.claim, { kind: "lyrics" });
  await t.mutation(w.finish, {
    ...c!.ticket,
    lines: [{ ja: "ネコ", en: "Cat" }],
  });
  await expect(
    t.action(q.sing, { ...user, token: "", id, singer: 6000 }),
  ).rejects.toThrow(/arrangement/);
  const next = await t.action(q.refit, { ...user, token: "", id });
  expect(next).not.toBe(id);
  expect(await t.action(q.refit, { ...user, token: "", id })).toEqual(next);
  const retry = await t.mutation(w.claim, { kind: "lyrics" });
  expect(retry).toMatchObject({ previous: [{ ja: "ネコ", en: "Cat" }] });
  await t.mutation(w.finish, { ...retry!.ticket, lines, revision });
  expect((await t.query(q.mine, user)).find((r) => r.id === id)?.arranged).toBe(
    false,
  );
  expect(
    await t.action(q.sing, { ...user, token: "", id: next, singer: 6000 }),
  ).toBeTruthy();
});

test("51st mix evicts only cold unpinned audio, deletes its file and can regenerate", async () => {
  vi.useFakeTimers();
  const t = make();
  const requests = [];
  for (let i = 0; i < 51; i++) {
    const { user, id } = await write(t, "user" + i, "Song" + i);
    const job = await t.action(q.sing, {
      ...user,
      token: "",
      id,
      singer: 6000,
    });
    const task = await t.mutation(w.claim, { kind: "audio" });
    expect(task).toBeTruthy();
    await t.mutation(w.finish, { ...task!.ticket, mp3 });
    requests.push({ user, id, job });
    if (i === 49) {
      const { user, id, job } = requests[0];
      await t.mutation(q.play, { ...user, id, job });
    }
    vi.advanceTimersByTime(5000);
  }
  const rows = await t.run((ctx) => ctx.db.system.query("_storage").collect());
  expect(rows).toHaveLength(50);
  const { user, id } = requests[1];
  expect((await t.query(q.mine, user))[0]).toMatchObject({
    phase: "evicted",
    lines,
  });
  expect((await t.query(q.mine, requests[0].user))[0].phase).toEqual("ready");
  await t.action(q.sing, { ...user, token: "", id, singer: 6000 });
  const retry = await t.mutation(w.claim, { kind: "audio" });
  expect(retry).toBeTruthy();
  for (const item of requests.filter((r) => r.id !== id)) {
    await t.mutation(q.play, { ...item.user, id: item.id, job: item.job });
  }
  expect(await t.mutation(w.finish, { ...retry!.ticket, mp3 })).toBe(false);
  expect(await t.mutation(w.claim, { kind: "audio" })).toBeNull();
  // A renewal while the queue waits must not start another paid render.
  vi.advanceTimersByTime(60000);
  for (const item of requests.filter((r) => r.id !== id)) {
    await t.mutation(q.play, { ...item.user, id: item.id, job: item.job });
  }
  vi.advanceTimersByTime(31000);
  vi.stubEnv("DAYTONA_API_KEY", "fake");
  expect(await t.mutation(w.claim, { kind: "audio" })).toBeNull();
  const wakes = await t.run((ctx) =>
    ctx.db.system.query("_scheduled_functions").collect(),
  );
  expect(wakes.map((wake) => wake.scheduledTime)).toEqual([Date.now() + 59000]);
  vi.setSystemTime(Date.now() + 59000);
  const available = await t.mutation(w.claim, { kind: "audio" });
  expect(await t.mutation(w.finish, { ...available!.ticket, mp3 })).toBe(true);
  expect(
    await t.run((ctx) => ctx.db.system.query("_storage").collect()),
  ).toHaveLength(50);
});

test("cloud enqueues once, serializes each kind and wakes after a lost lease", async () => {
  vi.useFakeTimers();
  vi.stubEnv("DAYTONA_API_KEY", "fake");
  const t = make();
  const args = { ...song, ...browser("one"), token: "" };
  const id = await t.action(q.request, args);
  expect(await t.action(q.request, args)).toEqual(id);
  const scheduled = () =>
    t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  expect((await scheduled()).map((r) => r.name)).toEqual(["queue:dispatch"]);
  vi.advanceTimersByTime(0);
  await t.finishInProgressScheduledFunctions();
  // Lose the Node action before it runs a single instruction.
  const action = (await scheduled()).find((r) => r.name === "cloud:run")!;
  expect(action.state.kind).toBe("pending");
  await t.run((ctx) => ctx.scheduler.cancel(action._id));
  const first = (await t.query(q.mine, browser("one")))[0];
  expect(first.phase).toBe("working");
  await t.action(q.request, { ...args, title: "Second" });
  vi.advanceTimersByTime(0);
  await t.finishInProgressScheduledFunctions();
  expect(
    (await scheduled()).filter((r) => r.name === "cloud:run"),
  ).toHaveLength(1);
  expect(await t.mutation(w.claim, { kind: "lyrics" })).toBeNull();
  expect(
    (await scheduled()).some((r) => r.scheduledTime >= Date.now() + 300000),
  ).toBe(true);
  vi.advanceTimersByTime(301000);
  await t.finishInProgressScheduledFunctions();
  const retry = (await scheduled()).find(
    (r) => r.name === "cloud:run" && r.state.kind === "pending",
  );
  expect(retry?.args).toEqual([
    { kind: "lyrics", ticket: { id: first.job, attempt: 2 } },
  ]);
  const stale = { id: first.job!, attempt: 1 };
  expect(await t.mutation(w.work, stale)).toBeNull();
  expect(await t.mutation(w.finish, { ...stale, lines, revision })).toBe(false);
  const current = { id: first.job!, attempt: 2 };
  expect(await t.mutation(w.work, current)).toMatchObject({
    title: song.title,
  });
  const count = (await scheduled()).length;
  await t.mutation(w.finish, { ...current, lines, revision });
  expect((await scheduled()).length).toBeGreaterThan(count);
});

test("a paused refit resumes through the cloud action without an arrangement", async () => {
  vi.useFakeTimers();
  const t = make();
  const user = browser("one");
  const id = await t.action(q.request, { ...song, ...user, token: "" });
  const writer = await t.mutation(w.claim, { kind: "lyrics" });
  const draft = [{ ja: "ネコ", en: "Cat" }];
  await t.mutation(w.finish, { ...writer!.ticket, lines: draft });
  vi.stubEnv("DAYTONA_API_KEY", "fake");
  const refit = await t.action(q.refit, { ...user, token: "", id });
  vi.stubEnv("DAYTONA_API_KEY", undefined);
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  const row = async () =>
    (await t.query(q.mine, user)).find((r) => r.id === refit);
  expect((await row())?.phase).toBe("queued");
  vi.stubEnv("DAYTONA_API_KEY", "fake");
  await t.action(internal.cloud.run, { kind: "lyrics" });
  // Run only the immediate action, not its five-minute recovery check.
  vi.advanceTimersByTime(1000);
  await t.finishInProgressScheduledFunctions();
  expect(await row()).toMatchObject({
    phase: "ready",
    arranged: false,
    lines: draft,
  });
});

test("pack uploads reuse matching backing bytes and withdrawal deletes them", async () => {
  const t = make();
  const backing = await t.run((ctx) =>
    ctx.storage.store(new Blob(["approved"], { type: "audio/wav" })),
  );
  const sha256 = (await t.run((ctx) => ctx.db.system.get("_storage", backing)))!
    .sha256;
  expect(await t.mutation(internal.packs.upload, { sha256 })).toEqual({
    backing,
  });
  const entry = {
    title: "demo",
    artist: "test",
    revision,
    backing,
    sha256,
    groups: [[0]],
    notes: [[{ start_frame: 0, end_frame: 32, key: 60 }]],
  };
  await t.mutation(internal.packs.replace, { entries: [entry] });
  await expect(
    t.mutation(internal.packs.replace, {
      entries: [{ ...entry, sha256: "mismatch" }],
    }),
  ).rejects.toThrow();
  expect(
    await t.query(internal.packs.lookup, { title: "Demo", artist: "TEST" }),
  ).toMatchObject({ backing });
  await t.mutation(internal.packs.replace, { entries: [] });
  expect(
    await t.run((ctx) => ctx.db.system.get("_storage", backing)),
  ).toBeNull();
});

test("cloud mode disables legacy worker claims", async () => {
  vi.stubEnv("DAYTONA_API_KEY", "fake");
  const key = "x".repeat(32);
  vi.stubEnv("WORKER_SECRET", key);
  const res = await make().fetch("/worker/claim", {
    method: "POST",
    headers: { Authorization: "Bearer " + key },
    body: JSON.stringify({ kind: "lyrics" }),
  });
  expect(res.status).toBe(401);
});

test("throttle writes and reject unauthenticated workers", async () => {
  const t = make();
  const user = browser("one");
  for (let i = 0; i < 10; i++)
    await t.action(q.request, { ...user, token: "", ...song, idea: String(i) });
  await expect(
    t.action(q.request, { ...user, token: "", ...song }),
  ).rejects.toThrow(/minute/);
  const response = await t.fetch("/worker/claim", { method: "POST" });
  expect(response.status).toBe(401);
});
