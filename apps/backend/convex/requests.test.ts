/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob("./**/*.ts");
const owner = "bbcb0ef2-797e-45e7-8407-04c9b634805e";
const other = "224d5e10-e357-4ce3-b3bb-79ab1935605d";
const request = {
  owner,
  title: " Airport ",
  artist: "Cloud",
  idea: "Late flight",
  singer: 3003 as const,
};
beforeEach(() => {
  vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:9121");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

test("open requests coalesce per browser and the operator sees oldest first", async () => {
  const t = convexTest(schema, modules);
  const id = await t.mutation(api.requests.submit, request);
  expect(
    await t.mutation(api.requests.submit, { ...request, title: "airport" }),
  ).toBe(id);
  expect(await t.query(api.requests.mine, { owner: other })).toEqual([]);
  const second = await t.mutation(api.requests.submit, {
    ...request,
    owner: other,
  });
  const rows = await t.query(internal.requests.queue, { phase: "requested" });
  expect(rows.map((r) => r._id)).toEqual([id, second]);
  expect(rows[0].title).toBe("Airport");
  expect(rows[0]).not.toHaveProperty("owner");
  expect(await t.query(api.requests.mine, { owner })).toHaveLength(1);
});

test("operator must approve before work, and terminal requests can be requested again", async () => {
  const t = convexTest(schema, modules);
  const id = await t.mutation(api.requests.submit, request);
  await expect(
    t.mutation(internal.requests.move, { id, phase: "ready" }),
  ).rejects.toThrow();
  for (const phase of ["approved", "generating", "ready"] as const)
    await t.mutation(internal.requests.move, { id, phase });
  expect((await t.query(api.requests.mine, { owner }))[0].phase).toBe("ready");
  await expect(
    t.mutation(internal.requests.move, { id, phase: "declined" }),
  ).rejects.toThrow();
  const next = await t.mutation(api.requests.submit, request);
  expect(next).not.toBe(id);
  await t.mutation(internal.requests.move, { id: next, phase: "declined" });
  expect(
    await t.query(internal.requests.queue, { phase: "requested" }),
  ).toEqual([]);
});

test("reject invalid requests and cloud access", async () => {
  const t = convexTest(schema, modules);
  for (const bad of [
    { title: " " },
    { artist: "x".repeat(121) },
    { idea: "x".repeat(281) },
    { owner: "short" },
    { singer: 3011 as const },
  ]) {
    await expect(
      t.mutation(api.requests.submit, { ...request, ...bad }),
    ).rejects.toThrow();
  }
  vi.stubEnv("CONVEX_CLOUD_URL", "https://example.convex.cloud");
  await expect(t.mutation(api.requests.submit, request)).rejects.toThrow(
    "local only",
  );
});

test("a translation profile is part of a request, independent of singer", async () => {
  const t = convexTest(schema, modules);
  const first = await t.mutation(api.requests.submit, request);
  const keigo = { ...request, profile: "keigo" as const };
  const second = await t.mutation(api.requests.submit, keigo);
  expect(second).not.toBe(first);
  expect(await t.mutation(api.requests.submit, keigo)).toBe(second);
  const third = await t.mutation(api.requests.submit, {
    ...keigo,
    profile: "samurai",
  });
  expect(third).not.toBe(second);
  const rows = await t.query(api.requests.mine, { owner });
  expect(rows.map((row) => row.profile)).toEqual([
    "samurai",
    "keigo",
    undefined,
  ]);
  expect(
    (await t.query(internal.requests.queue, { phase: "requested" }))[1].profile,
  ).toBe("keigo");
});
