import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { parseEnv } from "node:util";
import { songPages } from "../apps/web/src/songPaths.ts";
import { bundlePlayer } from "../apps/web/build-listening.mjs";
import { profiles } from "../apps/backend/convex/profiles.ts";
import { arrangements } from "./profiles.mjs";
import { render } from "./listen.mjs";
import { voices, voiceSamples, sets } from "./shortlist.mjs";
import { packInfo } from "./queue-worker.mjs";

const styles = ["literal", "keigo", "phonetic"];
const sha = (data) => createHash("sha256").update(data).digest("hex");
const approvedFile = "songs/release.json";

export function queueConfig({ QUEUE_URL: url, TURNSTILE_SITE_KEY: siteKey }) {
  if (!url && !siteKey) return undefined;
  if (
    !/^https:\/\/[a-z0-9-]+\.convex\.cloud$/.test(url) ||
    !/^[A-Za-z0-9_-]{10,100}$/.test(siteKey ?? "") ||
    /^([123])x0{8}/.test(siteKey)
  )
    throw Error("Set QUEUE_URL and a production TURNSTILE_SITE_KEY together");
  return { url, siteKey };
}

export function approve(rows, entries, digests) {
  if (
    !Array.isArray(entries) ||
    !entries.length ||
    entries.length > 50 ||
    new Set(entries.map((e) => e.folder)).size !== entries.length
  )
    throw Error("Expected 1–50 distinct cleared revisions");
  for (const entry of entries) {
    const row = rows.find((r) => r.folder === entry.folder);
    if (
      !row ||
      row.review !== "verified" ||
      entry.cleared !== true ||
      !entry.digest ||
      entry.digest !== digests.get(row.folder)
    )
      throw Error("Missing, changed or uncleared release revision");
  }
}

export function checkTrack(track) {
  if (track.variants.length !== styles.length)
    throw Error("Expected three styles");
  for (const id of styles) {
    const v = track.variants.find((item) => item.id === id);
    if (
      !v?.lines.length ||
      Object.keys(v.mixes).length !== 3 ||
      voices.some((s) => !v.mixes[s.id])
    )
      throw Error("Incomplete style or voice");
    let end = 0;
    for (const l of v.lines) {
      if (
        !l.ja ||
        !l.en ||
        !Number.isFinite(l.end) ||
        !(l.start >= end && l.end > l.start)
      )
        throw Error("Invalid timed lyric");
      end = l.end;
    }
  }
}

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bakaraoke · Good music. Terrible translations.</title>
<link rel="icon" href="/mic.svg"><link rel="stylesheet" href="/player.css">
<style>body{max-width:74rem;margin:auto;padding:0 clamp(1rem,4vw,2.5rem) 3rem}.mix,.sample{display:none}</style></head>
<body><div id="player"><p id="count" role="status">Loading music…</p><div id="controls"></div></div>
<script type="module" src="/listen.js"></script></body></html>`;

function writePages(site, tracks, voices, queue, existing) {
  const paths = ["/songs", ...songPages(tracks, voices).keys()];
  if (queue) paths.push("/request", "/library");
  if (existing + paths.length > 20000) throw Error("Pages file limit exceeded");
  for (const path of paths) {
    const target = join(site, path.slice(1) + ".html");
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, html, { flag: "wx" });
  }
}

// VOICEVOX does not emit identical bytes on every run. Review the exact
// samples we ship. Changing the renderer, singer list or model starts a new set.
function releaseSamples() {
  const hash = createHash("sha256").update(JSON.stringify(voices));
  for (const file of [
    "workers/audio/preview.py",
    "workers/audio/render.py",
    "tmp/voicevox/s0.vvm",
  ])
    hash.update(readFileSync(file));
  const cache = join(
    "tmp/listening-cache",
    "samples-" + hash.digest("hex") + ".json",
  );
  if (!existsSync(cache))
    writeFileSync(cache, JSON.stringify(voiceSamples().map((s) => s.mp3)), {
      flag: "wx",
    });
  const data = JSON.parse(readFileSync(cache, "utf8"));
  return voices.map((voice, i) => ({ ...voice, mp3: data[i] }));
}

export async function build(local) {
  const queue = local
    ? { url: "http://127.0.0.1:9131" }
    : queueConfig({
        ...(existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {}),
        ...process.env,
      });
  const rows = arrangements();
  if (!local && !existsSync(approvedFile))
    throw Error(
      "No release approval. Review locally first. Do not publish private pilots.",
    );
  const entries = local ? [] : JSON.parse(readFileSync(approvedFile, "utf8"));
  const selected = local
    ? rows
    : rows.filter((r) => entries.some((e) => e.folder === r.folder));
  if (
    !selected.length ||
    new Set(selected.map((r) => r.rank)).size !== selected.length
  )
    throw Error("No playable songs or repeated ranks");
  mkdirSync("tmp/listening-cache", { recursive: true });
  const site = mkdtempSync(local ? "tmp/rehearsal-" : "tmp/pages-");
  try {
    const expected = new Set([
      "tracks.json",
      "mic.svg",
      "index.html",
      "listen.js",
      "player.css",
    ]);
    function asset(bytes) {
      const name = sha(bytes) + ".mp3";
      if (!bytes.length || expected.has(name))
        throw Error("Empty or repeated recording");
      expected.add(name);
      writeFileSync(join(site, name), bytes, { flag: "wx" });
      return name;
    }
    const samples = releaseSamples().map(({ mp3, ...v }) => ({
      ...v,
      sample: asset(Buffer.from(mp3, "base64")),
    }));
    const approvals = [];
    const tracks = selected.map((row) => {
      const { rank, title, artist, variants } = render(row, site, styles);
      const track = {
        rank,
        title,
        artist,
        variants: variants.map((variant) => {
          const mixes = {};
          for (const voice of voices) {
            const path = join(
              site,
              rank + "-" + variant.id + "-" + voice.id + ".mp3",
            );
            mixes[voice.id] = asset(readFileSync(path));
            rmSync(path);
          }
          return { ...variant, mixes };
        }),
      };
      checkTrack(track);
      const { revision } = packInfo(join("songs", row.folder));
      const digest = sha(JSON.stringify({ revision, track, samples }));
      approvals.push({ folder: row.folder, revision, digest, cleared: false });
      return track;
    });
    if (!local)
      approve(
        rows,
        entries,
        new Map(approvals.map((a) => [a.folder, a.digest])),
      );
    const catalogue = tracks.map(({ rank, title, artist }) => ({
      rank,
      title,
      artist,
      idea: "",
    }));
    if (local)
      for (const s of sets.flatMap((group) => group.songs)) {
        if (!catalogue.some((t) => t.rank === s.rank))
          catalogue.push({
            rank: s.rank,
            title: s.title,
            artist: s.artist,
            idea: "",
          });
      }
    const manifest = {
      tracks,
      catalogue,
      voices: samples,
      profiles: profiles.filter((p) => styles.includes(p.id)),
      queue,
    };
    writeFileSync(join(site, "tracks.json"), JSON.stringify(manifest));
    copyFileSync("apps/web/static/mic.svg", join(site, "mic.svg"));
    writeFileSync(join(site, "index.html"), html);
    await bundlePlayer(site, true);
    const files = readdirSync(site);
    if (
      files.length !== expected.size ||
      files.length > 20000 ||
      files.some(
        (file) =>
          !expected.has(file) ||
          statSync(join(site, file)).size > 25 * 1024 * 1024,
      )
    )
      throw Error("Unexpected release file or Pages limit exceeded");
    writePages(site, tracks, samples, queue, files.length);
    if (local) {
      writeFileSync(
        site + ".review.json",
        JSON.stringify(approvals, null, 2) + "\n",
      );
      console.log(
        "PRIVATE rehearsal. Review hashes outside web root:",
        site + ".review.json",
      );
      console.log(
        `pnpm --filter @bakaraoke/web exec vite preview ../../${site} --outDir . --host 127.0.0.1 --port 9130 --strictPort`,
      );
    } else {
      const destination = join("dist", site.split("/").at(-1));
      mkdirSync("dist", { recursive: true });
      renameSync(site, destination);
      console.log("Approved release:", destination);
      return destination;
    }
  } catch (error) {
    rmSync(site, { recursive: true, force: true });
    throw error;
  }
}

export function publishPages(site, env) {
  const project = env.PAGES_PROJECT;
  if (!/^[a-z0-9][a-z0-9-]{0,57}$/.test(project ?? ""))
    throw Error("Set PAGES_PROJECT to the approved Pages project");
  execFileSync(
    "pnpm",
    [
      "dlx",
      "wrangler@4.173.1",
      "pages",
      "deploy",
      site,
      "--project-name",
      project,
      "--branch",
      "master",
    ],
    { stdio: "inherit", env },
  );
}

if (import.meta.main) {
  const mode = process.argv[2];
  if (!["local", "build", "deploy"].includes(mode))
    throw Error("Expected local, build or deploy");
  const site = await build(mode === "local");
  if (mode === "deploy") publishPages(site, process.env);
}
