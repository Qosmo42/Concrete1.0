import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { result, route, usage } from "./schema";
import { getStudio, requireLocal } from "./studio";
import { paginationOptsValidator } from "convex/server";
import {
  defaultSinger,
  defaultsFor,
  knobs,
  preset,
  presets,
  validateKnobs,
  voiceKey,
  singer,
  singers,
  profile,
  profiles,
  type Profile,
} from "./profiles";
import type { Route } from "./routes";
import { requireRoute, routes } from "./routes";

export const ticket = { id: v.id("runs"), step: v.number() };
const expected = v.union(v.id("runs"), v.null());
const busy = (run?: Doc<"runs">) =>
  run?.status === "running" || run?.status === "queued";
function recent(ctx: QueryCtx, studio: Id<"studios">) {
  return ctx.db
    .query("runs")
    .withIndex("by_studio", (q) => q.eq("studio", studio))
    .order("desc");
}

function summary(run: Doc<"runs">) {
  const calls = run.trace.filter(
    (t) => t.role !== "director" && t.role !== "singer",
  );
  const total = (field: "usd" | "tokens") =>
    calls.some((t) => t[field] === undefined)
      ? null
      : calls.reduce((sum, t) => sum + t[field]!, 0);
  const picks =
    run.status === "ready" || run.status === "draft"
      ? run.groups.map((g) => g.choices[g.pick])
      : [];
  return {
    id: run._id,
    created: run._creationTime,
    parent: run.parent,
    kind: run.kind,
    profile: run.profile,
    singer: run.singer ?? defaultSinger,
    playable: !!run.file && run.status === "ready",
    route: run.route,
    status: run.status,
    focus: run.focus,
    repair: run.repair,
    ms: run.trace.reduce((sum, t) => sum + t.ms, 0),
    tokens: run.route.provider === "fixture" ? 0 : total("tokens"),
    usd: run.route.provider === "gateway" ? total("usd") : 0,
    fit: picks.length ? Math.max(...picks.map((c) => c.cost!)) : null,
    sample: picks.map((c) => c.ja),
  };
}

export const history = query({
  args: { studio: v.id("studios"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { studio, paginationOpts }) => {
    requireLocal();
    const page = await recent(ctx, studio).paginate(paginationOpts);
    return { ...page, page: page.page.map(summary) };
  },
});

async function state(ctx: QueryCtx, id?: Id<"studios">) {
  requireLocal();
  const studio = await getStudio(ctx, id);
  if (!studio) throw new ConvexError("No score installed.");
  const latest = studio.session
    ? await ctx.db.get("runs", studio.session)
    : await recent(ctx, studio._id).first();
  const take =
    studio.take &&
    (studio.take === latest?._id
      ? latest
      : await ctx.db.get("runs", studio.take));
  // Locks are workspace edits. A historical build retains its original selection.
  if (take && studio.locks)
    for (const g of take.groups) g.locked = studio.locks.includes(g.indices[0]);
  return {
    studio,
    latest: !studio.session && latest?.kind === "batch" ? null : latest,
    take,
  };
}

const songId = v.optional(v.id("studios"));
export const saveSinger = mutation({
  args: preset,
  handler: async (ctx, args) => {
    requireLocal();
    validateKnobs(args.knobs);
    const name = args.name.trim();
    if (!name || name.length > 40)
      throw new ConvexError("Use a singer name of 1 to 40 characters.");
    const existing = await ctx.db
      .query("customSingers")
      .withIndex("by_name", (q) => q.eq("name", name))
      .first();
    if (existing || presets.some((p) => p.name === name))
      throw new ConvexError("A singer with that name already exists.");
    await ctx.db.insert("customSingers", { ...args, name });
  },
});

export const current = query({
  args: { studio: songId },
  handler: async (ctx, args) => {
    const { studio, take, latest } = await state(ctx, args.studio);
    return {
      studio: studio._id,
      profiles,
      singers: singers.map((s) => ({ ...s, defaults: defaultsFor(s.id) })),
      presets,
      customSingers: (
        await ctx.db.query("customSingers").withIndex("by_name").collect()
      ).map(({ name, singer, knobs }) => ({ name, singer, knobs })),
      routes: routes(),
      lockVersion: studio.lockVersion ?? 0,
      latest: latest
        ? {
            id: latest._id,
            profile: latest.profile,
            singer: latest.singer ?? defaultSinger,
            knobs: latest.knobs,
            kind: latest.kind,
            status: latest.status,
            role: latest.role,
            route: latest.route,
            trace: latest.trace,
            brief: latest.brief,
            focus: latest.focus,
            sources: latest.sources,
            groups: latest.status === "draft" ? latest.groups : undefined,
          }
        : null,
      take: take?.file
        ? {
            id: take._id,
            profile: take.profile,
            singer: take.singer ?? defaultSinger,
            knobs: take.knobs,
            groups: take.groups,
            sources: take.sources,
            route: take.route,
            url: await ctx.storage.getUrl(take.file),
          }
        : null,
    };
  },
});

const selection = {
  studio: songId,
  expected,
  lockVersion: v.optional(v.number()),
};
type State = Awaited<ReturnType<typeof state>>;
function editable(
  { studio, latest }: State,
  args: { expected: Id<"runs"> | null; lockVersion?: number },
) {
  if (
    busy(latest ?? undefined) ||
    (latest?._id ?? null) !== args.expected ||
    (args.lockVersion ?? 0) !== (studio.lockVersion ?? 0)
  )
    throw new ConvexError("Workshop changed. Refresh and retry.");
}

async function select(
  ctx: MutationCtx,
  studio: Doc<"studios">,
  id: Id<"runs">,
) {
  if (studio.take !== id || studio.session !== id)
    await ctx.db.patch("studios", studio._id, {
      take: id,
      locks: undefined,
      session: id,
      lockVersion: (studio.lockVersion ?? 0) + 1,
    });
  return id;
}

export const open = mutation({
  args: { ...selection, id: v.id("runs") },
  handler: async (ctx, args) => {
    const room = await state(ctx, args.studio);
    editable(room, args);
    const run = await ctx.db.get("runs", args.id);
    if (run?.status === "draft" && run.studio === room.studio._id) {
      await ctx.db.patch("studios", room.studio._id, { session: run._id });
      return run._id;
    }
    if (!run?.file || run.status !== "ready" || run.studio !== room.studio._id)
      throw new ConvexError("This build is not playable for this song.");
    return select(ctx, room.studio, run._id);
  },
});

const inputs = {
  studio: songId,
  sources: v.array(v.string()),
  route,
  profile: v.optional(profile),
  singer: v.optional(singer),
};
type BuildInputs = {
  sources: string[];
  route: Route;
  profile?: Profile;
  singer?: Doc<"runs">["singer"];
  knobs?: Doc<"runs">["knobs"];
};

function changesVoiceOnly(take: State["take"], args: BuildInputs) {
  return (
    !!take &&
    (take.singer ?? defaultSinger) !== (args.singer ?? defaultSinger) &&
    (take.profile ?? "literal") === (args.profile ?? "literal") &&
    take.route.provider === args.route.provider &&
    take.route.model === args.route.model &&
    take.sources.length === args.sources.length &&
    take.sources.every((line, i) => line === args.sources[i].trim())
  );
}

// Never send private drafts to the gateway or override custom English lyrics.
export function draftBrief(studio: Doc<"studios">, args: BuildInputs) {
  if (
    !studio.draft ||
    args.route.provider !== "local-model" ||
    !studio.song.lines.every(
      (line, i) => (line.source ?? line.en).trim() === args.sources[i]?.trim(),
    )
  )
    return "";
  return (
    "Adapt this Japanese parody draft to the requested profile and phrase lengths: " +
    studio.draft
  );
}

// Older takes remain playable, but must not supply vocals for a new mix.
const mixVersion = 3;

export async function keyFor(
  { studio, take }: Pick<State, "studio" | "take">,
  args: BuildInputs,
) {
  // Bump the pipeline string whenever prompts, fit rules, voice or mix settings change.
  const spec = [
    `ja/prompt-2/fit-1/s0-${args.singer ?? defaultSinger}-0.17.1/mix-${mixVersion}`,
    studio.edition ?? studio._id,
    args.profile ?? "literal",
    args.route.provider,
    args.route.model,
    args.sources.map((s) => s.trim()),
    take?.groups
      .filter((g) => g.locked)
      .map((g) => [
        // Position is implied by the edition and source array. A new repeat must not change the key twice.
        g.source,
        g.target,
        g.choices[g.pick].ja,
        g.choices[g.pick].reading,
        g.choices[g.pick].en,
      ])
      .sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)) ?? [],
  ];
  if (args.knobs) spec.push("voice:" + voiceKey(args.knobs));
  const brief = draftBrief(studio, args);
  if (brief) spec.push(brief);
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(spec)),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export async function hit(
  ctx: QueryCtx,
  studio: Id<"studios">,
  key: string,
  matchLyrics?: State["take"],
) {
  const run = await ctx.db
    .query("runs")
    .withIndex("by_cache", (q) =>
      q.eq("cacheKey", key).eq("studio", studio).eq("status", "ready"),
    )
    .order("desc")
    .first();
  if (!run?.file) return null;
  // Regeneration or a phrase edit can change the words under the same profile.
  if (matchLyrics) {
    const lyrics = (r: Doc<"runs">) =>
      r.groups.map((g) => {
        const { ja, reading, en } = g.choices[g.pick];
        return [g.indices, ja, reading, en];
      });
    if (JSON.stringify(lyrics(run)) !== JSON.stringify(lyrics(matchLyrics)))
      return null;
  }
  return run._id;
}

export async function inFlight(
  ctx: QueryCtx,
  studio: Id<"studios">,
  key: string,
) {
  for (const status of ["queued", "running"] as const) {
    const active = await ctx.db
      .query("runs")
      .withIndex("by_cache", (q) =>
        q.eq("cacheKey", key).eq("studio", studio).eq("status", status),
      )
      .first();
    if (active) return true;
  }
  return false;
}

export const cached = query({
  args: inputs,
  handler: async (ctx, args) => {
    const room = await state(ctx, args.studio);
    const voiceOnly = changesVoiceOnly(room.take, args);
    const key = await keyFor(room, args);
    const id = await hit(
      ctx,
      room.studio._id,
      key,
      voiceOnly ? room.take : undefined,
    );
    return {
      voiceOnly,
      id,
      pending: !id && (await inFlight(ctx, room.studio._id, key)),
    };
  },
});

export async function schedule(ctx: MutationCtx, id: Id<"runs">, step: number) {
  await ctx.scheduler.runAfter(0, internal.agents.run, { id, step });
  await ctx.scheduler.runAfter(150_000, internal.workshop.finish, {
    id,
    step,
    error: "Step timed out",
  });
}

export const start = mutation({
  args: {
    ...inputs,
    ...selection,
    force: v.optional(v.boolean()),
    lyricsOnly: v.optional(v.boolean()),
    voiceOnly: v.optional(v.boolean()),
    focus: v.optional(v.number()),
    choice: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const room = await state(ctx, args.studio);
    const { studio, take, latest } = room;
    const { focus, choice } = args;
    const audition = choice !== undefined;
    if (args.lyricsOnly && (audition || args.voiceOnly))
      throw new ConvexError("Choose writing or singing, not both.");
    const voiceOnly =
      !args.lyricsOnly &&
      !args.force &&
      focus === undefined &&
      !audition &&
      changesVoiceOnly(take, args);
    // A voice-only preview does not request consent for a paid writing call.
    if (args.voiceOnly && !voiceOnly)
      throw new ConvexError(
        "Lyrics changed. Check the current build and retry.",
      );
    const cacheKey =
      focus === undefined && !audition ? await keyFor(room, args) : undefined;
    if (cacheKey && latest?.cacheKey === cacheKey && busy(latest))
      return latest._id;
    editable(room, args);
    const sources = (
      focus !== undefined && take ? take.sources : args.sources
    ).map((s) => s.trim());
    if (
      sources.length !== studio.song.lines.length ||
      sources.some((s) => !s || s.length > 240 || /[\r\n]/.test(s))
    )
      throw new ConvexError("Enter one short English line per phrase.");
    const groups = take?.groups ?? [];
    if (focus !== undefined || audition) {
      const target = groups.find((g) => g.indices[0] === focus);
      if (!target || target.locked)
        throw new ConvexError("Select an unlocked phrase.");
      for (const g of groups) g.active = g === target;
      if (audition) {
        if (!Number.isInteger(choice) || !target.choices[choice])
          throw new ConvexError("Invalid take.");
        target.pick = choice;
      } else {
        target.avoid = target.choices[target.pick].reading;
        target.choices = [];
        target.pick = 0;
      }
    } else if (!voiceOnly) {
      const fixed = groups.filter((g) => g.locked).flatMap((g) => g.indices);
      if (
        fixed.length === sources.length ||
        fixed.some((i) => sources[i] !== take?.sources[i])
      )
        throw new ConvexError("Unlock the phrase before changing it.");
    }
    let saved: Doc<"runs"> | null = null;
    if (cacheKey && !args.force) {
      const found = await hit(
        ctx,
        studio._id,
        cacheKey,
        voiceOnly ? take : undefined,
      );
      if (found && !args.lyricsOnly) return select(ctx, studio, found);
      if (found) saved = await ctx.db.get("runs", found);
    }
    if (!saved && cacheKey && (await inFlight(ctx, studio._id, cacheKey)))
      throw new ConvexError("The local queue is already building this mix.");
    const singOnly = audition || voiceOnly;
    const selected = singOnly ? take!.route : args.route;
    if (!singOnly && !saved) requireRoute(selected);
    const id = await ctx.db.insert("runs", {
      studio: studio._id,
      cacheKey,
      profile: singOnly ? take?.profile : (args.profile ?? "literal"),
      singer:
        (focus !== undefined ? take?.singer : args.singer) ?? defaultSinger,
      knobs: focus !== undefined ? take?.knobs : undefined,
      parent: saved?._id ?? take?._id,
      kind: args.lyricsOnly
        ? "lyrics"
        : voiceOnly
          ? "singer"
          : audition
            ? "choice"
            : focus !== undefined
              ? "rewrite"
              : args.force
                ? "regenerate"
                : "build",
      sources,
      groups: saved?.groups ?? groups,
      route: selected,
      focus,
      status: saved ? "draft" : "queued",
      role: saved ? "editor" : singOnly ? "singer" : "producer",
      started: Date.now(),
      retry: false,
      repair: 0,
      brief:
        saved?.brief ??
        (singOnly || focus !== undefined
          ? (take?.brief ?? "")
          : draftBrief(studio, args)),
      trace: [],
    });
    await ctx.db.patch("studios", studio._id, { session: id });
    if (!saved) await schedule(ctx, id, 0);
    return id;
  },
});

export const fromScore = mutation({
  args: selection,
  handler: async (ctx, args) => {
    const room = await state(ctx, args.studio);
    editable(room, args);
    const { studio } = room;
    const id = await ctx.db.insert("runs", {
      studio: studio._id,
      kind: "edit",
      role: "director",
      status: "queued",
      sources: studio.song.lines.map((l) => (l.source ?? l.en).trim()),
      route: { provider: "fixture", model: "prepared" },
      brief: "Hand edit from the song score.",
      groups: [],
      started: Date.now(),
      repair: 0,
      retry: false,
      trace: [],
    });
    await ctx.db.patch("studios", studio._id, { session: id });
    await schedule(ctx, id, 0);
    return id;
  },
});

// A fitted draft has no audio. Editing and singing both fork it, never mutate it.
export const perform = mutation({
  args: {
    ...selection,
    base: v.id("runs"),
    singer: v.optional(singer),
    knobs: v.optional(knobs),
    edits: v.optional(
      v.array(
        v.object({ ja: v.string(), reading: v.string(), en: v.string() }),
      ),
    ),
  },
  handler: async (ctx, args) => {
    const room = await state(ctx, args.studio);
    editable(room, args);
    const { studio, take, latest } = room;
    const original =
      args.base === take?._id ? take : await ctx.db.get("runs", args.base);
    if (
      !original ||
      original.studio !== studio._id ||
      (original._id !== take?._id &&
        (original.status !== "draft" ||
          (original._id !== latest?._id &&
            !(latest?.status === "failed" && latest.parent === original._id))))
    )
      throw new ConvexError("Reopen the lyrics before continuing.");
    const { edits, singer: voice } = args;
    if (!!edits === (voice !== undefined) || (edits && args.knobs))
      throw new ConvexError("Choose either lyrics or a singer.");
    if (args.knobs) validateKnobs(args.knobs);
    const settings =
      voice !== undefined &&
      voiceKey(args.knobs) === voiceKey(defaultsFor(voice))
        ? undefined
        : args.knobs;
    const groups = original.groups;
    let cacheKey: string | undefined;
    if (edits) {
      if (edits.length !== groups.length)
        throw new ConvexError("Supply every phrase.");
      for (const [i, g] of groups.entries()) {
        const old = g.choices[g.pick];
        const ja = edits[i].ja.trim(),
          reading = edits[i].reading.trim(),
          en = edits[i].en.trim();
        g.active = old.ja !== ja || old.en !== en || old.reading !== reading;
        if (!g.active) continue;
        if (g.locked)
          throw new ConvexError("Unlock the phrase before editing.");
        if (
          [ja, en, reading].some(
            (s) => !s || s.length > 160 || /[\r\n]/.test(s),
          )
        )
          throw new ConvexError(
            "Fill in all three fields for line " + (g.indices[0] + 1) + ".",
          );
        g.choices = [{ ja, reading, en, writer: "manual" }];
        g.pick = 0;
      }
      if (!groups.some((g) => g.active)) return original._id;
    } else {
      if (
        original.file &&
        original.mixVersion === mixVersion &&
        voiceKey(original.knobs) === voiceKey(settings) &&
        (original.singer ?? defaultSinger) === voice
      )
        return select(ctx, studio, original._id);
      if (
        original.cacheKey &&
        original.focus === undefined &&
        !groups.some((g) => g.locked || g.choices[g.pick].writer === "manual")
      ) {
        cacheKey = await keyFor(
          { studio, take: null },
          {
            sources: original.sources,
            profile: original.profile,
            route: original.route,
            singer: voice,
            knobs: settings,
          },
        );
        const found = await hit(ctx, studio._id, cacheKey, original);
        if (found) return select(ctx, studio, found);
        if (await inFlight(ctx, studio._id, cacheKey))
          throw new ConvexError("This mix is already being made.");
      }
    }
    const id = await ctx.db.insert("runs", {
      studio: studio._id,
      parent: original._id,
      kind: edits ? "edit" : "singer",
      sources: original.sources,
      groups,
      brief: original.brief,
      profile: original.profile,
      route: original.route,
      singer: edits ? original.singer : voice,
      knobs: edits ? original.knobs : settings,
      cacheKey,
      role: edits ? "director" : "singer",
      status: "queued",
      started: Date.now(),
      retry: false,
      repair: 0,
      trace: [],
    });
    await ctx.db.patch("studios", studio._id, { session: id });
    await schedule(ctx, id, 0);
    return id;
  },
});

export const lock = mutation({
  args: {
    ...selection,
    focus: v.number(),
    locked: v.boolean(),
  },
  handler: async (ctx, args) => {
    const room = await state(ctx, args.studio);
    editable(room, args);
    const { studio, take } = room;
    const group = take?.groups.find((g) => g.indices[0] === args.focus);
    if (!take || !group) throw new ConvexError("Unknown phrase.");
    group.locked = args.locked;
    await ctx.db.patch("studios", studio._id, {
      lockVersion: (studio.lockVersion ?? 0) + 1,
      locks: take.groups.filter((g) => g.locked).map((g) => g.indices[0]),
    });
  },
});

export function readingsFor(run: Doc<"runs">) {
  return run.sources.map((_, i) => {
    const g = run.groups.find((g) => g.indices.includes(i))!;
    return g.choices[g.pick].reading;
  });
}

export const claim = internalMutation({
  args: ticket,
  handler: async (ctx, { id, step }) => {
    requireLocal();
    const run = await ctx.db.get("runs", id);
    if (!run || run.status !== "queued" || run.trace.length !== step)
      return null;
    const studio = await ctx.db.get("studios", run.studio);
    if (!studio) return null;
    await ctx.db.patch("runs", id, { status: "running" });
    // A reviewed edit can have a draft between the singer and the source vocal.
    const needsCache =
      run.focus !== undefined ||
      run.groups.some((g) => g.locked) ||
      run.kind === "singer";
    let take =
      needsCache && run.parent ? await ctx.db.get("runs", run.parent) : null;
    if (
      take?.status === "draft" &&
      take.parent &&
      (take.kind === "edit" ||
        take.focus !== undefined ||
        take.groups.some((g) => g.locked))
    )
      take = await ctx.db.get("runs", take.parent);
    const source =
      take?.file &&
      take.mixVersion === mixVersion &&
      voiceKey(take.knobs) === voiceKey(run.knobs) &&
      (take.singer ?? defaultSinger) === (run.singer ?? defaultSinger)
        ? take
        : null;
    return {
      run,
      root: studio.root,
      edition: studio.edition,
      assets: studio.assets,
      stem: source?.vocal
        ? { file: source.vocal, readings: readingsFor(source) }
        : null,
      // A take made before the storage upgrade still has a disk-only cache.
      cache:
        source && !source.vocal
          ? source._id + "-" + (source.trace.length - 1)
          : null,
    };
  },
});

export const active = internalQuery({
  args: ticket,
  handler: async (ctx, { id, step }) => {
    const run = await ctx.db.get("runs", id);
    if (run?.status !== "running" || run.trace.length !== step) return false;
    requireRoute(run.route);
    return true;
  },
});

export const finish = internalMutation({
  args: {
    ...ticket,
    ...usage,
    error: v.optional(v.string()),
    result: v.optional(v.object(result)),
    file: v.optional(v.id("_storage")),
    vocal: v.optional(v.id("_storage")),
  },
  handler: async (
    ctx,
    { id, step, result, file, vocal, error, tokens, usd },
  ) => {
    const run = await ctx.db.get("runs", id);
    if (
      !run ||
      !busy(run) ||
      run.trace.length !== step ||
      (!error &&
        (run.status !== "running" || (run.role === "singer" ? !file : !result)))
    ) {
      if (file && file !== run?.file) await ctx.storage.delete(file);
      if (vocal && vocal !== run?.vocal) await ctx.storage.delete(vocal);
      return;
    }
    const now = Date.now();
    const trace = [
      ...run.trace,
      {
        role: run.role,
        detail: error ?? result?.detail ?? "Mix ready",
        failed: !!error,
        ms: now - run.started,
        tokens,
        usd,
      },
    ];
    if (file) {
      const studio = await ctx.db.get("studios", run.studio);
      if (!studio) {
        await ctx.storage.delete(file);
        if (vocal) await ctx.storage.delete(vocal);
        return;
      }
      if (run.kind === "batch")
        await ctx.scheduler.runAfter(0, internal.batch.advance, {});
      else
        await ctx.db.patch("studios", run.studio, {
          take: id,
          locks: undefined,
        });
      await ctx.db.patch("runs", id, {
        trace,
        status: "ready",
        file,
        vocal,
        mixVersion,
      });
      return;
    }
    // Do not repeat a potentially billed call. Targeted fit repairs are separate steps.
    if (
      error &&
      (run.kind === "edit" ||
        run.retry ||
        run.route.provider === "gateway" ||
        (run.role === "director" && run.repair >= 2))
    ) {
      await ctx.db.patch("runs", id, { trace, status: "failed" });
      if (run.kind === "batch")
        await ctx.scheduler.runAfter(0, internal.batch.advance, {});
      return;
    }
    if (
      result?.next === "singer" &&
      (run.kind === "lyrics" || run.kind === "edit")
    ) {
      await ctx.db.patch("runs", id, {
        trace,
        status: "draft",
        groups: result.groups,
        brief: result.brief,
      });
      return;
    }
    await ctx.db.patch("runs", id, {
      trace,
      status: "queued",
      started: now,
      retry: !!error,
      ...(result
        ? {
            role: result.next,
            groups: result.groups,
            repair: result.repair,
            brief: result.brief,
          }
        : {}),
    });
    await schedule(ctx, id, trace.length);
  },
});
