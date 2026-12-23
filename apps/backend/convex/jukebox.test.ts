/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { test, expect, vi, afterEach, beforeEach } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import { fixture, groupLines, instruction, parseTurn } from "./lyrics";
import { profiles } from "./profiles";
import type { Id } from "./_generated/dataModel";

const modules = import.meta.glob("./**/*.ts");
const route = { provider: "fixture" as const, model: "scripted" };
const sources = ["Call the moon"];
const groups = groupLines(sources, [6], []);
groups[0].choices.push({
  writer: "literal",
  ja: "カエルカエル",
  reading: "カエルカエル",
  en: "Frog frog",
  cost: 0,
  romaji: "kaerukaeru",
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("CONVEX_CLOUD_URL", "http://127.0.0.1:9121");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function setup() {
  const t = convexTest(schema, modules);
  async function install(edition: string) {
    const guide = await t.run((ctx) => ctx.storage.store(new Blob(["guide"])));
    const line = {
      source: sources[0],
      ja: "カエル",
      en: "frog",
      start: 1,
      end: 4,
    };
    await t.mutation(internal.studio.install, {
      root: "/unused",
      edition,
      guide,
      song: {
        title: edition,
        artist: "test",
        bpm: 95,
        edit: 0,
        lines: [line],
        alternative: { ja: "シゴト", en: "work" },
      },
    });
  }
  await install("one");
  const studio = (await t.query(api.studio.catalog, {}))[0].id;
  const build = { studio, route, sources, profile: "anime" as const };
  async function complete(id: Id<"runs">) {
    // Feed the scheduler a fitted take instead of running a paid model or the native singer.
    await t.mutation(internal.workshop.claim, { id, step: 0 });
    await t.mutation(internal.workshop.finish, {
      id,
      step: 0,
      result: {
        groups,
        next: "singer",
        detail: "fitted",
        repair: 0,
        brief: "comic",
      },
    });
    await t.mutation(internal.workshop.claim, { id, step: 1 });
    const file = await t.run((ctx) => ctx.storage.store(new Blob(["mix", id])));
    await t.mutation(internal.workshop.finish, { id, step: 1, file });
  }
  return { t, install, build, complete };
}

test("writing stops for review, manual readings are fitted before a separate singer job", async () => {
  const { t, build } = await setup();
  const { studio } = build;
  const id = await t.mutation(api.workshop.start, {
    ...build,
    expected: null,
    lyricsOnly: true,
  });
  await t.mutation(internal.workshop.claim, { id, step: 0 });
  const result = {
    groups,
    next: "singer" as const,
    detail: "chosen",
    repair: 0,
    brief: "comic",
  };
  await t.mutation(internal.workshop.finish, { id, step: 0, result });
  expect(await t.mutation(internal.workshop.claim, { id, step: 1 })).toBeNull();
  const review = await t.query(api.workshop.current, { studio });
  expect(review.latest?.status).toBe("draft");
  expect(review.take).toBeNull();
  const edit = { ja: "月に電話", reading: "ツキニデンワ", en: "Call the moon" };
  const save = { studio, base: id, expected: id, edits: [edit] };
  await expect(
    t.mutation(api.workshop.perform, { ...save, edits: [] }),
  ).rejects.toThrow(/phrase/);
  const edited = await t.mutation(api.workshop.perform, save);
  const fit = await t.mutation(internal.workshop.claim, {
    id: edited,
    step: 0,
  });
  expect(fit?.run.role).toBe("director");
  const manual = fit!.run.groups[0];
  expect(manual.choices[manual.pick]).toEqual({ ...edit, writer: "manual" });
  manual.choices[manual.pick].cost = 1;
  await t.mutation(internal.workshop.finish, {
    id: edited,
    step: 0,
    result: { ...result, groups: [manual] },
  });
  expect(
    await t.mutation(internal.workshop.claim, { id: edited, step: 1 }),
  ).toBeNull();
  const sing = await t.mutation(api.workshop.perform, {
    studio,
    base: edited,
    expected: edited,
    singer: 3011,
  });
  const claim = await t.mutation(internal.workshop.claim, {
    id: sing,
    step: 0,
  });
  expect(claim?.run).toMatchObject({
    role: "singer",
    singer: 3011,
    groups: [manual],
  });
  expect(claim?.cache).toBeNull();
  expect((await t.run((ctx) => ctx.db.get("runs", id)))?.groups).toEqual(
    groups,
  );
  const file = await t.run((ctx) => ctx.storage.store(new Blob(["new song"])));
  await t.mutation(internal.workshop.finish, { id: sing, step: 0, file });
  expect((await t.query(api.workshop.current, { studio })).take?.id).toBe(sing);
  expect(
    (await t.query(api.workshop.cached, { ...build, singer: 3011 })).id,
  ).toBeNull();
});

test("writing by hand goes straight to the fit check without a model", async () => {
  const { t, build } = await setup();
  const id = await t.mutation(api.workshop.fromScore, {
    studio: build.studio,
    expected: null,
  });
  const claim = await t.mutation(internal.workshop.claim, { id, step: 0 });
  expect(claim?.run).toMatchObject({
    role: "director",
    kind: "edit",
    sources,
    groups: [],
  });
  expect(
    (await t.query(api.workshop.current, { studio: build.studio })).take,
  ).toBeNull();
});

test("reviewing cached words leaves the current recording alone until singing", async () => {
  const { t, build, complete } = await setup();
  const { studio } = build;
  const first = await t.mutation(api.workshop.start, {
    ...build,
    expected: null,
  });
  await complete(first);
  const second = await t.mutation(api.workshop.start, {
    ...build,
    expected: first,
    profile: "keigo",
  });
  await complete(second);
  const draft = await t.mutation(api.workshop.start, {
    ...build,
    expected: second,
    lyricsOnly: true,
  });
  const room = await t.query(api.workshop.current, { studio });
  expect(room.take?.id).toBe(second);
  expect(room.latest).toMatchObject({ id: draft, status: "draft", groups });
  const same = await t.mutation(api.workshop.perform, {
    studio,
    base: draft,
    expected: draft,
    singer: 6000,
  });
  expect(same).toBe(first);
});

test("previews share singer samples, not backing tracks or build history", async () => {
  const { t, install, build } = await setup();
  await install("two");
  const second = (await t.query(api.studio.catalog, {}))[1].id;
  for (const key of ["voice:6000", "chorus:one"]) {
    await t.mutation(internal.studio.savePreview, {
      key,
      bytes: new Uint8Array([1, 2, 3]).buffer,
    });
  }
  const a = await t.query(api.studio.current, { studio: build.studio });
  const b = await t.query(api.studio.current, { studio: second });
  expect(a?.preview).toBeTruthy();
  expect(b?.preview).toBeNull();
  expect(a?.samples[6000]).toBeTruthy();
  expect(a?.samples[6000]).toEqual(b?.samples[6000]);
  await t.mutation(internal.studio.savePreview, {
    key: "voice:6000",
    bytes: new Uint8Array([4, 5, 6]).buffer,
  });
  const updated = await t.query(api.studio.current, { studio: second });
  expect(updated?.samples[6000]).toBeTruthy();
  expect(updated?.samples[6000]).not.toEqual(a?.samples[6000]);
  expect(await t.run((ctx) => ctx.db.query("runs").first())).toBeNull();
});

test("catalogue pages include more than 100 editions without dropping history", async () => {
  const { t, install } = await setup();
  for (let i = 2; i <= 101; i++) await install(String(i));
  const first = await t.query(api.studio.editions, {
    paginationOpts: { numItems: 100, cursor: null },
  });
  expect(first.page).toHaveLength(100);
  const last = await t.query(api.studio.editions, {
    paginationOpts: { numItems: 100, cursor: first.continueCursor },
  });
  expect(last.page.map((s) => s.title)).toEqual(["101"]);
});

test("the catalogue never queues reserved, missing or unreviewed non-pilot songs", async () => {
  const { t, build } = await setup();
  await t.mutation(internal.batch.importSongs, {
    entries: [
      {
        rank: 2,
        title: "Bad Romance",
        artist: "Lady Gaga",
        review: "reserved",
      },
      { rank: 5, title: "Work", artist: "Rihanna", review: "missing_midi" },
      {
        rank: 6,
        title: "one",
        artist: "test",
        review: "needs_listen",
        studio: build.studio,
      },
    ],
  });
  const index = await t.query(api.batch.index, {});
  expect(index.total).toBe(48);
  expect(index.songs.map((s) => s.phase)).toEqual([
    "blocked",
    "blocked",
    "blocked",
  ]);
  await expect(
    t.mutation(internal.batch.control, { start: true }),
  ).rejects.toThrow("local model");
  expect(await t.run((ctx) => ctx.db.query("runs").first())).toBeNull();
});

test("chorus drafts seed local writing without unlocking missing music or stale mixes", async () => {
  vi.stubEnv("LYRIC_BASE_URL", "http://localhost:9123/v1");
  vi.stubEnv("LYRIC_MODEL", "test-local");
  const { t, build, complete } = await setup();
  const draft = "月に電話\n月は圏外\n流れ星から\n折り返し";
  const entry = {
    rank: 3,
    title: "one",
    artist: "test",
    review: "verified",
    studio: build.studio,
    draft,
  };
  await t.mutation(internal.batch.importSongs, {
    entries: [
      entry,
      {
        rank: 5,
        title: "Work",
        artist: "Rihanna",
        review: "missing_midi",
        draft,
      },
      {
        rank: 2,
        title: "Bad Romance",
        artist: "Lady Gaga",
        review: "verified",
        draft,
      },
    ],
  });
  const index = await t.query(api.batch.index, {});
  expect(index.songs.map((s) => s.draft)).toEqual([undefined, draft, draft]);
  expect(index.songs[2].phase).toBe("blocked");
  await t.mutation(internal.batch.control, { start: true });
  await t.mutation(internal.batch.advance, {});
  const first = (await t.run((ctx) => ctx.db.query("runs").first()))!;
  expect(first.brief).toContain(draft);
  await complete(first._id);
  await t.mutation(internal.batch.control, { start: false });
  const input = { ...build, route: first.route, profile: first.profile };
  expect((await t.query(api.workshop.cached, input)).id).toBe(first._id);
  await t.mutation(internal.batch.importSongs, {
    entries: [{ ...entry, draft: draft.replace("月", "星") }],
  });
  expect((await t.query(api.workshop.cached, input)).id).toBeFalsy();
  const id = await t.mutation(api.workshop.start, { ...input, expected: null });
  expect((await t.run((ctx) => ctx.db.get("runs", id)))?.brief).toContain(
    "星に電話",
  );
});

test("batch builds share lyrics across voices, resume and leave the open take alone", async () => {
  vi.stubEnv("LYRIC_BASE_URL", "http://localhost:9123/v1");
  vi.stubEnv("LYRIC_MODEL", "test-local");
  const { t, build, complete } = await setup();
  const { studio } = build;
  const original = await t.mutation(api.workshop.start, {
    ...build,
    expected: null,
  });
  await complete(original);
  const entries = [
    { rank: 3, title: "one", artist: "test", review: "needs_listen", studio },
  ];
  await t.mutation(internal.batch.importSongs, { entries });
  await t.mutation(internal.batch.control, { start: true });
  const step = () => t.mutation(internal.batch.advance, {});
  await step();
  const latest = () =>
    t.run((ctx) => ctx.db.query("runs").order("desc").first());
  const first = (await latest())!;
  expect(first.kind).toBe("batch");
  expect(first.route.provider).toBe("local-model");
  expect(first.role).toBe("producer");
  const same = {
    ...build,
    profile: first.profile,
    route: first.route,
    singer: first.singer,
  };
  expect((await t.query(api.workshop.cached, same)).pending).toBe(true);
  await expect(
    t.mutation(api.workshop.start, { ...same, expected: original }),
  ).rejects.toThrow("already building");
  await step();
  expect((await latest())?._id).toBe(first._id);
  await complete(first._id);
  await t.mutation(internal.batch.control, { start: false });
  await step();
  expect((await latest())?._id).toBe(first._id);
  await t.mutation(internal.batch.importSongs, { entries });
  await t.mutation(internal.batch.control, { start: true });
  await step();
  const voice = (await latest())!;
  expect(voice.singer).not.toBe(first.singer);
  expect(voice.groups).toEqual(groups);
  expect(voice.role).toBe("singer");
  expect((await t.query(api.batch.index, {})).songs[0].completed).toBe(1);
  expect((await t.query(api.workshop.current, { studio })).take?.id).toBe(
    original,
  );
  expect(
    (
      await t.query(api.workshop.cached, {
        ...build,
        profile: first.profile,
        route: first.route,
        singer: first.singer,
      })
    ).id,
  ).toBe(first._id);
  await t.mutation(api.workshop.open, {
    studio,
    expected: original,
    id: first._id,
  });
  expect((await t.query(api.workshop.current, { studio })).latest?.id).toBe(
    first._id,
  );
});

test("a failed first voice skips only that profile and resumes with the next", async () => {
  vi.stubEnv("LYRIC_BASE_URL", "http://localhost:9123/v1");
  vi.stubEnv("LYRIC_MODEL", "test-local");
  const { t, build } = await setup();
  await t.mutation(internal.batch.importSongs, {
    entries: [
      {
        rank: 3,
        title: "one",
        artist: "test",
        review: "verified",
        studio: build.studio,
      },
    ],
  });
  await t.mutation(internal.batch.control, { start: true });
  await t.mutation(internal.batch.advance, {});
  const first = (await t.run((ctx) => ctx.db.query("runs").first()))!;
  for (const step of [0, 1])
    await t.mutation(internal.workshop.finish, {
      id: first._id,
      step,
      error: "no fit",
    });
  await t.mutation(internal.batch.advance, {});
  expect((await t.query(api.batch.index, {})).songs[0]).toMatchObject({
    failed: 8,
    completed: 0,
  });
  const next = (await t.run((ctx) =>
    ctx.db.query("runs").order("desc").first(),
  ))!;
  expect(next.profile).not.toBe(first.profile);
  expect(next.role).toBe("producer");
});

test("profiles steer the whole team and yield six different rehearsals", () => {
  const outputs = new Set();
  for (const p of profiles) {
    for (const role of [
      "producer",
      "literal",
      "keigo",
      "phonetic",
      "editor",
    ] as const)
      expect(instruction(role, p.id)).toContain(p.direction);
    outputs.add(JSON.stringify(fixture("literal", groups, p.id)));
  }
  expect(outputs.size).toBe(6);
});

test("repair turns use a kana-only line for both display and singing", () => {
  const target = groupLines(["rain"], [5], []);
  target[0].feedback = "Use basic katakana";
  parseTurn(
    "literal",
    JSON.stringify({ lines: [{ id: 1, ja: "アメガフル", en: "It rains." }] }),
    target,
  );
  expect(target[0].choices[0].reading).toBe("アメガフル");
  expect(() =>
    parseTurn(
      "literal",
      JSON.stringify({ lines: [{ id: 1, ja: "AME", en: "rain" }] }),
      target,
    ),
  ).toThrow();
});

test("one build per exact input, independent of retries and failed regeneration", async () => {
  const { t, build, complete } = await setup();
  const start = () =>
    t.mutation(api.workshop.start, { ...build, expected: null });
  const [a, b] = await Promise.all([start(), start()]);
  expect(a).toBe(b);
  await complete(a);
  expect((await t.query(api.workshop.cached, build)).id).toBe(a);
  expect(
    await t.mutation(api.workshop.start, {
      ...build,
      sources: [" Call the moon "],
      expected: a,
    }),
  ).toBe(a);
  for (const other of [
    { sources: ["different"] },
    { profile: "keigo" as const },
    { route: { provider: "local-model" as const, model: "local" } },
  ]) {
    expect(
      (await t.query(api.workshop.cached, { ...build, ...other })).id,
    ).toBeNull();
  }
  const again = await t.mutation(api.workshop.start, {
    ...build,
    expected: a,
    force: true,
  });
  expect(again).not.toBe(a);
  for (const step of [0, 1])
    await t.mutation(internal.workshop.finish, {
      id: again,
      step,
      error: "timeout",
    });
  expect((await t.query(api.workshop.cached, build)).id).toBe(a);
  expect(
    (await t.query(api.workshop.current, { studio: build.studio }))?.take?.id,
  ).toBe(a);
});

const knobs = {
  brightness: 65,
  body: 42,
  expression: 70,
  vibrato: 40,
  tuning: 80,
  reverb: 18,
};

test("a named singer is available across songs and validates its controls", async () => {
  const { t, install, build } = await setup();
  const preset = { name: "Moonlight", singer: 3003 as const, knobs };
  await t.mutation(api.workshop.saveSinger, preset);
  await install("two");
  const other = (await t.query(api.studio.catalog, {})).find(
    (s) => s.id !== build.studio,
  )!;
  const room = await t.query(api.workshop.current, { studio: other.id });
  expect(room.customSingers).toContainEqual(preset);
  expect(room.presets).toHaveLength(6);
  await expect(
    t.mutation(api.workshop.saveSinger, { ...preset, name: "  " }),
  ).rejects.toThrow(/name/);
  await expect(t.mutation(api.workshop.saveSinger, preset)).rejects.toThrow(
    /already/,
  );
  for (const tuning of [-1, 101, Number.NaN, 20.2]) {
    await expect(
      t.mutation(api.workshop.saveSinger, {
        ...preset,
        name: "Invalid",
        knobs: { ...knobs, tuning },
      }),
    ).rejects.toThrow(/0.*100/);
  }
});

test("voice changes render from the same words, never from stale audio", async () => {
  const { t, build, complete } = await setup();
  const { studio } = build;
  const base = await t.mutation(api.workshop.start, {
    ...build,
    expected: null,
  });
  await complete(base);
  const sing = (base: Id<"runs">, settings: typeof knobs) =>
    t.mutation(api.workshop.perform, {
      studio,
      expected: base,
      base,
      singer: 6000,
      knobs: settings,
    });
  await expect(sing(base, { ...knobs, body: -1 })).rejects.toThrow(/0.*100/);
  const id = await sing(base, knobs);
  expect(id).not.toBe(base);
  const claim = await t.mutation(internal.workshop.claim, { id, step: 0 });
  expect(claim?.run).toMatchObject({ role: "singer", knobs, groups });
  expect(claim?.cache).toBeNull();
  const file = await t.run((ctx) => ctx.storage.store(new Blob(["tuned"])));
  await t.mutation(internal.workshop.finish, { id, step: 0, file });
  expect((await t.query(api.workshop.current, { studio })).take?.knobs).toEqual(
    knobs,
  );
  expect(await sing(id, knobs)).toBe(id);
  const changed = await sing(id, { ...knobs, vibrato: 0 });
  expect(changed).not.toBe(id);
  expect(
    (await t.mutation(internal.workshop.claim, { id: changed, step: 0 }))
      ?.cache,
  ).toBeNull();
  const next = await t.run((ctx) => ctx.storage.store(new Blob(["straight"])));
  await t.mutation(internal.workshop.finish, {
    id: changed,
    step: 0,
    file: next,
  });
  expect(await sing(changed, knobs)).toBe(id);
  expect((await t.query(api.workshop.cached, build)).id).toBe(base);
});

test("singing an older mix again keeps its lyrics but not its vocal sound", async () => {
  const { t, build, complete } = await setup();
  const { studio } = build;
  const base = await t.mutation(api.workshop.start, {
    ...build,
    expected: null,
  });
  await complete(base);
  await t.run((ctx) =>
    ctx.db.patch("runs", base, { cacheKey: "old-mix", mixVersion: undefined }),
  );
  const id = await t.mutation(api.workshop.perform, {
    studio,
    base,
    expected: base,
    singer: 6000,
  });
  expect(id).not.toBe(base);
  const claim = await t.mutation(internal.workshop.claim, { id, step: 0 });
  expect(claim?.run.role).toBe("singer");
  expect(claim?.run.groups).toEqual(groups);
  expect(claim?.cache).toBeNull();
  expect((await t.query(api.workshop.current, { studio })).take?.id).toBe(base);
});

test("a singer swap keeps lyrics, skips writers and separates the audio cache", async () => {
  const { t, build, complete } = await setup();
  const { studio } = build;
  const original = await t.mutation(api.workshop.start, {
    ...build,
    expected: null,
  });
  await complete(original);
  expect((await t.query(api.workshop.current, { studio })).take?.singer).toBe(
    6000,
  );
  const other = { ...build, singer: 3003 as const };
  expect(await t.query(api.workshop.cached, other)).toMatchObject({
    id: null,
    voiceOnly: true,
  });
  const id = await t.mutation(api.workshop.start, {
    ...other,
    expected: original,
  });
  const claim = await t.mutation(internal.workshop.claim, { id, step: 0 });
  expect(claim?.run.role).toBe("singer");
  expect(claim?.run.groups).toEqual(groups);
  expect(claim?.cache).toBeNull();
  const file = await t.run((ctx) =>
    ctx.storage.store(new Blob(["other voice"])),
  );
  await t.mutation(internal.workshop.finish, { id, step: 0, file });
  expect((await t.query(api.workshop.cached, build)).id).toBe(original);
  expect((await t.query(api.workshop.cached, other)).id).toBe(id);
  const history = await t.query(api.workshop.history, {
    studio,
    paginationOpts: { numItems: 5, cursor: null },
  });
  expect(history.page.map((h) => h.singer)).toEqual([3003, 6000]);
  const edit = await t.mutation(api.workshop.start, {
    ...other,
    expected: id,
    focus: 0,
    choice: 0,
  });
  const next = await t.mutation(internal.workshop.claim, { id: edit, step: 0 });
  expect(next?.run.singer).toBe(3003);
  expect(next?.cache).toBe(id + "-0");
});

test("a voice-only request cannot fall back to rewriting changed input", async () => {
  const { t, build, complete } = await setup();
  const first = await t.mutation(api.workshop.start, {
    ...build,
    expected: null,
  });
  await complete(first);
  await expect(
    t.mutation(api.workshop.start, {
      ...build,
      expected: first,
      singer: 3002,
      voiceOnly: true,
      sources: ["Changed after preview"],
    }),
  ).rejects.toThrow("Lyrics changed");
});

test("a different voice can sing even when all lyrics are locked", async () => {
  const { t, build, complete } = await setup();
  const original = await t.mutation(api.workshop.start, {
    ...build,
    expected: null,
  });
  await complete(original);
  await t.mutation(api.workshop.lock, {
    studio: build.studio,
    expected: original,
    focus: 0,
    locked: true,
  });
  const id = await t.mutation(api.workshop.start, {
    ...build,
    singer: 3013,
    expected: original,
    lockVersion: 1,
  });
  const claim = await t.mutation(internal.workshop.claim, { id, step: 0 });
  expect(claim?.run.groups[0].locked).toBe(true);
  expect(claim?.cache).toBeNull();
  expect(claim?.run.role).toBe("singer");
});

test("locking a phrase does not retroactively change a saved build", async () => {
  const { t, build, complete } = await setup();
  const first = await t.mutation(api.workshop.start, {
    ...build,
    expected: null,
  });
  await complete(first);
  const { studio } = build;
  await t.mutation(api.workshop.lock, {
    studio,
    expected: first,
    focus: 0,
    locked: true,
  });
  expect(
    (await t.query(api.workshop.current, { studio })).take?.groups[0].locked,
  ).toBe(true);
  expect((await t.query(api.workshop.cached, build)).id).toBeNull();
  const saved = await t.run((ctx) => ctx.db.get("runs", first));
  expect(saved?.groups[0].locked).toBe(false);
});

test("a replacement pack with the same title cannot inherit an unrelated legacy vocal", async () => {
  const { t, build } = await setup();
  const old = await t.run(async (ctx) => {
    await ctx.db.patch("studios", build.studio, { edition: undefined });
    return (await ctx.db.get("studios", build.studio))!;
  });
  const guide = await t.run((ctx) =>
    ctx.storage.store(new Blob(["different recording"])),
  );
  await t.mutation(internal.studio.install, {
    legacy: true,
    guide,
    root: old.root,
    song: old.song,
    edition: "second",
  });
  expect(await t.query(api.studio.catalog, {})).toHaveLength(2);
});

test("storage import upgrades one edition without exposing or duplicating its sources", async () => {
  const { t, build, complete } = await setup();
  const { studio } = build;
  const base = await t.mutation(api.workshop.start, {
    ...build,
    expected: null,
  });
  await complete(base);
  const old = await t.run((ctx) => ctx.db.get("studios", studio));
  const store = (text: string) =>
    t.run((ctx) => ctx.storage.store(new Blob([text])));
  async function upgrade() {
    const assets = {
      score: await store("score"),
      backing: await store("backing"),
    };
    const guide = await store("guide");
    expect(
      await t.mutation(internal.studio.install, {
        root: old!.root,
        edition: "one",
        song: old!.song,
        guide,
        assets,
      }),
    ).toBe(studio);
    return assets;
  }
  const first = await upgrade();
  const duplicate = await upgrade();
  const row = await t.run((ctx) => ctx.db.get("studios", studio));
  expect(row).toMatchObject({ assets: first, take: base, guide: old!.guide });
  expect(
    await t.run((ctx) => ctx.db.system.get("_storage", duplicate.backing)),
  ).toBeNull();
  expect(
    await t.run((ctx) => ctx.db.system.get("_storage", duplicate.score)),
  ).toBeNull();
  expect(await t.query(api.studio.current, { studio })).not.toHaveProperty(
    "assets",
  );
  const job = await t.mutation(api.workshop.perform, {
    studio,
    expected: base,
    base,
    singer: 3003,
  });
  const claimed = await t.mutation(internal.workshop.claim, {
    id: job,
    step: 0,
  });
  expect(claimed?.assets).toEqual(first);
  await t.run((ctx) => ctx.storage.delete(first.backing));
  const repaired = await upgrade();
  expect((await t.run((ctx) => ctx.db.get("studios", studio)))?.assets).toEqual(
    { score: first.score, backing: repaired.backing },
  );
});

test("a missing stored backing fails without replacing the last good take", async () => {
  const { t, build, complete } = await setup();
  const { studio } = build;
  const base = await t.mutation(api.workshop.start, {
    ...build,
    expected: null,
  });
  await complete(base);
  await t.run(async (ctx) => {
    const score = await ctx.storage.store(new Blob(["score"]));
    const backing = await ctx.storage.store(new Blob(["backing"]));
    await ctx.db.patch("studios", studio, { assets: { score, backing } });
    await ctx.storage.delete(backing);
  });
  const id = await t.mutation(api.workshop.perform, {
    studio,
    base,
    expected: base,
    singer: 3003,
  });
  for (const step of [0, 1]) await t.action(internal.agents.run, { id, step });
  const room = await t.query(api.workshop.current, { studio });
  expect(room.latest?.status).toBe("failed");
  expect(room.latest?.trace.at(-1)?.detail).toMatch(/stored backing/);
  expect(room.take?.id).toBe(base);
});

test("a cold edit gets the matching dry stem and readings; stale results are discarded", async () => {
  const { t, build } = await setup();
  const { studio } = build;
  const store = (text: string) =>
    t.run((ctx) => ctx.storage.store(new Blob([text])));
  const assets = {
    score: await store("score"),
    backing: await store("backing"),
  };
  await t.run((ctx) => ctx.db.patch("studios", studio, { assets }));
  const id = await t.mutation(api.workshop.start, { ...build, expected: null });
  await t.mutation(internal.workshop.claim, { id, step: 0 });
  await t.mutation(internal.workshop.finish, {
    id,
    step: 0,
    result: {
      groups,
      next: "singer",
      detail: "fitted",
      repair: 0,
      brief: "comic",
    },
  });
  await t.mutation(internal.workshop.claim, { id, step: 1 });
  const file = await store("mix"),
    vocal = await store("stem");
  await t.mutation(internal.workshop.finish, { id, step: 1, file, vocal });
  const stale = await store("late stem");
  await t.mutation(internal.workshop.finish, {
    id,
    step: 1,
    file: await store("late mix"),
    vocal: stale,
  });
  expect(await t.run((ctx) => ctx.db.system.get("_storage", stale))).toBeNull();
  expect(
    await t.run((ctx) => ctx.db.system.get("_storage", vocal)),
  ).not.toBeNull();
  const edit = await t.mutation(api.workshop.start, {
    ...build,
    expected: id,
    focus: 0,
    choice: 0,
  });
  const branch = await t.mutation(internal.workshop.claim, {
    id: edit,
    step: 0,
  });
  expect(branch?.stem).toEqual({ file: vocal, readings: ["カエルカエル"] });
  expect(branch?.cache).toBeNull();
  expect(await t.query(api.workshop.current, { studio })).not.toHaveProperty(
    "take.vocal",
  );
});

test("older mixes remain playable and editable; install is idempotent, scoped by song", async () => {
  const { t, build, install, complete } = await setup();
  let expected: Id<"runs"> | null = null;
  const ids: Id<"runs">[] = [];
  for (let i = 0; i < 8; i++) {
    const id: Id<"runs"> = await t.mutation(api.workshop.start, {
      ...build,
      expected,
      force: true,
    });
    await complete(id);
    ids.push(id);
    expected = id;
  }
  await install("one");
  await install("two");
  const catalog = await t.query(api.studio.catalog, {});
  expect(catalog).toHaveLength(2);
  const other = catalog.find((c) => c.id !== build.studio)!.id;
  expect(
    (await t.query(api.workshop.cached, { ...build, studio: other })).id,
  ).toBeNull();
  await expect(
    t.mutation(api.workshop.open, {
      studio: other,
      expected: null,
      id: ids[0],
    }),
  ).rejects.toThrow();
  const { studio } = build;
  const history = await t.query(api.workshop.history, {
    studio,
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(history.page.map((h) => h.id)).toEqual([...ids].reverse());
  expect(history.page[0].parent).toBe(ids[6]);
  expect(history.page.every((h) => h.playable)).toBe(true);
  expect((await t.query(api.workshop.cached, build)).id).toBe(ids[7]);
  await t.mutation(api.workshop.open, { studio, expected, id: ids[0] });
  const room = await t.query(api.workshop.current, { studio });
  expect(room?.take?.id).toBe(ids[0]);
  expect(room?.take?.url).toBeTruthy();
  const branch = await t.mutation(api.workshop.start, {
    ...build,
    expected: ids[0],
    lockVersion: room!.lockVersion,
    focus: 0,
  });
  const claim = await t.mutation(internal.workshop.claim, {
    id: branch,
    step: 0,
  });
  expect(claim?.run.parent).toBe(ids[0]);
  expect(claim?.cache).toBe(ids[0] + "-1");
  expect((await t.query(api.workshop.cached, build)).id).toBe(ids[7]);
});
