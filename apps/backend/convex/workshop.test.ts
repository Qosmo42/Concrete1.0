/// <reference types="vite/client" />
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import { groupLines, fitNext, parseTurn } from "./lyrics";
import { routes } from "./routes";

const modules = import.meta.glob("./**/*.ts");
const route = { provider: "fixture" as const, model: "scripted" };
const sources = ["rain", "rain", "rent"];
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:3210");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const guide = await ctx.storage.store(new Blob(["guide"]));
    const lines = sources.map((en, i) => ({
      ja: "ア",
      en,
      start: i,
      end: i + 1,
    }));
    await ctx.db.insert("studios", {
      guide,
      root: "/unused",
      revision: 0,
      song: {
        lines,
        title: "Test",
        artist: "Test",
        bpm: 90,
        edit: 0,
        alternative: { ja: "ア", en: "a" },
      },
    });
  });
  return t;
}

test("same words and note budget share one hook; only missing lines get two repairs", () => {
  const groups = groupLines([...sources, "rain"], [3, 3, 4, 4], []);
  expect(groups.map((g) => g.indices)).toEqual([[0, 1], [2], [3]]);
  groups[0].choices.push({
    ja: "カエル",
    en: "frog",
    reading: "カエル",
    writer: "literal",
    cost: 0,
    romaji: "kaeru",
  });
  expect(fitNext(groups, 0)).toEqual({ role: "literal", repair: 1 });
  expect(fitNext(groups, 1)).toEqual({ role: "keigo", repair: 2 });
  expect(() => fitNext(groups, 2)).toThrow();
  groups[1].active = false;
  groups[2].active = false;
  expect(fitNext(groups, 0).role).toBe("editor");
});

test("turns cannot invent lines, timing, or picks", () => {
  const groups = groupLines(sources, [3, 3, 4], []);
  expect(() =>
    parseTurn(
      "literal",
      '{"lines":[{"id":1,"ja":"雨","reading":"アメ","en":"rain","start":1},{"id":3,"ja":"家賃","reading":"ヤチン","en":"rent"}]}',
      groups,
    ),
  ).toThrow();
  expect(() => parseTurn("editor", '{"picks":[9,0]}', groups)).toThrow();
  expect(() => parseTurn("producer", '{"brief":""}', groups)).toThrow();
});

test("extending a locked hook reuses its pick and requests a fresh fit", () => {
  const prior = groupLines(sources, [3, 3, 3], []);
  prior[0].locked = true;
  prior[0].choices.push({
    ja: "蛙",
    reading: "カエル",
    en: "frog",
    writer: "literal",
    cost: 0,
  });
  const groups = groupLines(["rain", "rain", "rain"], [3, 3, 3], prior);
  expect(groups).toHaveLength(1);
  expect(groups[0].indices).toEqual([0, 1, 2]);
  expect(groups[0].choices[0].reading).toBe("カエル");
  expect(groups[0].choices[0].cost).toBeUndefined();
  expect(groups[0].active).toBe(false);
});

test("only explicitly configured routes can run; local cannot redirect to remote", () => {
  vi.stubEnv("LYRIC_MODEL", "local");
  for (const url of [
    "https://example.org/v1",
    "http://user@localhost/v1",
    "http://127.0.0.1:8000/v1?x=1",
  ]) {
    vi.stubEnv("LYRIC_BASE_URL", url);
    expect(routes()).toEqual([route]);
  }
  vi.stubEnv("LYRIC_BASE_URL", "http://127.0.0.1:8000/v1");
  expect(routes()[1].provider).toBe("local-model");
});

test("only one claim and one retry; late results cannot publish", async () => {
  const t = await setup();
  const id = await t.mutation(api.workshop.start, {
    sources,
    route,
    expected: null,
  });
  expect(
    await t.mutation(api.workshop.start, { sources, route, expected: null }),
  ).toBe(id);
  await expect(
    t.mutation(api.workshop.start, {
      sources,
      route,
      expected: null,
      profile: "anime",
    }),
  ).rejects.toThrow();
  const first = { id, step: 0 };
  expect(await t.mutation(internal.workshop.claim, first)).toBeTruthy();
  expect(await t.mutation(internal.workshop.claim, first)).toBeNull();
  await t.mutation(internal.workshop.finish, { ...first, error: "timeout" });
  await t.mutation(internal.workshop.finish, { ...first, error: "late" });
  const next = await t.mutation(internal.workshop.claim, { id, step: 1 });
  expect(next?.run.role).toBe("producer");
  await t.mutation(internal.workshop.finish, { id, step: 1, error: "timeout" });
  const room = await t.query(api.workshop.current, {});
  expect(room?.latest?.status).toBe("failed");
  expect(room?.latest?.trace.map((e) => e.detail)).toEqual([
    "timeout",
    "timeout",
  ]);
  expect(room?.take).toBeNull();
});

test("the watchdog can release a queue but an unclaimed result cannot advance it", async () => {
  const t = await setup();
  const id = await t.mutation(api.workshop.start, {
    sources,
    route,
    expected: null,
  });
  const result = {
    groups: [],
    next: "literal" as const,
    brief: "unclaimed",
    repair: 0,
    detail: "late",
  };
  await t.mutation(internal.workshop.finish, { id, step: 0, result });
  expect((await t.query(api.workshop.current, {}))?.latest?.role).toBe(
    "producer",
  );
  await t.mutation(internal.workshop.finish, { id, step: 0, error: "timeout" });
  expect(
    await t.mutation(internal.workshop.claim, { id, step: 1 }),
  ).toBeTruthy();
});

test("locked hooks survive rewrites, stale requests and a failed session", async () => {
  const t = await setup();
  const id = await t.mutation(api.workshop.start, {
    sources,
    route,
    expected: null,
  });
  const groups = groupLines(sources, [3, 3, 3], []);
  for (const g of groups)
    g.choices.push({
      ja: "蛙",
      reading: "カエル",
      en: "frog",
      writer: "literal",
      romaji: "kaeru",
      cost: 0,
    });
  await t.run(async (ctx) => {
    const file = await ctx.storage.store(new Blob(["mix"]));
    const run = (await ctx.db.get("runs", id))!;
    await ctx.db.patch("runs", id, {
      role: "singer",
      status: "ready",
      groups,
      file,
    });
    await ctx.db.patch("studios", run.studio, { take: id });
  });
  await t.mutation(api.workshop.lock, { expected: id, focus: 0, locked: true });
  await expect(
    t.mutation(api.workshop.lock, { expected: id, focus: 0, locked: false }),
  ).rejects.toThrow(/changed/);
  const args = { sources, route, expected: id, lockVersion: 1 };
  await expect(
    t.mutation(api.workshop.start, { ...args, focus: 0 }),
  ).rejects.toThrow(/unlocked/);
  await expect(
    t.mutation(api.workshop.start, {
      ...args,
      sources: ["rain", "snow", "rent"],
    }),
  ).rejects.toThrow(/Unlock/);
  const next = await t.mutation(api.workshop.start, { ...args, focus: 2 });
  const claim = await t.mutation(internal.workshop.claim, {
    id: next,
    step: 0,
  });
  expect(claim?.run.groups[0]).toEqual({
    ...groups[0],
    active: false,
    locked: true,
  });
  expect(claim?.run.groups[1].avoid).toBe("カエル");
  expect(claim?.run.groups[1].choices).toHaveLength(0);
  for (const step of [0, 1])
    await t.mutation(internal.workshop.finish, {
      id: next,
      step,
      error: "timeout",
    });
  await expect(t.mutation(api.workshop.start, args)).rejects.toThrow(/changed/);
  expect((await t.query(api.workshop.current, {}))?.take?.id).toBe(id);
});

test("gateway is opt-in, rechecked on a claim, and never auto-retried", async () => {
  const t = await setup();
  const request = {
    sources,
    expected: null,
    route: { provider: "gateway" as const, model: "test" },
  };
  await expect(t.mutation(api.workshop.start, request)).rejects.toThrow(
    /unavailable/,
  );
  vi.stubEnv("LYRIC_GATEWAY_MODEL", "test");
  const id = await t.mutation(api.workshop.start, request);
  const ticket = { id, step: 0 };
  await t.mutation(internal.workshop.claim, ticket);
  expect(await t.query(internal.workshop.active, ticket)).toBe(true);
  vi.stubEnv("LYRIC_GATEWAY_MODEL", "");
  await expect(t.query(internal.workshop.active, ticket)).rejects.toThrow(
    /unavailable/,
  );
  await t.mutation(internal.workshop.finish, {
    ...ticket,
    error: "no completion",
  });
  const room = await t.query(api.workshop.current, {});
  expect(room?.latest?.status).toBe("failed");
  const history = await t.query(api.workshop.history, {
    studio: (await t.query(api.studio.catalog, {}))[0].id,
    paginationOpts: { numItems: 5, cursor: null },
  });
  expect(history.page[0]).toMatchObject({
    status: "failed",
    tokens: null,
    usd: null,
    fit: null,
  });
});
