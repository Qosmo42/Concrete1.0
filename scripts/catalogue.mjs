import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { savedDraft } from "./choruses.mjs";

const root = process.cwd();
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
function run(name, args) {
  return JSON.parse(
    execFileSync("convex", ["run", name, JSON.stringify(args)], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    }),
  );
}

function install(row) {
  const path = `songs/${row.folder}`;
  const data = read(`${path}/score.json`);
  if (
    data.title !== row.title ||
    data.artist !== row.artist ||
    data.lines.some((line) => !(line.source ?? line.en)?.trim())
  )
    throw new Error("Check title, artist and English phrases");
  // Keep the existing hand-prepared edition and its builds when it matches.
  const slug = "call-me-maybe";
  const pack = `tmp/catalog/${slug}`;
  if (
    row.rank === 3 &&
    existsSync(`${pack}/score.json`) &&
    JSON.stringify(read(`${pack}/score.json`).lines) ===
      JSON.stringify(data.lines) &&
    readFileSync(`${pack}/backing.wav`).equals(
      readFileSync(`${path}/backing.wav`),
    )
  )
    return run("singer:prepare", { root, slug });
  return run("singer:prepare", { root, revision: row.folder });
}

function importSongs() {
  const rows = read("songs/index.json");
  const candidates = read("bakaraoke-500.json");
  const inputs = new Map(rows.map((row) => [row.rank, row]));
  let failures = 0;
  const entries = candidates.map((song) => {
    const { rank, title, artist } = song;
    const entry = { rank, title, artist };
    if (rank === 2 || /^(bad romance|bad ramen)$/i.test(title.trim()))
      return { ...entry, review: "reserved" };
    entry.draft = savedDraft(song, "songs/lyrics")
      ?.map((l) => l.ja)
      .join("\n");
    const row = inputs.get(rank);
    if (!row || row.title !== title || row.artist !== artist)
      return { ...entry, review: "needs_review" };
    if (row.status === "held") {
      const number = String(rank).padStart(3, "0");
      const present =
        existsSync(`songs/midi/${number}.mid`) ||
        existsSync(`songs/inputs/${number}`);
      return { ...entry, review: present ? "held" : "missing_midi" };
    }
    const review = row.review ?? row.status;
    if (
      row.status !== "ready" ||
      !(
        review === "verified" ||
        (review === "needs_listen" && [1, 3, 4, 5, 15].includes(rank))
      )
    )
      return { ...entry, review };
    try {
      return { ...entry, review, studio: install(row) };
    } catch (error) {
      failures++;
      console.error(`#${rank} ${title}: ${error.message.split("\n")[0]}`);
      return { ...entry, review: "import_failed" };
    }
  });
  console.log(
    `${run("batch:importSongs", { entries })} songs indexed; ${entries.filter((e) => e.studio).length} arranged.`,
  );
  if (failures) process.exitCode = 1;
}

function status() {
  const candidates = read("bakaraoke-500.json").filter(
    (song) =>
      song.rank !== 2 && !/^(bad romance|bad ramen)$/i.test(song.title.trim()),
  );
  const drafts = candidates.filter((song) => savedDraft(song, "songs/lyrics"));
  console.log(
    `${drafts.length}/${candidates.length} local chorus drafts ready`,
  );
  const { songs, total } = run("batch:index", {});
  const eligible = songs.filter((s) => s.studio);
  const count = (key) => eligible.reduce((n, s) => n + s[key], 0);
  console.log(
    `${songs.length} indexed, ${eligible.length} arranged, ${songs.filter((s) => s.review === "reserved").length} reserved, ${songs.filter((s) => s.review === "missing_midi").length} missing MIDI`,
  );
  console.log(
    `${songs.filter((s) => s.draft).length} imported drafts · ${count("completed")}/${eligible.length * total} mixes ready, ${count("failed")} failed or skipped`,
  );
  for (const row of eligible)
    console.log(
      `#${row.rank} ${row.phase} ${row.completed}/${total} · ${row.failed} failed or skipped · ${row.review}`,
    );
}

switch (process.argv[2]) {
  case "import":
    importSongs();
    break;
  case "pause":
  case "start":
    console.log(run("batch:control", { start: process.argv[2] === "start" }));
    break;
  case "status":
    status();
    break;
  default:
    throw new Error("Expected import, start, pause or status");
}
