import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import ideas from "../bakaraoke-500.json" with { type: "json" };
import { singers } from "../apps/backend/convex/profiles.ts";
import { draftChoruses, savedDraft } from "./choruses.mjs";

// Editorial order, not a release allowlist. Ranks refer to bakaraoke-500.json.
const picks = {
  "Opening night": [4, 3, 1, 15, 13],
  "Table for one": [9, 11, 16, 45, 389],
  "Love on hold": [7, 14, 44, 70, 138],
  "Office karaoke": [5, 12, 17, 33, 95],
  "Last train home": [22, 42, 71, 166, 375],
  "Animals after dark": [74, 92, 109, 159, 300],
  "Supermarket sweep": [43, 72, 142, 245, 499],
  "Household drama": [6, 23, 37, 217, 398],
  "Tech support": [40, 60, 158, 172, 479],
  Encore: [41, 79, 90, 135, 174],
};
const catalogue = new Map(ideas.map((song) => [song.rank, song]));
export const sets = Object.entries(picks).map(([name, ranks]) => ({
  name,
  songs: ranks.map((rank) => catalogue.get(rank)),
}));

export const voices = [
  [6000, "Clear pop lead"],
  [3003, "Playful pitch scoops"],
  [3013, "Bass · one octave down"],
].map(([id, tone]) => ({ ...singers.find((s) => s.id === id), tone }));

function escape(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function entry({ rank, title, artist, idea, lines }) {
  return `<details>
    <summary><b>${escape(title)}</b> <small>#${rank} · ${escape(artist)}</small>
      <span>${escape(idea)}</span></summary>
    ${lines.map(({ ja, en }) => `<p><span lang="ja">${escape(ja)}</span>${escape(en)}</p>`).join("")}
  </details>`;
}

export function reviewPage(groups, samples, listening = "") {
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bakaraoke · The quirky 50</title>
${listening ? '<link rel="stylesheet" href="./player.css">' : ""}
<style>
  body { margin: auto; padding: 2rem 5vw; max-width: 58rem; background: #19162b; color: #fcf8ef; font: 1rem/1.5 system-ui; overflow-wrap: anywhere }
  h1 { font-size: clamp(2rem,7vw,4rem); margin: 0; letter-spacing: -.05em }
  main h2, .auditions b, .box h2, #drafts { color: #ffe078 }
  small { color: #c7c1de }
  .auditions { display:grid; grid-template-columns: repeat(auto-fit,minmax(min(16rem,100%),1fr)); gap: .75rem }
  article, details[open] { background: #312950; border-radius: 1rem }
  article, details { padding: 1rem }
  .auditions :is(audio, span, small), details :is(span,small), .box small { display:block }
  audio { width:100%; margin: .7rem 0 }
  nav { margin-top: 1rem; display:flex; flex-wrap:wrap; gap: .5rem 1rem }
  a, main [lang=ja], .auditions [lang=ja], .box [lang=ja] { color: #7cf1ed }
  summary { cursor:pointer }
  summary span { margin-top: .25rem }
  details { border-bottom: 1px solid #493d68 }
  details p { margin: .7rem 0 0 1rem }
</style>
${
  listening
    ? ""
    : `<header id="top"><strong>BAKARAOKE · PRIVATE REVIEW</strong>
  <h1>The quirky 50</h1>
  <p>Compare the same five-second jingle in three voices. Then open a song to read its untimed Japanese draft and English meaning. These are ideas, not finished covers.</p>
</header>
<section class="auditions" aria-label="Singer auditions">
${samples
  .map(
    ({
      name,
      tone,
      credit,
      mp3,
    }) => `<article><b>${name}</b><span>${tone}</span>
  <audio controls aria-label="${name}" src="data:audio/mpeg;base64,${mp3}"></audio>
  <small>VOICEVOX:<span style="display:inline" lang="ja">${credit}</span></small></article>`,
  )
  .join("")}
</section>
`
}${listening}
<nav>${groups.map(({ name }, i) => `<a href="#set-${i}">${escape(name)}</a>`).join("")}</nav>
<main>${groups
    .map(
      ({ name, songs }, i) => `<h2 id="set-${i}">${escape(name)}</h2>
  ${songs.map(entry).join("")}
  <p><a href="#top">Back to ${listening ? "the machine" : "singers"}</a></p>`,
    )
    .join("")}</main>
<script>
  document.addEventListener("play", event => {
    for (const other of document.querySelectorAll("audio")) {
      if (other !== event.target && !other.paused) { other.pause(); other.currentTime = 0; }
    }
  }, true);
</script>
</html>`;
}

export async function draftSets() {
  const dir = "songs/lyrics";
  await draftChoruses(
    sets.flatMap((set) => set.songs),
    dir,
  );
  return sets.map(({ name, songs }) => ({
    name,
    songs: songs.map((song) => ({ ...song, lines: savedDraft(song, dir) })),
  }));
}

export function voiceSamples() {
  return voices.map((voice) => ({
    ...voice,
    mp3: execFileSync("tmp/voicevox/.venv/bin/python", [
      "workers/audio/preview.py",
      String(voice.id),
      voice.credit,
    ]).toString("base64"),
  }));
}

if (import.meta.main) {
  const groups = await draftSets();
  const samples = voiceSamples();
  mkdirSync("tmp/shortlist", { recursive: true });
  writeFileSync("tmp/shortlist/index.html", reviewPage(groups, samples));
  console.log("Private review: tmp/shortlist/index.html");
}
