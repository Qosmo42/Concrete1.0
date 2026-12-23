// End-to-end local proof. Uses the prepared demo, never a writing model or a private pack.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../apps/backend/convex/_generated/api.js";

function local(...args) {
  return JSON.parse(
    execFileSync("convex", ["run", ...args], {
      encoding: "utf8",
      env: { ...process.env, CONVEX_AGENT_MODE: "anonymous" },
    }),
  );
}

const client = new ConvexHttpClient("http://127.0.0.1:9121");
const studio = local(
  "singer:prepare",
  JSON.stringify({ root: process.cwd(), slug: "twinkle", storeInputs: true }),
);
const current = () => client.query(api.workshop.current, { studio });
let room = await current();

async function step(action, args, status) {
  const id = await client.mutation(action, {
    studio,
    expected: room.latest?.id ?? null,
    lockVersion: room.lockVersion,
    ...args,
  });
  const deadline = Date.now() + 150_000;
  do {
    await delay(400);
    room = await current();
    assert.equal(room.latest?.id, id, "The studio changed during the proof");
    if (room.latest.status === "failed")
      throw new Error(room.latest.trace.at(-1).detail);
    if (room.latest.status === status) return id;
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for ${status}`);
}

async function sing(base) {
  const id = await step(api.workshop.perform, { base, singer: 6000 }, "ready");
  assert.equal(room.take?.id, id);
  assert(
    !existsSync(`tmp/studio/renders/${studio}/${id}-0`),
    "Unexpected local render cache",
  );
  const url = new URL(room.take.url);
  assert(["localhost", "127.0.0.1"].includes(url.hostname));
  const reply = await fetch(url, { redirect: "error" });
  assert(reply.ok, "Could not read the stored mix");
  const audio = Buffer.from(await reply.arrayBuffer());
  execFileSync(
    "tmp/voicevox/ffmpeg",
    ["-v", "error", "-xerror", "-f", "mp3", "-i", "pipe:0", "-f", "null", "-"],
    { input: audio },
  );
  console.log(`Decoded ${audio.length} bytes from Convex File Storage.`);
  return audio;
}

console.log("Twinkle: preparing lyrics from the score, then singing.");
const draft = await step(api.workshop.fromScore, {}, "draft");
const first = await sing(draft);
console.log("Editing the first phrase using the stored vocal.");
const edits = room.take.groups.map(({ choices, pick }) => {
  const { ja, en, reading } = choices[pick];
  return { ja, en, reading };
});
edits[0] = {
  ja: "ホシモセツデン",
  reading: "ホシモセツデン",
  en: "Even stars save power.",
};
const edited = await step(
  api.workshop.perform,
  { base: room.take.id, edits },
  "draft",
);
const second = await sing(edited);
assert(!first.equals(second), "The edited performance did not change");
const sizes = local(
  "--inline-query",
  `
  const song = await ctx.db.get("studios", ${JSON.stringify(studio)});
  const take = await ctx.db.get("runs", song.take);
  const sizes = {};
  for (const [name,id] of Object.entries({...song.assets, vocal:take.vocal, mp3:take.file}))
    sizes[name] = (await ctx.db.system.get("_storage", id)).size;
  return sizes;
`,
);
for (const key of ["score", "backing", "vocal", "mp3"])
  assert(sizes[key] > 0, `Missing ${key}`);
assert.equal(sizes.mp3, second.length);
console.log("Stored bytes:", sizes);
console.log("Open Twinkle → My covers to compare both takes.");
