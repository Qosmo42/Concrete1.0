import { execFileSync } from "node:child_process";
import { bundlePlayer } from "../apps/web/build-listening.mjs";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { profiles } from "../apps/backend/convex/profiles.ts";
import { draftSets, reviewPage, voices, voiceSamples } from "./shortlist.mjs";
import { arrangements, phrases, fitted, profileFile } from "./profiles.mjs";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));

function mix(row, review, voice, readings, destination) {
  const pack = join("songs", row.folder);
  if (!readings && review.voice === "VOICEVOX:" + voice.credit) {
    copyFileSync(join(pack, "japanese.mp3"), destination);
    return;
  }
  // The library revision covers the score, backing, renderer and VOICEVOX model.
  const key = createHash("sha256")
    .update(JSON.stringify([row.folder, voice.id, readings]))
    .digest("hex");
  const cache = join("tmp/listening-cache", key + ".mp3");
  if (!existsSync(cache)) {
    const scratch = mkdtempSync("tmp/voice-");
    try {
      const args = [
        "workers/audio/render.py",
        pack,
        "--out",
        scratch,
        "--singer",
        String(voice.id),
      ];
      if (readings) args.push("--draft");
      execFileSync("tmp/voicevox/.venv/bin/python", args, {
        timeout: 120000,
        input: readings ? JSON.stringify(readings) : "",
      });
      renameSync(join(scratch, readings ? "draft.mp3" : "japanese.mp3"), cache);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
  copyFileSync(cache, destination);
}

export function translations(row, score, styles) {
  const groups = phrases(score.lines);
  const variants = [
    {
      id: "prepared",
      name: "Base lyrics",
      direction:
        "The Japanese parody written for this arrangement, before the six rewrites.",
      lines: score.lines,
    },
  ];
  for (const profile of profiles) {
    if (styles && !styles.includes(profile.id)) continue;
    if (!existsSync(profileFile(row, profile.id))) continue;
    const lines = fitted(row, groups, profile.id);
    if (
      variants.some((v) => v.lines.every((line, i) => line.ja === lines[i].ja))
    )
      throw Error("Duplicate translation: " + profileFile(row, profile.id));
    variants.push({ ...profile, lines });
  }
  return variants;
}

export function render(row, site, styles) {
  const pack = join("songs", row.folder);
  const score = read(join(pack, "score.json"));
  const review = read(join(pack, "review.json"));
  if (
    score.title !== row.title ||
    score.artist !== row.artist ||
    review.status !== row.review
  )
    throw Error("Arrangement changed. Refresh the music index.");
  const variants = [];
  for (const { id, name, direction, lines } of translations(
    row,
    score,
    styles,
  )) {
    if (styles && !styles.includes(id)) continue;
    const readings = id === "prepared" ? null : lines.map((l) => l.ja);
    const prefix = row.rank + "-" + id;
    // Concurrent native singers compete for CPU threads on the local worker.
    for (const voice of voices)
      mix(
        row,
        review,
        voice,
        readings,
        join(site, prefix + "-" + voice.id + ".mp3"),
      );
    console.log(
      "#" + row.rank + " " + row.title + " · " + name + " · three mixes",
    );
    variants.push({
      id,
      name,
      direction,
      lines: lines.map(({ ja, en, romaji }, i) => {
        const { notes } = score.lines[i];
        return {
          ja,
          en,
          romaji,
          start: (notes[0].start_frame * 256) / 24000,
          end: (notes.at(-1).end_frame * 256) / 24000,
        };
      }),
    });
  }
  return {
    rank: row.rank,
    title: row.title,
    artist: row.artist,
    review: row.review,
    variants,
  };
}

if (import.meta.main) {
  const groups = await draftSets();
  mkdirSync("tmp/listening-cache", { recursive: true });
  const site = mkdtempSync("tmp/listening-");
  const tracks = [];
  for (const row of arrangements()) tracks.push(render(row, site));
  const catalogue = groups.flatMap((group) =>
    group.songs.map(({ rank, title, artist, idea }) => ({
      rank,
      title,
      artist,
      idea,
    })),
  );
  for (const sample of voiceSamples()) {
    writeFileSync(
      join(site, "preview-" + sample.id + ".mp3"),
      Buffer.from(sample.mp3, "base64"),
    );
  }
  copyFileSync("apps/web/static/mic.svg", join(site, "mic.svg"));
  writeFileSync(
    join(site, "tracks.json"),
    JSON.stringify({ tracks, voices, profiles, catalogue }),
  );
  await bundlePlayer(site);
  const player = readFileSync("scripts/listen.html", "utf8");
  writeFileSync(join(site, "index.html"), reviewPage(groups, [], player));
  console.log("Private listening only: " + site);
  console.log(
    `pnpm --filter @bakaraoke/web exec vite preview ../../${site} --outDir . --host 127.0.0.1 --port 9125 --strictPort`,
  );
}
