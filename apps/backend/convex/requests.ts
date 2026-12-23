import { ConvexError, v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { profile, singer } from "./profiles";
import { requestPhase } from "./schema";
import { requireLocal } from "./studio";

function checkOwner(owner: string) {
  requireLocal();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      owner,
    )
  )
    throw new ConvexError("Expected a browser request key.");
}

export const submit = mutation({
  args: {
    owner: v.string(),
    title: v.string(),
    artist: v.string(),
    idea: v.optional(v.string()),
    profile: v.optional(profile),
    singer,
  },
  handler: async (ctx, args) => {
    const { owner, singer } = args;
    checkOwner(owner);
    const title = args.title.trim();
    const artist = args.artist.trim();
    const idea = args.idea?.trim() ?? "";
    if (
      !title ||
      !artist ||
      title.length > 120 ||
      artist.length > 120 ||
      idea.length > 280 ||
      ![6000, 3003, 3013].includes(singer)
    )
      throw new ConvexError("Invalid title, artist, idea or singer.");
    const openKey = JSON.stringify([
      title.toLowerCase(),
      artist.toLowerCase(),
      singer,
      idea,
      ...(args.profile ? [args.profile] : []),
    ]);
    const existing = await ctx.db
      .query("songRequests")
      .withIndex("by_open", (q) => q.eq("openKey", openKey).eq("owner", owner))
      .unique();
    if (existing) return existing._id;
    return await ctx.db.insert("songRequests", {
      owner,
      title,
      artist,
      singer,
      idea,
      profile: args.profile,
      phase: "requested",
      openKey,
    });
  },
});

function summary({
  _id,
  _creationTime,
  title,
  artist,
  idea,
  singer,
  profile,
  phase,
}: Doc<"songRequests">) {
  return { _id, _creationTime, title, artist, idea, singer, profile, phase };
}

export const mine = query({
  args: { owner: v.string() },
  handler: async (ctx, { owner }) => {
    checkOwner(owner);
    const rows = await ctx.db
      .query("songRequests")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .order("desc")
      .take(20);
    return rows.map(summary);
  },
});

export const queue = internalQuery({
  args: { phase: requestPhase },
  handler: async (ctx, { phase }) => {
    requireLocal();
    const rows = await ctx.db
      .query("songRequests")
      .withIndex("by_phase", (q) => q.eq("phase", phase))
      .take(50);
    return rows.map(summary);
  },
});

export const move = internalMutation({
  args: { id: v.id("songRequests"), phase: requestPhase },
  handler: async (ctx, { id, phase }) => {
    requireLocal();
    const row = await ctx.db.get("songRequests", id);
    if (!row || row.phase === "ready" || row.phase === "declined")
      throw new ConvexError("No open request.");
    const next = {
      requested: "approved",
      approved: "generating",
      generating: "ready",
    };
    if (phase !== "declined" && phase !== next[row.phase])
      throw new ConvexError("Invalid request transition.");
    await ctx.db.patch("songRequests", id, {
      phase,
      ...(phase === "ready" || phase === "declined"
        ? { openKey: undefined }
        : {}),
    });
  },
});
