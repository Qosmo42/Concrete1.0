import { ConvexError, v } from "convex/values";
import {
  action,
  env,
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { kind, line, singer, style, ticket } from "./schema";

const limit = 50;
const leaseMs = 300_000;
const queued = () => ({
  phase: "queued" as const,
  queued: Date.now(),
  deadline: 0,
  failures: 0,
});

async function library(session: string) {
  if (!/^[0-9a-f]{64}$/.test(session))
    throw new ConvexError("Invalid session.");
  return digest(["library", session]);
}

async function verify(session: string, token: string) {
  const user = await library(session);
  if (new URL(env.CONVEX_CLOUD_URL).hostname === "127.0.0.1") return user;
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret || !token || token.length > 2048)
    throw new ConvexError("Verification required.");
  const response = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      redirect: "error",
      body: new URLSearchParams({ secret, response: token }),
    },
  );
  const result = await response.json();
  if (
    !response.ok ||
    result.success !== true ||
    result.hostname !== "bakaraoke.app" ||
    result.action !== "generate"
  )
    throw new ConvexError("Verification failed.");
  return user;
}

async function wake(ctx: MutationCtx, kind: Doc<"jobs">["kind"], delay = 0) {
  if (env.DAYTONA_API_KEY)
    await ctx.scheduler.runAfter(delay, internal.queue.dispatch, { kind });
}

async function capacity(ctx: MutationCtx, requested: Doc<"jobs">["kind"]) {
  // Scheduled atomically with the enqueue. Failed writes schedule no work.
  await wake(ctx, requested);
  let remaining = 50;
  for (const kind of ["audio", "lyrics"] as const)
    for (const phase of ["queued", "working"] as const) {
      const jobs = await ctx.db
        .query("jobs")
        .withIndex("by_queue", (q) => q.eq("kind", kind).eq("phase", phase))
        .take(remaining);
      remaining -= jobs.length;
      if (!remaining) throw new ConvexError("Queue full. Try later.");
    }
}

async function throttle(ctx: MutationCtx, user: string) {
  const row = await ctx.db
    .query("limits")
    .withIndex("by_owner", (q) => q.eq("owner", user))
    .unique();
  if (!row)
    await ctx.db.insert("limits", { owner: user, since: Date.now(), count: 1 });
  else if (row.since <= Date.now() - 60000)
    await ctx.db.patch("limits", row._id, { since: Date.now(), count: 1 });
  else if (row.count >= 10) throw new ConvexError("Try again in a minute.");
  else await ctx.db.patch("limits", row._id, { count: row.count + 1 });
}

async function owned(ctx: QueryCtx, user: string, id: Id<"drafts">) {
  const row = await ctx.db.get("drafts", id);
  if (!row || row.owner !== user) throw new ConvexError("Draft unavailable.");
  return row;
}

async function digest(parts: unknown[]) {
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}

function checkLines(
  lines: NonNullable<Doc<"drafts">["lines"]>,
  timed: boolean,
) {
  if (!lines.length || lines.length > 80)
    throw new ConvexError("Invalid line count.");
  let end = 0;
  for (const l of lines) {
    if (
      !l.ja.trim() ||
      l.ja.length > 80 ||
      !l.en.trim() ||
      l.en.length > 240 ||
      /[\r\n]/.test(l.ja + l.en)
    )
      throw new ConvexError("Invalid lyrics.");
    if (timed) {
      if (
        !/^[ァ-ヴー]+$/.test(l.ja) ||
        l.start === undefined ||
        l.end === undefined ||
        !(l.start >= end && l.end > l.start && l.end <= 300)
      )
        throw new ConvexError("Check katakana and timings.");
      end = l.end;
    } else if (l.start !== undefined || l.end !== undefined)
      throw new ConvexError("No score for these timings.");
  }
}

const requestArgs = {
  title: v.string(),
  artist: v.string(),
  idea: v.string(),
  style,
};
export const request = action({
  args: { ...requestArgs, session: v.string(), token: v.string() },
  handler: async (ctx, { session, token, ...input }): Promise<Id<"drafts">> => {
    const user = await verify(session, token);
    return ctx.runMutation(internal.queue.requestVerified, { ...input, user });
  },
});
export const requestVerified = internalMutation({
  args: { ...requestArgs, user: v.string() },
  handler: async (ctx, args) => {
    const user = args.user;
    const title = args.title.trim(),
      artist = args.artist.trim(),
      idea = args.idea.trim();
    if (
      !title ||
      !artist ||
      title.length > 120 ||
      artist.length > 120 ||
      idea.length > 280
    )
      throw new ConvexError("Invalid song request.");
    const key = await digest([
      title.toLowerCase(),
      artist.toLowerCase(),
      idea,
      args.style,
    ]);
    const old = await ctx.db
      .query("drafts")
      .withIndex("by_request", (q) => q.eq("owner", user).eq("key", key))
      .unique();
    if (old) {
      const job = old.writer && (await ctx.db.get("jobs", old.writer));
      if (job && job.phase === "failed") {
        await capacity(ctx, "lyrics");
        await throttle(ctx, user);
        await ctx.db.patch("jobs", job._id, queued());
      }
      await ctx.db.patch("drafts", old._id, { updated: Date.now() });
      return old._id;
    }
    await capacity(ctx, "lyrics");
    await throttle(ctx, user);
    const id = await ctx.db.insert("drafts", {
      owner: user,
      title,
      artist,
      idea,
      style: args.style,
      key,
      updated: Date.now(),
    });
    const writer = await ctx.db.insert("jobs", {
      kind: "lyrics",
      key,
      draft: id,
      attempt: 0,
      ...queued(),
    });
    await ctx.db.patch("drafts", id, { writer });
    return id;
  },
});

const saveArgs = {
  id: v.id("drafts"),
  lines: v.array(v.object({ ja: v.string(), en: v.string() })),
};
export const save = action({
  args: { ...saveArgs, session: v.string(), token: v.string() },
  handler: async (ctx, { session, token, ...input }): Promise<Id<"drafts">> => {
    const user = await verify(session, token);
    return ctx.runMutation(internal.queue.saveVerified, { ...input, user });
  },
});
export const saveVerified = internalMutation({
  args: { ...saveArgs, user: v.string() },
  handler: async (ctx, { user, id, lines }) => {
    const row = await owned(ctx, user, id);
    if (!row.lines || row.lines.length !== lines.length)
      throw new ConvexError("Keep the same line count.");
    const copy = row.lines.map((l, i) => ({ ...l, ...lines[i] }));
    checkLines(copy, !!row.revision);
    await throttle(ctx, row.owner);
    const { title, artist, idea, style, owner, revision } = row;
    const key = await digest([id, copy]);
    const old = await ctx.db
      .query("drafts")
      .withIndex("by_request", (q) => q.eq("owner", owner).eq("key", key))
      .unique();
    return (
      old?._id ??
      (await ctx.db.insert("drafts", {
        title,
        artist,
        idea,
        style,
        owner,
        revision,
        key,
        updated: Date.now(),
        lines: copy,
      }))
    );
  },
});

// An untimed draft is durable. Fitting creates a separate revision, even if
// the arrangement arrives after the original request.
const refitArgs = { id: v.id("drafts") };
export const refit = action({
  args: { ...refitArgs, session: v.string(), token: v.string() },
  handler: async (ctx, { session, token, ...input }): Promise<Id<"drafts">> => {
    const user = await verify(session, token);
    return ctx.runMutation(internal.queue.refitVerified, { ...input, user });
  },
});
export const refitVerified = internalMutation({
  args: { ...refitArgs, user: v.string() },
  handler: async (ctx, { user, id }) => {
    const source = await owned(ctx, user, id);
    if (!source.lines || source.revision)
      throw new ConvexError("Expected an untimed draft.");
    const { owner, artist, title, idea, style, lines } = source;
    const key = await digest(["refit", id]);
    const copy = await ctx.db
      .query("drafts")
      .withIndex("by_request", (q) => q.eq("owner", owner).eq("key", key))
      .unique();
    if (copy?.revision) return copy._id;
    if (copy?.writer) {
      const job = await ctx.db.get("jobs", copy.writer);
      if (job && (job.phase === "working" || job.phase === "queued"))
        return copy._id;
    }
    await capacity(ctx, "lyrics");
    await throttle(ctx, owner);
    const draft =
      copy?._id ??
      (await ctx.db.insert("drafts", {
        owner,
        artist,
        title,
        idea,
        style,
        lines,
        key,
        updated: Date.now(),
      }));
    const writer =
      copy?.writer ??
      (await ctx.db.insert("jobs", {
        kind: "lyrics",
        key,
        draft,
        attempt: 0,
        ...queued(),
      }));
    if (copy?.writer) await ctx.db.patch("jobs", writer, queued());
    await ctx.db.patch("drafts", draft, { writer, updated: Date.now() });
    return draft;
  },
});

const singArgs = { id: v.id("drafts"), singer };
export const sing = action({
  args: { ...singArgs, session: v.string(), token: v.string() },
  handler: async (ctx, { session, token, ...input }): Promise<Id<"jobs">> => {
    const user = await verify(session, token);
    return ctx.runMutation(internal.queue.singVerified, { ...input, user });
  },
});
export const singVerified = internalMutation({
  args: { ...singArgs, user: v.string() },
  handler: async (ctx, { user, id, singer }) => {
    const row = await owned(ctx, user, id);
    if (!row.revision || !row.lines)
      throw new ConvexError("Waiting for a permitted arrangement.");
    const key = await digest([
      row.title.toLowerCase(),
      row.artist.toLowerCase(),
      row.revision,
      row.lines.map((l) => l.ja),
      singer,
      "voicevox-s0-v1",
    ]);
    const hit = await ctx.db
      .query("jobs")
      .withIndex("by_key", (q) => q.eq("kind", "audio").eq("key", key))
      .unique();
    if (!hit || hit.phase === "evicted" || hit.phase === "failed") {
      await capacity(ctx, "audio");
      await throttle(ctx, row.owner);
      if (hit) await ctx.db.patch("jobs", hit._id, queued());
    }
    const audio =
      hit?._id ??
      (await ctx.db.insert("jobs", {
        draft: id,
        kind: "audio",
        singer,
        key,
        attempt: 0,
        ...queued(),
      }));
    await ctx.db.patch("drafts", id, { audio, updated: Date.now() });
    return audio;
  },
});

export const mine = query({
  args: { session: v.string() },
  handler: async (ctx, { session }) => {
    const user = await library(session);
    const rows = await ctx.db
      .query("drafts")
      .withIndex("by_owner", (q) => q.eq("owner", user))
      .order("desc")
      .take(20);
    return Promise.all(
      rows.map(async (row) => {
        const id = row.audio ?? row.writer;
        const job = id ? await ctx.db.get("jobs", id) : null;
        let position;
        if (job?.phase === "queued") {
          const ahead = await ctx.db
            .query("jobs")
            .withIndex("by_queue", (q) =>
              q
                .eq("kind", job.kind)
                .eq("phase", "queued")
                .lte("queued", job.queued),
            )
            .take(100);
          const index = ahead.findIndex((item) => item._id === job._id);
          position = index < 0 ? "100+" : String(index + 1);
        }
        const { title, artist, style, idea, lines } = row;
        return {
          id: row._id,
          title,
          artist,
          style,
          idea,
          lines,
          arranged: !!row.revision,
          job: id,
          singer: job?.singer,
          phase: job?.phase ?? "ready",
          position,
        };
      }),
    );
  },
});

// A short renewable lease protects a listener, not every open browser tab.
export const play = mutation({
  args: { session: v.string(), id: v.id("drafts"), job: v.id("jobs") },
  handler: async (ctx, { session, id, job }) => {
    const row = await owned(ctx, await library(session), id);
    const mix = await ctx.db.get("jobs", job);
    if (row.audio !== job || !mix?.file || mix.phase !== "ready")
      throw new ConvexError("Request this mix again.");
    await ctx.db.patch("jobs", job, {
      lastPlay: Date.now(),
      pinnedUntil: Date.now() + 90000,
    });
    return await ctx.storage.getUrl(mix.file);
  },
});

async function retry(ctx: MutationCtx, job: Doc<"jobs">) {
  await ctx.db.patch("jobs", job._id, {
    phase: job.failures ? "failed" : "queued",
    failures: job.failures + 1,
    deadline: 0,
  });
}

async function audioSlot(ctx: QueryCtx) {
  const cache = await ctx.db
    .query("jobs")
    .withIndex("by_lru", (q) => q.eq("kind", "audio").eq("phase", "ready"))
    .take(limit);
  if (cache.length < limit) return {};
  const cold = cache.find((m) => (m.pinnedUntil ?? 0) <= Date.now());
  if (cold) return { cold };
  return { waitUntil: Math.min(...cache.map((m) => m.pinnedUntil!)) };
}

async function reserve(ctx: MutationCtx, kind: Doc<"jobs">["kind"]) {
  const expired = await ctx.db
    .query("jobs")
    .withIndex("by_lease", (q) =>
      q.eq("kind", kind).eq("phase", "working").lte("deadline", Date.now()),
    )
    .first();
  if (expired) await retry(ctx, expired);
  if (env.DAYTONA_API_KEY) {
    // At most one paid sandbox per stage, including concurrent wakeups.
    const busy = await ctx.db
      .query("jobs")
      .withIndex("by_lease", (q) => q.eq("kind", kind).eq("phase", "working"))
      .first();
    if (busy) return null;
  }
  const job = await ctx.db
    .query("jobs")
    .withIndex("by_queue", (q) =>
      q.eq("kind", kind).eq("phase", "queued").lte("queued", Date.now()),
    )
    .first();
  if (!job) return null;
  if (kind === "audio") {
    const { waitUntil } = await audioSlot(ctx);
    if (waitUntil !== undefined) {
      await wake(ctx, kind, waitUntil - Date.now());
      return null;
    }
  }
  const attempt = job.attempt + 1;
  await ctx.db.patch("jobs", job._id, {
    phase: "working",
    deadline: Date.now() + leaseMs,
    attempt,
  });
  await wake(ctx, kind, leaseMs + 1000);
  return { id: job._id, attempt };
}

// Scheduled mutations are durable. Commit the lease and its recovery wakeup
// together with the Node action, which Convex only attempts once.
export const dispatch = internalMutation({
  args: { kind },
  handler: async (ctx, { kind }): Promise<void> => {
    if (!env.DAYTONA_API_KEY) return;
    const ticket = await reserve(ctx, kind);
    if (ticket)
      await ctx.scheduler.runAfter(0, internal.cloud.run, { kind, ticket });
  },
});

type Ticket = { id: Id<"jobs">; attempt: number };

async function active(ctx: QueryCtx, { id, attempt }: Ticket) {
  const job = await ctx.db.get("jobs", id);
  return job?.phase === "working" &&
    job.attempt === attempt &&
    job.deadline > Date.now()
    ? job
    : null;
}

async function readWork(ctx: QueryCtx, ticket: Ticket) {
  const job = await active(ctx, ticket);
  if (!job) return null;
  const draft = await ctx.db.get("drafts", job.draft);
  if (!draft) throw Error("Draft missing");
  const { title, artist, style, idea, lines, revision } = draft;
  return job.kind === "lyrics"
    ? { ticket, title, artist, style, idea, previous: lines }
    : { ticket, title, artist, lines, revision, singer: job.singer };
}

// Lease validity depends on the clock. Never reuse a cached query result.
export const work = internalMutation({ args: ticket, handler: readWork });

export const claim = internalMutation({
  args: { kind },
  handler: async (ctx, { kind }) => {
    const ticket = await reserve(ctx, kind);
    return ticket && readWork(ctx, ticket);
  },
});

export const fail = internalMutation({
  args: ticket,
  handler: async (ctx, args) => {
    const job = await active(ctx, args);
    if (job) {
      await retry(ctx, job);
      await wake(ctx, job.kind, 5000);
    }
  },
});

export const finish = internalMutation({
  args: {
    ...ticket,
    lines: v.optional(v.array(line)),
    revision: v.optional(v.string()),
    mp3: v.optional(v.bytes()),
  },
  handler: async (ctx, args) => {
    const job = await active(ctx, args);
    if (!job) return false;
    const { lines, revision, mp3 } = args;
    if (job.kind === "lyrics") {
      if (
        !lines ||
        mp3 ||
        (revision !== undefined && !/^[a-f0-9]{64}$/.test(revision))
      )
        throw Error("Invalid draft");
      checkLines(lines, !!revision);
      await ctx.db.patch("drafts", job.draft, { lines, revision });
      await ctx.db.patch("jobs", job._id, { phase: "ready" });
      await wake(ctx, job.kind);
      return true;
    }
    if (
      !mp3 ||
      mp3.byteLength < 3 ||
      mp3.byteLength > 8 * 1024 * 1024 ||
      lines ||
      revision
    )
      throw Error("Invalid mix");
    // Playback can pin the last free slot while a render is in progress.
    const { cold, waitUntil } = await audioSlot(ctx);
    if (waitUntil !== undefined) {
      await wake(ctx, job.kind, waitUntil - Date.now());
      await ctx.db.patch("jobs", job._id, {
        phase: "queued",
        queued: waitUntil,
      });
      return false;
    }
    if (cold) {
      await ctx.storage.delete(cold.file!);
      await ctx.db.patch("jobs", cold._id, {
        phase: "evicted",
        file: undefined,
        pinnedUntil: undefined,
        lastPlay: undefined,
      });
    }
    const file = await ctx.storage.store(
      new Blob([mp3], { type: "audio/mpeg" }),
    );
    await ctx.db.patch("jobs", job._id, {
      phase: "ready",
      file,
      lastPlay: Date.now(),
    });
    await wake(ctx, job.kind);
    return true;
  },
});
