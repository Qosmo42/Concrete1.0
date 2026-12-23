"use node";

import { Daytona } from "@daytonaio/sdk";
import { internal } from "./_generated/api";
import { env, internalAction } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import { kind, ticket } from "./schema";
import { direction } from "../../backend/convex/profiles";

const root = "/app/input/";
const json = (name: string, value: unknown) => ({
  destination: root + name,
  source: Buffer.from(JSON.stringify(value)),
});

async function execute(
  client: Daytona,
  stage: Doc<"jobs">["kind"],
  files: { source: Buffer; destination: string }[],
  command: string,
  output: string,
) {
  const box = await client.create(
    {
      snapshot:
        stage === "lyrics" ? "bakaraoke-lyrics-v4" : "bakaraoke-audio-v1",
      ephemeral: true,
      autoStopInterval: 5,
      networkBlockAll: true,
      public: false,
    },
    { timeout: 60 },
  );
  try {
    await box.fs.uploadFiles(files, 20);
    const result = await box.process.executeCommand(
      command,
      "/app",
      undefined,
      150,
    );
    if (result.exitCode !== 0) throw Error("Sandbox execution failed");
    return await box.fs.downloadFile(`/app/${output}`, 15);
  } finally {
    await client.delete(box, 15);
  }
}

export const run = internalAction({
  args: { kind, ticket: v.optional(v.object(ticket)) },
  handler: async (ctx, args): Promise<void> => {
    if (!env.DAYTONA_API_KEY) return;
    // Older scheduled wakeups and manual resumes supply only the stage.
    if (!args.ticket) {
      await ctx.runMutation(internal.queue.dispatch, { kind: args.kind });
      return;
    }
    const job = await ctx.runMutation(internal.queue.work, args.ticket);
    if (!job) return;
    const { ticket, title, artist } = job;
    let step = "lookup";
    try {
      const pack = await ctx.runQuery(internal.packs.lookup, { title, artist });
      if (!pack && "previous" in job && job.previous) {
        await ctx.runMutation(internal.queue.finish, {
          ...ticket,
          lines: job.previous,
        });
        return;
      }
      const client = new Daytona({ apiKey: env.DAYTONA_API_KEY });
      if ("style" in job && job.style) {
        const input = {
          direction: direction(job.style),
          premise: {
            title,
            artist,
            idea: job.idea,
            previous: job.previous?.map(({ ja, en }) => ({ ja, en })),
          },
          notes: pack?.notes ?? [],
          groups: pack?.groups ?? [],
        };
        step = "writer";
        const bytes = await execute(
          client,
          "lyrics",
          [json("request.json", input)],
          "python cloud_lyrics.py < input/request.json > lyrics.json",
          "lyrics.json",
        );
        step = "lyrics validation";
        const lines = JSON.parse(bytes.toString("utf8"));
        await ctx.runMutation(internal.queue.finish, {
          ...ticket,
          lines,
          revision: pack?.revision,
        });
      } else {
        if (
          !pack ||
          !("revision" in job) ||
          job.revision !== pack.revision ||
          !job.lines ||
          !job.singer
        )
          throw Error("Arrangement unavailable");
        const backing = await ctx.storage.get(pack.backing);
        if (!backing) throw Error("Backing unavailable");
        step = "singer";
        const audio = await execute(
          client,
          "audio",
          [
            json("score.json", {
              lines: pack.notes.map((notes) => ({ notes })),
            }),
            json(
              "readings.json",
              job.lines.map((l) => l.ja),
            ),
            {
              source: Buffer.from(await backing.arrayBuffer()),
              destination: root + "backing.wav",
            },
          ],
          `tmp/voicevox/.venv/bin/python workers/audio/render.py input --out output --draft --singer ${job.singer} < input/readings.json`,
          "output/draft.mp3",
        );
        step = "audio validation";
        if (audio.toString("ascii", 0, 3) !== "ID3")
          throw Error("Invalid audio");
        await ctx.runMutation(internal.queue.finish, {
          ...ticket,
          mp3: Uint8Array.from(audio).buffer,
        });
      }
    } catch (error) {
      // Never log SDK response bodies, request data or credentials.
      console.error(
        "Generation failed",
        step,
        error instanceof Error ? error.name : "unknown",
      );
      await ctx.runMutation(internal.queue.fail, ticket);
    }
  },
});
