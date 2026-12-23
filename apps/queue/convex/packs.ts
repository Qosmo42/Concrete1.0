import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { pack } from "./schema";

// Admin-only. No file URLs or scores are returned through the browser API.
export const upload = internalMutation({
  args: { sha256: v.string() },
  handler: async (ctx, { sha256 }) => {
    // The queue holds at most 50 backing files and 50 cached MP3s in steady state.
    const prior = await ctx.db.system
      .query("_storage")
      .filter((q) =>
        q.and(
          q.eq(q.field("contentType"), "audio/wav"),
          q.eq(q.field("sha256"), sha256),
        ),
      )
      .first();
    return prior
      ? { backing: prior._id }
      : { url: await ctx.storage.generateUploadUrl() };
  },
});

export const lookup = internalQuery({
  args: { title: v.string(), artist: v.string() },
  handler: (ctx, { title, artist }) =>
    ctx.db
      .query("arrangements")
      .withIndex("by_song", (q) =>
        q
          .eq("title", title.trim().toLowerCase())
          .eq("artist", artist.trim().toLowerCase()),
      )
      .unique(),
});

export const replace = internalMutation({
  args: { entries: v.array(v.object({ ...pack, sha256: v.string() })) },
  handler: async (ctx, { entries }) => {
    if (entries.length > 50) throw Error("Too many packs");
    const old = await ctx.db.query("arrangements").take(51);
    const names = new Set<string>();
    for (const { sha256, ...entry } of entries) {
      const key = JSON.stringify([entry.title, entry.artist]);
      const metadata = await ctx.db.system.get("_storage", entry.backing);
      if (
        names.has(key) ||
        !metadata ||
        metadata.sha256 !== sha256 ||
        !entry.notes.length ||
        !entry.groups.length ||
        !/^[a-f0-9]{64}$/.test(entry.revision)
      )
        throw Error("Invalid or duplicate arrangement");
      names.add(key);
      await ctx.db.insert("arrangements", entry);
    }
    const removed = new Set();
    for (const row of old) {
      await ctx.db.delete("arrangements", row._id);
      if (
        !removed.has(row.backing) &&
        !entries.some((e) => e.backing === row.backing)
      ) {
        await ctx.storage.delete(row.backing);
        removed.add(row.backing);
      }
    }
    return entries.length;
  },
});
