import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { draftChoruses } from "./choruses.mjs";

const song = {
  rank: 5,
  title: "Work",
  artist: "Rihanna",
  idea: "Overtime",
  japanese: "残業 残業 残業",
};
const lines = [
  { ja: "残業 残業 残業", en: "Overtime again" },
  { ja: "時計も泣いた", en: "Even the clock cried" },
  { ja: "帰る時間だ", en: "Time to go home" },
  { ja: "家は会社だ", en: "The office is home" },
];
function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), "choruses-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("draft without MIDI, skip reserved songs before writing and resume by premise", async (t) => {
  const dir = folder(t);
  const songs = [
    { ...song, rank: 2 },
    { ...song, rank: 6, title: "Bad Ramen" },
    song,
  ];
  const written = [];
  const write = async (s) => {
    written.push(s.rank);
    return lines;
  };
  await draftChoruses(songs, dir, write);
  await draftChoruses(songs, dir, write);
  assert.deepEqual(written, [5]);
  assert.deepEqual(readdirSync(dir), ["005.json"]);
  assert.deepEqual(
    JSON.parse(readFileSync(join(dir, "005.json"))).lines,
    lines,
  );
  await draftChoruses(
    [{ ...song, idea: "The clock is on strike" }],
    dir,
    write,
  );
  assert.deepEqual(written, [5, 5]);
});

test("invalid output blocks the music phase without losing other drafts", async (t) => {
  const dir = folder(t);
  const songs = [song, { ...song, rank: 7, title: "Other" }];
  await assert.rejects(
    draftChoruses(songs, dir, async (s) =>
      s.rank === 5 ? lines.map((l) => ({ ...l, ja: "not Japanese" })) : lines,
    ),
    /005/,
  );
  assert.deepEqual(readdirSync(dir), ["007.json"]);
});

test("shortlist spans ten sets of five distinct, non-reserved songs and three registers", async () => {
  const { sets, voices } = await import("./shortlist.mjs");
  const songs = sets.flatMap((set) => set.songs);
  assert.equal(sets.length, 10);
  assert.ok(sets.every((set) => set.songs.length === 5));
  assert.equal(new Set(songs.map((s) => s.rank)).size, 50);
  assert.equal(new Set(songs.map((s) => s.title)).size, 50);
  for (const song of songs) {
    assert.notEqual(song.rank, 2);
    assert.doesNotMatch(song.title, /^bad (romance|ramen)$/i);
    assert.ok(song.idea.trim());
  }
  assert.deepEqual(
    voices.map((v) => v.id),
    [6000, 3003, 3013],
  );
});

test("static review escapes model and catalogue text and does not include private inputs", async () => {
  const { reviewPage } = await import("./shortlist.mjs");
  const page = reviewPage(
    [
      {
        name: "Opening",
        songs: [
          {
            ...song,
            title: "<b>Title</b>",
            privatePath: "private.wav",
            lines: [{ ja: "寿司", en: "</p><script>oops()</script>" }],
          },
        ],
      },
    ],
    [],
  );
  assert.match(page, /&lt;b&gt;Title/);
  assert.match(page, /&lt;script&gt;oops/);
  assert.doesNotMatch(page, /<script>oops|private\.wav/);
});

test("listening only includes matching private pilots and verified arrangements", async () => {
  const { eligible } = await import("./profiles.mjs");
  const row = { ...song, status: "ready", review: "needs_listen" };
  assert.ok(eligible(song, row));
  for (const overrides of [
    { rank: 3 },
    { artist: "Other" },
    { title: "Other" },
    { review: "held" },
    { status: "held" },
  ]) {
    assert.ok(!eligible(song, { ...row, ...overrides }));
  }
  const other = { ...song, rank: 499 };
  assert.ok(!eligible(other, { ...row, rank: 499 }));
  assert.ok(eligible(other, { ...row, rank: 499, review: "verified" }));
  assert.ok(!eligible(song, undefined));
});

test("a profile expands chorus repeats and rejects missing or unsafe lines", async () => {
  const { phrases, expand } = await import("./profiles.mjs");
  const line = { ja: "家賃", en: "Rent", notes: [{}, {}, {}] };
  const groups = phrases([line, line, { ...line, notes: [{}, {}] }]);
  assert.deepEqual(
    groups.map((g) => g.indices),
    [[0, 1], [2]],
  );
  const draft = [
    { ja: "ハンコ", en: "Seal" },
    { ja: "クレ", en: "Give it here" },
  ];
  assert.deepEqual(expand(groups, draft), [draft[0], draft[0], draft[1]]);
  assert.throws(() => expand(groups, draft.slice(1)));
  assert.throws(() => expand(groups, [draft[0], { ja: "AB", en: "Invalid" }]));
  assert.throws(() => expand(groups, [draft[0], { ja: "クレ", en: "" }]));
});
