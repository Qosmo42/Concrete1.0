import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const style = v.union(
  v.literal("literal"),
  v.literal("keigo"),
  v.literal("phonetic"),
);
export const singer = v.union(
  v.literal(6000),
  v.literal(3003),
  v.literal(3013),
);
export const kind = v.union(v.literal("lyrics"), v.literal("audio"));
export const ticket = { id: v.id("jobs"), attempt: v.number() };
export const line = v.object({
  ja: v.string(),
  en: v.string(),
  start: v.optional(v.number()),
  end: v.optional(v.number()),
});

export const pack = {
  title: v.string(),
  artist: v.string(),
  revision: v.string(),
  backing: v.id("_storage"),
  notes: v.array(
    v.array(
      v.object({
        start_frame: v.number(),
        end_frame: v.number(),
        key: v.number(),
      }),
    ),
  ),
  groups: v.array(v.array(v.number())),
};
export default defineSchema({
  arrangements: defineTable(pack).index("by_song", ["title", "artist"]),
  limits: defineTable({
    owner: v.string(),
    since: v.number(),
    count: v.number(),
  }).index("by_owner", ["owner"]),
  drafts: defineTable({
    owner: v.string(),
    title: v.string(),
    artist: v.string(),
    idea: v.string(),
    style,
    key: v.string(),
    updated: v.number(),
    lines: v.optional(v.array(line)),
    revision: v.optional(v.string()),
    audio: v.optional(v.id("jobs")),
    writer: v.optional(v.id("jobs")),
  })
    .index("by_owner", ["owner", "updated"])
    .index("by_request", ["owner", "key"]),
  jobs: defineTable({
    kind,
    key: v.string(),
    draft: v.id("drafts"),
    singer: v.optional(singer),
    phase: v.union(
      v.literal("queued"),
      v.literal("working"),
      v.literal("ready"),
      v.literal("failed"),
      v.literal("evicted"),
    ),
    attempt: v.number(),
    failures: v.number(),
    deadline: v.number(),
    queued: v.number(),
    file: v.optional(v.id("_storage")),
    lastPlay: v.optional(v.number()),
    pinnedUntil: v.optional(v.number()),
  })
    .index("by_key", ["kind", "key"])
    .index("by_queue", ["kind", "phase", "queued"])
    .index("by_lease", ["kind", "phase", "deadline"])
    .index("by_lru", ["kind", "phase", "lastPlay"]),
});
