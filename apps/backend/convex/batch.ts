import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, query } from "./_generated/server";
import { profiles, singers } from "./profiles";
import { routes } from "./routes";
import { requireLocal } from "./studio";
import { draftBrief, hit, inFlight, keyFor, schedule } from "./workshop";

const total = profiles.length * singers.length;
const limit = 500;
const pilots = new Set([1, 3, 4, 5, 15]);
const reset = { completed: 0, failed: 0, run: undefined, base: undefined };

export const index = query({
  args: {},
  handler: async (ctx) => {
    requireLocal();
    const entries = await ctx.db
      .query("catalogue")
      .withIndex("by_rank")
      .take(limit);
    return {
      total,
      songs: entries.map(
        ({ rank, studio, review, phase, completed, failed, draft }) => ({
          rank,
          draft,
          studio,
          review,
          phase,
          completed,
          failed,
        }),
      ),
    };
  },
});

// The importer receives the local library index, never the MIDI or an audio URL.
export const importSongs = internalMutation({
  args: {
    entries: v.array(
      v.object({
        rank: v.number(),
        title: v.string(),
        artist: v.string(),
        review: v.string(),
        draft: v.optional(v.string()),
        studio: v.optional(v.id("studios")),
      }),
    ),
  },
  handler: async (ctx, { entries }) => {
    requireLocal();
    const previous = new Map(
      (await ctx.db.query("catalogue").withIndex("by_rank").take(limit)).map(
        (row) => [row.rank, row],
      ),
    );
    const seen = new Set<number>();
    for (const entry of entries) {
      const { rank, title, artist, review } = entry;
      if (!Number.isInteger(rank) || rank < 1 || rank > limit || seen.has(rank))
        throw new ConvexError("Invalid or duplicate catalogue rank");
      seen.add(rank);
      const reserved =
        rank === 2 || /^(bad romance|bad ramen)$/i.test(title.trim());
      const allowed =
        !reserved &&
        (review === "verified" ||
          (pilots.has(rank) && review === "needs_listen"));
      const studio = allowed ? entry.studio : undefined;
      const draft = reserved ? undefined : entry.draft;
      if (studio) {
        const row = await ctx.db.get("studios", studio);
        if (!row || row.song.title !== title || row.song.artist !== artist)
          throw new ConvexError(`Wrong arrangement for #${rank}`);
        if (row.draft !== draft)
          await ctx.db.patch("studios", studio, { draft });
      }
      const old = previous.get(rank);
      const fields = {
        rank,
        title,
        artist,
        review: reserved ? "reserved" : review,
        draft,
        studio,
      };
      if (old && old.studio === studio && old.draft === draft) {
        if (
          old.review !== fields.review ||
          old.title !== title ||
          old.artist !== artist
        )
          await ctx.db.patch("catalogue", old._id, fields);
        continue;
      }
      if (old?.phase === "queued")
        throw new ConvexError("Pause before replacing a queued arrangement.");
      const row = {
        ...fields,
        phase: studio ? ("idle" as const) : ("blocked" as const),
        completed: 0,
        failed: 0,
      };
      if (old) await ctx.db.replace("catalogue", old._id, row);
      else await ctx.db.insert("catalogue", row);
    }
    return entries.length;
  },
});

export const control = internalMutation({
  args: { start: v.boolean() },
  handler: async (ctx, { start }) => {
    requireLocal();
    const model = routes().find((r) => r.provider === "local-model")?.model;
    if (start && !model)
      throw new ConvexError(
        "Configure a local model before starting the batch.",
      );
    let queued = 0;
    for (const row of await ctx.db.query("catalogue").take(limit)) {
      if (!row.studio) continue;
      if (!start) {
        if (row.phase === "queued")
          await ctx.db.patch("catalogue", row._id, { phase: "idle" });
        continue;
      }
      const restart = row.model !== model || row.phase === "done";
      if (
        row.phase === "done" &&
        row.model === model &&
        row.completed === total
      )
        continue;
      await ctx.db.patch("catalogue", row._id, {
        phase: "queued",
        model,
        ...(restart ? reset : {}),
      });
      queued++;
    }
    if (queued) await ctx.scheduler.runAfter(0, internal.batch.advance, {});
    return { queued, combinationsPerSong: total };
  },
});

// One local model and one CPU singer. A terminal job schedules the next step;
// a restart can reclaim the persisted cursor.
export const advance = internalMutation({
  args: {},
  handler: async (ctx): Promise<void> => {
    requireLocal();
    const row = await ctx.db
      .query("catalogue")
      .withIndex("by_phase", (q) => q.eq("phase", "queued"))
      .first();
    if (!row?.studio || !row.model) return;
    const studio = await ctx.db.get("studios", row.studio);
    if (!studio) throw new ConvexError("Missing batch studio");
    const route = { provider: "local-model" as const, model: row.model };
    const sources = studio.song.lines.map((l) => (l.source ?? l.en).trim());
    let { completed, failed, base } = row;
    const position = () => completed + failed;
    if (row.run) {
      const run = await ctx.db.get("runs", row.run);
      if (run?.status === "running" || run?.status === "queued") return;
      if (run?.status === "ready" && run.file) {
        if (position() % singers.length === 0) base = run._id;
        completed++;
      } else {
        // Without the first take there are no fitted lyrics for the other singers.
        failed += position() % singers.length === 0 ? singers.length : 1;
      }
    }
    while (position() < total) {
      const voice = position() % singers.length;
      const profile = profiles[Math.floor(position() / singers.length)].id;
      const singer = singers[voice].id;
      const parent = voice && base ? await ctx.db.get("runs", base) : null;
      const cacheKey = await keyFor(
        { studio, take: null },
        { sources, profile, singer, route },
      );
      const found = await hit(ctx, studio._id, cacheKey, parent);
      if (found) {
        if (!voice) base = found;
        completed++;
        continue;
      }
      if (await inFlight(ctx, studio._id, cacheKey)) {
        // An interactive build won the race. Recheck its result, not its session.
        await ctx.db.patch("catalogue", row._id, {
          completed,
          failed,
          base,
          run: undefined,
        });
        await ctx.scheduler.runAfter(5000, internal.batch.advance, {});
        return;
      }
      const id = await ctx.db.insert("runs", {
        kind: "batch",
        studio: studio._id,
        profile,
        singer,
        route,
        sources,
        cacheKey,
        groups: parent?.groups ?? [],
        brief: parent?.brief ?? draftBrief(studio, { sources, route }),
        parent: parent?._id,
        status: "queued",
        role: parent ? "singer" : "producer",
        started: Date.now(),
        retry: false,
        repair: 0,
        trace: [],
      });
      await ctx.db.patch("catalogue", row._id, {
        completed,
        failed,
        run: id,
        base,
      });
      await schedule(ctx, id, 0);
      return;
    }
    await ctx.db.patch("catalogue", row._id, {
      phase: "done",
      completed,
      failed,
      run: undefined,
      base: undefined,
    });
    await ctx.scheduler.runAfter(0, internal.batch.advance, {});
  },
});
