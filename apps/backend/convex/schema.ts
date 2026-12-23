import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { knobs, preset, profile, singer } from "./profiles";

export const arrangementFiles = v.object({
  score: v.id("_storage"),
  backing: v.id("_storage"),
});

export const variant = v.union(v.literal("japanese"), v.literal("alternate"));

const text = { ja: v.string(), en: v.string() };
export const song = v.object({
  title: v.string(),
  artist: v.string(),
  bpm: v.optional(v.number()),
  lines: v.array(
    v.object({
      ...text,
      source: v.optional(v.string()),
      start: v.number(),
      end: v.number(),
    }),
  ),
  edit: v.optional(v.number()),
  alternative: v.optional(v.object(text)),
});

export const route = v.object({
  provider: v.union(
    v.literal("fixture"),
    v.literal("local-model"),
    v.literal("gateway"),
  ),
  model: v.string(),
});
export const role = v.union(
  ...(
    [
      "producer",
      "literal",
      "keigo",
      "phonetic",
      "director",
      "editor",
      "singer",
    ] as const
  ).map((name) => v.literal(name)),
);
export const group = v.object({
  origin: v.optional(route),
  indices: v.array(v.number()),
  source: v.string(),
  target: v.number(),
  active: v.boolean(),
  locked: v.boolean(),
  pick: v.number(),
  feedback: v.optional(v.string()),
  avoid: v.optional(v.string()),
  choices: v.array(
    v.object({
      ...text,
      reading: v.string(),
      writer: v.string(),
      cost: v.optional(v.number()),
      romaji: v.optional(v.string()),
    }),
  ),
});
export const usage = {
  tokens: v.optional(v.number()),
  usd: v.optional(v.number()),
};
export const result = {
  groups: v.array(group),
  brief: v.string(),
  next: role,
  repair: v.number(),
  detail: v.string(),
};
export const requestPhase = v.union(
  v.literal("requested"),
  v.literal("approved"),
  v.literal("generating"),
  v.literal("ready"),
  v.literal("declined"),
);

export default defineSchema({
  songRequests: defineTable({
    owner: v.string(),
    title: v.string(),
    artist: v.string(),
    idea: v.string(),
    singer,
    profile: v.optional(profile),
    phase: requestPhase,
    openKey: v.optional(v.string()),
  })
    .index("by_owner", ["owner"])
    .index("by_open", ["openKey", "owner"])
    .index("by_phase", ["phase"]),
  customSingers: defineTable(preset).index("by_name", ["name"]),
  previews: defineTable({ key: v.string(), file: v.id("_storage") }).index(
    "by_key",
    ["key"],
  ),
  catalogue: defineTable({
    rank: v.number(),
    draft: v.optional(v.string()),
    title: v.string(),
    artist: v.string(),
    review: v.string(),
    studio: v.optional(v.id("studios")),
    phase: v.union(
      v.literal("blocked"),
      v.literal("idle"),
      v.literal("queued"),
      v.literal("done"),
    ),
    completed: v.number(),
    failed: v.number(),
    run: v.optional(v.id("runs")),
    base: v.optional(v.id("runs")),
    model: v.optional(v.string()),
  })
    .index("by_rank", ["rank"])
    .index("by_phase", ["phase", "rank"]),
  runs: defineTable({
    studio: v.id("studios"),
    profile: v.optional(profile),
    singer: v.optional(singer),
    knobs: v.optional(knobs),
    parent: v.optional(v.id("runs")),
    cacheKey: v.optional(v.string()),
    kind: v.optional(
      v.union(
        v.literal("build"),
        v.literal("lyrics"),
        v.literal("edit"),
        v.literal("batch"),
        v.literal("regenerate"),
        v.literal("singer"),
        v.literal("rewrite"),
        v.literal("choice"),
      ),
    ),
    route,
    sources: v.array(v.string()),
    focus: v.optional(v.number()),
    groups: v.array(group),
    brief: v.string(),
    role,
    repair: v.number(),
    retry: v.boolean(),
    status: v.union(
      v.literal("queued"),
      v.literal("running"),
      v.literal("failed"),
      v.literal("ready"),
      v.literal("draft"),
    ),
    started: v.number(),
    trace: v.array(
      v.object({
        role,
        detail: v.string(),
        ms: v.number(),
        failed: v.boolean(),
        ...usage,
      }),
    ),
    file: v.optional(v.id("_storage")),
    vocal: v.optional(v.id("_storage")),
    mixVersion: v.optional(v.number()),
  })
    .index("by_studio", ["studio"])
    .index("by_cache", ["cacheKey", "studio", "status"]),
  studios: defineTable({
    draft: v.optional(v.string()),
    edition: v.optional(v.string()),
    session: v.optional(v.id("runs")),
    locks: v.optional(v.array(v.number())),
    lockVersion: v.optional(v.number()),
    take: v.optional(v.id("runs")),
    root: v.string(),
    song,
    guide: v.id("_storage"),
    assets: v.optional(arrangementFiles),
    japanese: v.optional(v.id("_storage")),
    vocalRevision: v.optional(v.number()),
    alternate: v.optional(v.id("_storage")),
    revision: v.number(),
    rendering: v.optional(variant),
    failed: v.optional(variant),
  }).index("by_edition", ["edition"]),
});
