import test from "node:test";
import assert from "node:assert/strict";
import { approve, checkTrack, queueConfig } from "./release.mjs";
import { writeLyrics, renderAudio } from "./queue-worker.mjs";

const row = {
  rank: 1,
  folder: "001-song/0000000000000000",
  review: "verified",
};
const clearance = { folder: row.folder, cleared: true, digest: "a".repeat(64) };
const track = {
  variants: ["literal", "keigo", "phonetic"].map((id) => ({
    id,
    lines: [{ start: 0, end: 1, ja: id, en: id }],
    mixes: { 6000: "a", 3003: "b", 3013: "c" },
  })),
};

test("each walkthrough path resolves one exact song, style and singer", async () => {
  const { songPages } = await import("../apps/web/src/songPaths.ts");
  const songs = ["Umbrella", "Call Me Maybe", "APT."].map((title) => ({
    ...track,
    title,
  }));
  const voices = [
    { id: 6000, name: "Namine Ritsu" },
    { id: 3003, name: "Zundamon" },
    { id: 3013, name: "Aoyama Ryusei" },
  ];
  const pages = songPages(songs, voices);
  assert.equal(pages.size, 3 * (1 + 3 + 9));
  assert.deepEqual(pages.get("/songs/call-me-maybe"), { song: songs[1] });
  assert.deepEqual(pages.get("/songs/apt/phonetic"), {
    song: songs[2],
    version: track.variants[2],
  });
  assert.deepEqual(pages.get("/songs/umbrella/keigo/zundamon"), {
    song: songs[0],
    version: track.variants[1],
    voice: voices[1],
  });
  assert.ok(pages.has("/songs/umbrella/literal/aoyama-ryusei"));
  for (const bad of [
    "/songs/unknown",
    "/songs/apt/prepared",
    "/songs/umbrella/keigo/wrong",
    "/songs/apt/keigo/zundamon/extra",
  ])
    assert.ok(!pages.has(bad));
  assert.throws(
    () => songPages([...songs, { ...track, title: "APT" }], voices),
    /Duplicate/,
  );
});

test("release requires explicit verified and unchanged revisions", () => {
  assert.doesNotThrow(() =>
    approve([row], [clearance], new Map([[row.folder, clearance.digest]])),
  );
  for (const [rows, entries] of [
    [[], []],
    [[row], []],
    [[row], [clearance, clearance]],
    [[row], [{ ...clearance, cleared: false }]],
    [[{ ...row, review: "needs_listen" }], [clearance]],
    [[row], [{ ...clearance, digest: "changed" }]],
  ]) {
    assert.throws(() =>
      approve(rows, entries, new Map([[row.folder, clearance.digest]])),
    );
  }
});

test("release enforces three public styles, timed captions and all three singers", () => {
  checkTrack(track);
  for (const change of [
    (t) => t.variants.pop(),
    (t) => t.variants.push({ ...t.variants[0], id: "prepared" }),
    (t) => (t.variants[0].id = "anime"),
    (t) => (t.variants[2].lines[0].end = 0),
    (t) => delete t.variants[0].mixes[3013],
  ]) {
    const t = structuredClone(track);
    change(t);
    assert.throws(() => checkTrack(t));
  }
});

test("a public release never falls back to loopback or an unverified queue", () => {
  assert.equal(queueConfig({}), undefined);
  assert.throws(() =>
    queueConfig({
      QUEUE_URL: "http://127.0.0.1:9131",
      TURNSTILE_SITE_KEY: "local",
    }),
  );
  assert.throws(() =>
    queueConfig({ QUEUE_URL: "https://example.convex.cloud" }),
  );
  const config = queueConfig({
    QUEUE_URL: "https://example.convex.cloud",
    TURNSTILE_SITE_KEY: "0x4AAAAAAAexamplePublic",
    TURNSTILE_SECRET_KEY: "private",
    DAYTONA_API_KEY: "private",
    WORKER_SECRET: "not-for-browser",
  });
  assert.deepEqual(config, {
    url: "https://example.convex.cloud",
    siteKey: "0x4AAAAAAAexamplePublic",
  });
});

test("unarranged requests produce untimed writing only; audio rejects missing or replaced packs", async () => {
  const job = {
    title: "Airport",
    artist: "Air",
    style: "literal",
    idea: "Coffee",
    singer: 6000,
  };
  const lines = ["猫", "いぬ", "ゾウ", "タコ"].map((ja) => ({
    ja,
    en: "Animals",
  }));
  assert.deepEqual(await writeLyrics(job, undefined, async () => lines), {
    lines,
  });
  assert.throws(() => renderAudio({ ...job, lines }, undefined), /approved/);
  assert.throws(
    () => renderAudio({ ...job, lines, revision: "a" }, { revision: "b" }),
    /approved/,
  );
});
