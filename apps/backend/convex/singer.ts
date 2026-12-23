"use node";

import { execFile } from "node:child_process";
import {
  readFile,
  mkdir,
  writeFile,
  mkdtemp,
  rm,
  rename,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { promisify } from "node:util";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalAction } from "./_generated/server";
import { jobFields, requireLocal } from "./studio";
import { singer, singers, knobs, validateKnobs } from "./profiles";
import type { Id } from "./_generated/dataModel";

const execute = promisify(execFile);
const mp3 = async (path: string) =>
  new Blob([new Uint8Array(await readFile(path))], { type: "audio/mpeg" });

type Line = {
  source?: string;
  ja: string;
  en: string;
  notes: { start_frame: number; end_frame: number }[];
};

export function packFolder(root: string, edition?: string) {
  return edition
    ? join(root, "tmp/editions", edition)
    : join(root, "tmp/studio");
}

// Return a short dry audition, never a stored cover. Tone and room are live in the browser.
export const audition = action({
  args: { studio: v.id("studios"), singer, knobs },
  returns: v.bytes(),
  handler: async (ctx, args): Promise<ArrayBuffer> => {
    requireLocal();
    validateKnobs(args.knobs);
    const root: string = await ctx.runQuery(internal.studio.previewRoot, {
      studio: args.studio,
    });
    const voice = singers.find((s) => s.id === args.singer)!;
    const { stdout } = await execute(
      join(root, "tmp/voicevox/.venv/bin/python"),
      [
        join(root, "workers/audio/preview.py"),
        String(voice.id),
        voice.credit,
        JSON.stringify(args.knobs),
      ],
      { encoding: "buffer", timeout: 45000 },
    );
    return new Uint8Array(stdout).buffer;
  },
});

export const prepareVoices = internalAction({
  args: { root: v.string() },
  handler: async (ctx, { root }) => {
    requireLocal();
    for (const { id, credit } of singers) {
      const { stdout } = await execute(
        join(root, "tmp/voicevox/.venv/bin/python"),
        [join(root, "workers/audio/preview.py"), String(id), credit],
        { encoding: "buffer", timeout: 45000 },
      );
      await ctx.runMutation(internal.studio.savePreview, {
        key: "voice:" + id,
        bytes: new Uint8Array(stdout).buffer,
      });
    }
  },
});

// Only the local operator supplies a filesystem path. Clients select a preset.
export const prepare = internalAction({
  args: {
    root: v.string(),
    slug: v.optional(v.string()),
    revision: v.optional(v.string()),
    storeInputs: v.optional(v.boolean()),
  },
  handler: async (
    ctx,
    { root, slug, revision, storeInputs },
  ): Promise<Id<"studios">> => {
    requireLocal();
    if (slug !== undefined && !/^[a-z0-9-]+$/.test(slug))
      throw new Error("Invalid song pack");
    if (
      revision !== undefined &&
      (slug || !/^(?!002-)\d{3}-[a-z0-9-]*\/[a-f0-9]{16}$/.test(revision))
    )
      throw new Error("Invalid library revision");
    const folder = revision
      ? join(root, "songs", revision)
      : slug
        ? join(root, "tmp/catalog", slug)
        : packFolder(root);
    const names = ["score.json", "guide.mp3", "backing.wav"];
    const files = await Promise.all(
      names.map((name) =>
        readFile(
          join(
            folder,
            revision && name === "guide.mp3" ? "japanese.mp3" : name,
          ),
        ),
      ),
    );
    const edition = createHash("sha256")
      .update(Buffer.concat(files))
      .digest("hex");
    const snapshot = packFolder(root, edition);
    // Publish the complete pack atomically; another render may already be reading it.
    const library = join(root, "tmp/editions");
    await mkdir(library, { recursive: true });
    const staging = await mkdtemp(join(library, "staging-"));
    try {
      for (const [i, file] of files.entries())
        await writeFile(join(staging, names[i]), file);
      await rename(staging, snapshot).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "EEXIST" && error.code !== "ENOTEMPTY") throw error;
      });
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
    const score = JSON.parse(files[0].toString("utf8"));
    const { title, artist, bpm, edit, alternative } = score;
    const lines = score.lines.map(({ ja, en, source, notes }: Line) => ({
      source,
      ja,
      en,
      start: notes[0].start_frame / 93.75,
      end: notes.at(-1)!.end_frame / 93.75,
    }));
    // Preview the backing, never the guide vocal or a finished translation.
    const { stdout } = await execute(
      join(root, "tmp/voicevox/ffmpeg"),
      [
        "-v",
        "error",
        "-ss",
        String(Math.max(0, lines[0].start - 0.25)),
        "-i",
        join(snapshot, "backing.wav"),
        "-t",
        "12",
        "-af",
        "afade=t=out:st=11:d=1",
        "-b:a",
        "128k",
        "-f",
        "mp3",
        "-",
      ],
      { encoding: "buffer", timeout: 15000 },
    );
    await ctx.runMutation(internal.studio.savePreview, {
      key: "chorus:" + edition,
      bytes: new Uint8Array(stdout).buffer,
    });
    const uploaded: Id<"_storage">[] = [];
    async function store(bytes: Buffer, type: string) {
      const id = await ctx.storage.store(
        new Blob([new Uint8Array(bytes)], { type }),
      );
      uploaded.push(id);
      return id;
    }
    try {
      const guide = await store(files[1], "audio/mpeg");
      const assets = storeInputs
        ? {
            score: await store(files[0], "application/json"),
            backing: await store(files[2], "audio/wav"),
          }
        : undefined;
      return await ctx.runMutation(internal.studio.install, {
        root,
        guide,
        assets,
        edition,
        legacy: slug === undefined && revision === undefined,
        song: {
          title,
          artist,
          bpm,
          lines,
          edit,
          alternative: alternative
            ? { ja: alternative.ja, en: alternative.en }
            : undefined,
        },
      });
    } catch (error) {
      await Promise.all(uploaded.map((id) => ctx.storage.delete(id)));
      throw error;
    }
  },
});

export const run = internalAction({
  args: {
    ...jobFields,
    root: v.string(),
    edition: v.optional(v.string()),
    vocalRevision: v.optional(v.number()),
  },
  handler: async (ctx, { root, edition, vocalRevision, ...job }) => {
    requireLocal();
    const folder = packFolder(root, edition);
    // A late worker must never overwrite a newer mix or its vocal cache.
    const runs = join(root, "tmp/studio/renders", job.id);
    const output = join(runs, String(job.revision));
    try {
      await execute(
        join(root, "tmp/voicevox/.venv/bin/python"),
        [
          join(root, "workers/audio/render.py"),
          folder,
          "--out",
          output,
          ...(job.version === "alternate"
            ? [
                "--alternate",
                "--vocal",
                join(runs, String(vocalRevision), "vocal.npy"),
              ]
            : []),
        ],
        { timeout: 120_000 },
      );
      const file = await ctx.storage.store(
        await mp3(join(output, job.version + ".mp3")),
      );
      await ctx.runMutation(internal.studio.finish, { ...job, file });
    } catch (error) {
      console.error(
        "Local singer failed",
        error instanceof Error ? error.message : "Unknown error",
      );
      await ctx.runMutation(internal.studio.finish, job);
    }
  },
});
