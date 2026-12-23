import { ConvexError, v, type Infer } from "convex/values";

// VOICEVOX s0.vvm 0.17.1: Ritsu predicts the score, these styles decode it.
export const singers = [
  { id: 6000, name: "Namine Ritsu", credit: "波音リツ" },
  { id: 3003, name: "Zundamon", credit: "ずんだもん" },
  { id: 3002, name: "Shikoku Metan", credit: "四国めたん" },
  { id: 3013, name: "Aoyama Ryusei", credit: "青山龍星" },
  { id: 3008, name: "Kasukabe Tsumugi", credit: "春日部つむぎ" },
  { id: 3010, name: "Amehare Hau", credit: "雨晴はう" },
  { id: 3011, name: "Kurono Takehiro", credit: "玄野武宏" },
  { id: 3012, name: "Shirakami Kotaro", credit: "白上虎太郎" },
] as const;
export const defaultSinger = singers[0].id;
export const singer = v.union(...singers.map(({ id }) => v.literal(id)));

export const knobs = v.object({
  brightness: v.number(),
  body: v.number(),
  expression: v.number(),
  vibrato: v.number(),
  tuning: v.number(),
  reverb: v.number(),
});
export type Knobs = Infer<typeof knobs>;
export const preset = { name: v.string(), singer, knobs };
type Singer = Infer<typeof singer>;

export function defaultsFor(id: Singer): Knobs {
  return {
    brightness: 50,
    body: 50,
    expression: 50,
    vibrato: id === 3002 ? 75 : id === 3013 ? 70 : id === 3010 ? 25 : 0,
    tuning: id === 3012 ? 100 : 84,
    reverb: 0,
  };
}

export function validateKnobs(values: Knobs) {
  if (
    Object.values(values).some((n) => !Number.isInteger(n) || n < 0 || n > 100)
  )
    throw new ConvexError(
      "Voice controls must be whole numbers from 0 to 100.",
    );
}

// Stable order for cache identity, independent of client object key order.
export function voiceKey(values?: Knobs) {
  return (
    values &&
    [
      values.brightness,
      values.body,
      values.expression,
      values.vibrato,
      values.tuning,
      values.reverb,
    ].join(":")
  );
}

export const presets = [
  {
    name: "Pop Idol",
    singer: 6000,
    knobs: {
      brightness: 70,
      body: 46,
      expression: 70,
      vibrato: 30,
      tuning: 94,
      reverb: 23,
    },
  },
  {
    name: "Jazz Crooner",
    singer: 3011,
    knobs: {
      brightness: 35,
      body: 75,
      expression: 45,
      vibrato: 40,
      tuning: 62,
      reverb: 32,
    },
  },
  {
    name: "Enka Legend",
    singer: 3002,
    knobs: {
      brightness: 43,
      body: 64,
      expression: 88,
      vibrato: 95,
      tuning: 72,
      reverb: 43,
    },
  },
  {
    name: "Anime Hero",
    singer: 3003,
    knobs: {
      brightness: 76,
      body: 42,
      expression: 85,
      vibrato: 15,
      tuning: 91,
      reverb: 16,
    },
  },
  {
    name: "Dreamy Ballad",
    singer: 3010,
    knobs: {
      brightness: 57,
      body: 54,
      expression: 32,
      vibrato: 42,
      tuning: 78,
      reverb: 67,
    },
  },
  {
    name: "Neon Robot",
    singer: 3012,
    knobs: {
      brightness: 62,
      body: 37,
      expression: 0,
      vibrato: 0,
      tuning: 100,
      reverb: 30,
    },
  },
] satisfies { name: string; singer: Singer; knobs: Knobs }[];

export const profiles = [
  {
    id: "literal",
    name: "Literal Disaster",
    direction: "Turn every metaphor into an absurd physical event.",
  },
  {
    id: "keigo",
    name: "Corporate Keigo",
    direction:
      "Turn romance into formal Japanese office procedures and approvals.",
  },
  {
    id: "phonetic",
    name: "Phonetic Chaos",
    direction: "Echo English sounds with unrelated but real Japanese words.",
  },
  {
    id: "anime",
    name: "Anime Protagonist",
    direction:
      "Treat the smallest problem like the final battle of an epic adventure.",
  },
  {
    id: "samurai",
    name: "Shakespearean Samurai",
    direction:
      "Make a grand, archaic Japanese oath in the court of a feudal lord.",
  },
  {
    id: "unhinged",
    name: "Unhinged",
    direction:
      "Escalate one ridiculous surreal misunderstanding with each line.",
  },
] as const;

export type Profile = (typeof profiles)[number]["id"];
export const profile = v.union(...profiles.map((p) => v.literal(p.id)));
export const direction = (id: Profile) =>
  profiles.find((p) => p.id === id)!.direction;
