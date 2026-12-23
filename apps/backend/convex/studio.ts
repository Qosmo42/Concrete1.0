import { ConvexError, v, convexToJson } from "convex/values";
import { internal } from "./_generated/api";
import {
  env,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type QueryCtx,
} from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { arrangementFiles, song, variant } from "./schema";
import { singers } from "./profiles";
import { paginationOptsValidator } from "convex/server";
import type { Doc } from "./_generated/dataModel";

// The private demo is a single-user workspace, never a cloud endpoint.
export function requireLocal() {
  const host = new URL(env.CONVEX_CLOUD_URL).hostname;
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new ConvexError("This studio is local only.");
  }
}

const summary = (row: Doc<"studios">) => ({
  id: row._id,
  title: row.song.title,
  artist: row.song.artist,
  edition: row.edition?.slice(0, 7),
});

export const editions = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    requireLocal();
    const page = await ctx.db.query("studios").paginate(paginationOpts);
    return { ...page, page: page.page.map(summary) };
  },
});
export async function getStudio(ctx: QueryCtx, studio?: Id<"studios">) {
  if (studio) return ctx.db.get("studios", studio);
  const rows = await ctx.db.query("studios").take(2);
  if (rows.length > 1) throw new ConvexError("Select a song.");
  return rows[0] ?? null;
}

export const previewRoot = internalQuery({
  args: { studio: v.id("studios") },
  handler: async (ctx, { studio }) => {
    requireLocal();
    const row = await getStudio(ctx, studio);
    if (!row) throw new ConvexError("No score installed.");
    return row.root;
  },
});

export const catalog = query({
  args: {},
  handler: async (ctx) => {
    requireLocal();
    // First page for older local clients. The player uses editions.
    return (await ctx.db.query("studios").take(100)).map(summary);
  },
});

export const install = internalMutation({
  args: {
    root: v.string(),
    song,
    guide: v.id("_storage"),
    assets: v.optional(arrangementFiles),
    edition: v.string(),
    legacy: v.optional(v.boolean()),
  },
  handler: async (ctx, { legacy, ...args }) => {
    requireLocal();
    const existing = await ctx.db
      .query("studios")
      .withIndex("by_edition", (q) => q.eq("edition", args.edition))
      .unique();
    if (existing) {
      // An edition fingerprints all three inputs. Retain live IDs and repair missing files.
      async function retain(
        previous: Id<"_storage"> | undefined,
        uploaded: Id<"_storage">,
      ) {
        if (!previous || !(await ctx.db.system.get("_storage", previous)))
          return uploaded;
        if (previous !== uploaded) await ctx.storage.delete(uploaded);
        return previous;
      }
      const assets = args.assets
        ? {
            score: await retain(existing.assets?.score, args.assets.score),
            backing: await retain(
              existing.assets?.backing,
              args.assets.backing,
            ),
          }
        : existing.assets;
      await ctx.db.patch("studios", existing._id, {
        root: args.root,
        guide: await retain(existing.guide, args.guide),
        assets,
      });
      return existing._id;
    }
    if (legacy) {
      const old = await ctx.db
        .query("studios")
        .withIndex("by_edition", (q) => q.eq("edition", undefined))
        .unique();
      if (
        old &&
        JSON.stringify(convexToJson(old.song)) ===
          JSON.stringify(convexToJson(args.song)) &&
        (await ctx.db.system.get("_storage", old.guide))?.sha256 ===
          (await ctx.db.system.get("_storage", args.guide))?.sha256
      ) {
        await ctx.db.patch("studios", old._id, {
          root: args.root,
          edition: args.edition,
          assets: args.assets,
        });
        if (old.guide !== args.guide) await ctx.storage.delete(args.guide);
        return old._id;
      }
    }
    return ctx.db.insert("studios", { ...args, revision: 0 });
  },
});

function previewRow(ctx: QueryCtx, key: string) {
  return ctx.db
    .query("previews")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
}

async function preview(ctx: QueryCtx, key: string) {
  const sample = await previewRow(ctx, key);
  return sample ? ctx.storage.getUrl(sample.file) : null;
}

export const savePreview = internalMutation({
  args: { key: v.string(), bytes: v.bytes() },
  handler: async (ctx, { key, bytes }) => {
    requireLocal();
    const old = await previewRow(ctx, key);
    // Chorus keys contain a content hash. A singer's delivery can change under the same ID.
    if (old && !key.startsWith("voice:")) return;
    const file = await ctx.storage.store(
      new Blob([bytes], { type: "audio/mpeg" }),
    );
    if (old) {
      await ctx.db.patch("previews", old._id, { file });
      await ctx.storage.delete(old.file);
    } else await ctx.db.insert("previews", { key, file });
  },
});

export const current = query({
  args: { studio: v.optional(v.id("studios")) },
  handler: async (ctx, { studio }) => {
    const row = await getStudio(ctx, studio);
    if (!row) return null;
    requireLocal();
    return {
      id: row._id,
      ...row.song,
      guide: await ctx.storage.getUrl(row.guide),
      preview: row.edition ? await preview(ctx, "chorus:" + row.edition) : null,
      samples: Object.fromEntries(
        await Promise.all(
          singers.map(
            async ({ id }) => [id, await preview(ctx, "voice:" + id)] as const,
          ),
        ),
      ),
      japanese: row.japanese ? await ctx.storage.getUrl(row.japanese) : null,
      alternate: row.alternate ? await ctx.storage.getUrl(row.alternate) : null,
      rendering: row.rendering,
      failed: row.failed,
    };
  },
});

export const render = mutation({
  args: { version: variant, studio: v.optional(v.id("studios")) },
  handler: async (ctx, { version, studio }) => {
    requireLocal();
    const row = await getStudio(ctx, studio);
    if (!row) throw new ConvexError("No song installed.");
    if (row.rendering || row[version]) return;
    if (
      version === "alternate" &&
      (!row.song.alternative || !row.vocalRevision)
    ) {
      throw new ConvexError("Render the chorus before changing a line.");
    }
    const job = { id: row._id, revision: row.revision + 1, version };
    await ctx.db.patch("studios", row._id, {
      revision: job.revision,
      rendering: version,
      failed: undefined,
    });
    await ctx.scheduler.runAfter(0, internal.singer.run, {
      ...job,
      root: row.root,
      edition: row.edition,
      vocalRevision: row.vocalRevision,
    });
    // Also release the UI if the local Node process exits without reporting back.
    await ctx.scheduler.runAfter(150_000, internal.studio.finish, job);
  },
});

export const jobFields = {
  id: v.id("studios"),
  revision: v.number(),
  version: variant,
};

export const finish = internalMutation({
  args: { ...jobFields, file: v.optional(v.id("_storage")) },
  handler: async (ctx, { id, revision, version, file }) => {
    const row = await ctx.db.get("studios", id);
    if (!row || row.revision !== revision || row.rendering !== version) {
      if (file) await ctx.storage.delete(file);
      return;
    }
    await ctx.db.patch("studios", id, {
      rendering: undefined,
      failed: file ? undefined : version,
      [version]: file,
      ...(file && version === "japanese" ? { vocalRevision: revision } : {}),
    });
  },
});
