import { z } from "zod";
export const MUSIC_CLIENT_ID = "a31a5051e2e64f7eb7cd70c5edb5a5f5";
export const MUSIC_CALLBACK = "https://mickeyradio.com/api/public/spotify/callback";
export const MUSIC_SCOPES = [
  "user-read-private",
  "user-read-email",
  "user-read-playback-state",
  "user-read-currently-playing",
  "user-modify-playback-state",
  "playlist-read-private",
  "playlist-modify-private",
  "streaming",
  "user-library-read",
];
export const categories = ["favorite", "familiar", "forgotten", "discovery", "wildcard"] as const;
export type MusicCategory = (typeof categories)[number];
export const categoryNames: Record<MusicCategory, string> = {
  favorite: "Established favorites",
  familiar: "Familiar music",
  forgotten: "Forgotten favorites",
  discovery: "Deep cuts & discoveries",
  wildcard: "Wildcard discoveries",
};
const names = z.array(z.string().trim().min(1).max(100)).max(100).default([]);
export const distributionSchema = z
  .object({
    favorite: z.number().min(0).max(100),
    familiar: z.number().min(0).max(100),
    forgotten: z.number().min(0).max(100),
    discovery: z.number().min(0).max(100),
    wildcard: z.number().min(0).max(100),
  })
  .refine(
    (d) => Math.abs(Object.values(d).reduce((a, b) => a + b, 0) - 100) < 0.01,
    "Mix percentages must total 100.",
  );
export const balanced = { favorite: 40, familiar: 25, forgotten: 15, discovery: 15, wildcard: 5 };
export const musicConfigSchema = z.object({
  distribution: distributionSchema.default(balanced),
  track_count: z.number().int().min(1).max(300).default(150),
  artist_gap: z.number().int().min(0).max(30).default(8),
  variety: z.enum(["similar", "balanced", "maximum"]).default("balanced"),
  allow_explicit: z.boolean().default(false),
  skip_disliked: z.boolean().default(true),
  favorite_artists: names,
  blocked_artists: names,
  genres: names,
  blocked_genres: names,
  decades: z.array(z.number().int().min(1900).max(2030)).max(14).default([]),
  moods: names,
});
export type MusicConfig = z.infer<typeof musicConfigSchema>;
// Shown by the web's "Shape my music" form and sent to the phone, so both offer the same choices.
export const mixPresets: Record<string, MusicConfig["distribution"]> = {
  "All Favorites": { favorite: 100, familiar: 0, forgotten: 0, discovery: 0, wildcard: 0 },
  "Mostly Familiar": { favorite: 50, familiar: 30, forgotten: 15, discovery: 5, wildcard: 0 },
  Balanced: balanced,
  Adventurous: { favorite: 20, familiar: 20, forgotten: 10, discovery: 40, wildcard: 10 },
  "Surprise Me": { favorite: 15, familiar: 15, forgotten: 10, discovery: 40, wildcard: 20 },
};
export const varietyNames: Record<MusicConfig["variety"], string> = {
  similar: "Similar music together",
  balanced: "Balanced variety",
  maximum: "Maximum variety",
};
export const musicPreferenceLabels = {
  distribution: "Fine-tune category percentages (must total 100)",
  track_count: "Tracks per mix",
  artist_gap: "Artist spacing (tracks)",
  variety: "Genre variety",
  allow_explicit: "Allow explicit songs",
  skip_disliked: "Skip a disliked song immediately",
  favorite_artists: "Favorite artists",
  blocked_artists: "Blocked artists (collaborators are blocked too)",
  genres: "Include these genres (blank means any genre)",
  blocked_genres: "Never include these genres",
  moods: "Include these moods (blank means any mood)",
  decades: "Decades (blank means any decade)",
} satisfies Record<keyof MusicConfig, string>;
export const musicSourceNames: Record<string, string> = {
  musicbrainz: "MusicBrainz (CC0)",
  csv_import: "Independent import",
  spotify_library: "Reviewed Spotify Liked Song",
  user_input: "Explicit user input",
};
export const candidateInput = z.object({
  title: z.string().trim().min(1).max(300),
  artist: z.string().trim().min(1).max(300),
  album: z.string().trim().max(300).default(""),
  genres: names,
  decade: z.number().int().min(1900).max(2030).nullable().default(null),
  moods: names,
  category: z.enum(categories).default("familiar"),
  explicit_content: z.boolean().nullable().default(null),
  duration_ms: z.number().int().min(1000).max(7200000).nullable().default(null),
  source: z.enum(["user_input", "csv_import", "musicbrainz", "spotify_library"]).default("user_input"),
  source_id: z.string().max(100).nullable().default(null),
});
export type MusicCandidate = z.infer<typeof candidateInput> & {
  id: string;
  loved: boolean;
  excluded: boolean;
  snoozed_until: string | null;
  spotify_id: string | null;
  resolved_at: string | null;
  resolution_status: string;
  selected_count: number;
  last_selected_at: string | null;
  duration_source?: "independent" | "spotify" | "unknown";
};
export const feedbackInput = z.object({
  id: z.string().uuid(),
  action: z.enum([
    "up",
    "unlike",
    "down",
    "love",
    "snooze",
    "exclude",
    "restore",
    "familiar",
    "discovery",
    "skip",
  ]),
  days: z.number().int().min(1).max(365).default(30),
});
export const stationInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(100),
  description: z.string().max(500).default(""),
  config: musicConfigSchema,
  favorite: z.boolean().default(false),
  refresh_days: z.number().int().min(1).max(30).nullable().default(null),
});
export const generateInput = z.object({
  station_id: z.string().uuid().optional(),
  minutes: z.number().int().min(1).max(600).optional(),
});
export const commandInput = z.object({
  command: z.enum(["radio", "play", "pause", "next", "previous", "seek", "transfer"]),
  device_id: z.string().min(1).max(200).optional(),
  station_id: z.string().uuid().optional(),
  mix_id: z.string().uuid().optional(),
  position_ms: z.number().int().min(0).max(7200000).optional(),
  play: z.boolean().optional(),
});
export const normalizeMusic = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export const candidateKey = (title: string, artist: string) =>
  `${normalizeMusic(artist)}|${normalizeMusic(title)}`;
export const presetConfigs = [
  ["supermix", "My Supermix", "Your favorites, forgotten gems and new horizons.", balanced],
  [
    "comfort",
    "Comfort Radio",
    "Familiar music, without the same handful on repeat.",
    { favorite: 65, familiar: 25, forgotten: 10, discovery: 0, wildcard: 0 },
  ],
  [
    "discovery",
    "Discovery Radio",
    "A little further beyond your everyday.",
    { favorite: 10, familiar: 10, forgotten: 10, discovery: 55, wildcard: 15 },
  ],
  [
    "time-machine",
    "Time Machine",
    "Bring your forgotten favorites back into rotation.",
    { favorite: 20, familiar: 20, forgotten: 50, discovery: 10, wildcard: 0 },
  ],
  [
    "deep-cuts",
    "Deep Cuts",
    "Explore beyond the obvious favorites.",
    { favorite: 10, familiar: 10, forgotten: 10, discovery: 65, wildcard: 5 },
  ],
  ["high-energy", "High Energy", "Music you explicitly tag as energetic.", balanced],
  [
    "evening",
    "Evening Drive",
    "A softer landing at the end of the day.",
    { favorite: 40, familiar: 35, forgotten: 15, discovery: 10, wildcard: 0 },
  ],
  ["decades", "Decade Radio", "Choose the decades that feel like you.", balanced],
  ["genres", "Genre Radio", "Your chosen styles, with room to move.", balanced],
  [
    "surprise",
    "Surprise Me",
    "Maximum variety and a bigger dose of discovery.",
    { favorite: 15, familiar: 15, forgotten: 10, discovery: 40, wildcard: 20 },
  ],
] as const;
export function excludedReason(c: MusicCandidate, config: MusicConfig, now: number): string | null {
  if (c.excluded) return "Explicit song exclusion";
  if (c.snoozed_until && Date.parse(c.snoozed_until) > now) return "Snoozed";
  // All credited collaborators are checked, not just the lead name.
  const credits = [c.artist, ...c.artist.split(/\s+(?:feat\.?|ft\.?|with|&|and)\s+|\s*,\s*/i)].map(
    normalizeMusic,
  );
  if (config.blocked_artists.some((a) => credits.includes(normalizeMusic(a))))
    return "Blocked artist or collaborator";
  if (config.blocked_genres.some((g) => c.genres.map(normalizeMusic).includes(normalizeMusic(g))))
    return "Excluded genre";
  if (!config.allow_explicit && c.explicit_content !== false)
    return "Explicit status is explicit or unknown";
  if (
    config.genres.length &&
    !c.genres.some((g) => config.genres.map(normalizeMusic).includes(normalizeMusic(g)))
  )
    return "Outside station genres";
  if (config.decades.length && (!c.decade || !config.decades.includes(c.decade)))
    return "Outside station decades";
  if (
    config.moods.length &&
    !c.moods.some((m) => config.moods.map(normalizeMusic).includes(normalizeMusic(m)))
  )
    return "Outside station moods";
  return null;
}
export type SelectedMusic = {
  id: string;
  title: string;
  artist: string;
  category: MusicCategory;
  reason: string;
  relaxed: string[];
  duration_ms: number | null;
  duration_source: "independent" | "spotify" | "unknown";
};
const isNewMusic = (c: MusicCategory) => c === "discovery" || c === "wildcard";
/** A confirmed Spotify recording stays playable; its age never removes it from a mix. */
export function playableRecording(c: { spotify_id: string | null; resolution_status: string | null }) {
  return !!c.spotify_id && c.resolution_status === "matched";
}
export function selectMusic(
  pool: MusicCandidate[],
  config: MusicConfig,
  options: { now: number; random: () => number; minutes?: number },
) {
  const selected: SelectedMusic[] = [];
  const picked: MusicCandidate[] = [];
  const excluded: { id: string; reason: string }[] = [];
  const eligible = pool.filter((c) => {
    const reason = excludedReason(c, config, options.now);
    if (reason) excluded.push({ id: c.id, reason });
    return !reason;
  });
  const counts: Record<MusicCategory, number> = {
    favorite: 0,
    familiar: 0,
    forgotten: 0,
    discovery: 0,
    wildcard: 0,
  };
  let duration = 0;
  const categoryFor = (c: MusicCandidate): MusicCategory =>
    (c.category === "favorite" || c.category === "forgotten") &&
    c.last_selected_at &&
    options.now - Date.parse(c.last_selected_at) > 30 * 86400000
      ? "forgotten"
      : c.category;
  const target = options.minutes ? options.minutes * 60000 : null;
  const usedKeys = new Set<string>();
  for (let index = 0; index < config.track_count; index++) {
    let candidates: MusicCandidate[] = [];
    let relaxed: string[] = [];
    for (let level = 0; level < 3; level++) {
      candidates = eligible.filter((c) => {
        if (usedKeys.has(candidateKey(c.title, c.artist))) return false;
        if (config.distribution[categoryFor(c)] === 0) return false; // All Favorites really means favorites only.
        if (target && (!c.duration_ms || duration + c.duration_ms > target + 30000)) return false;
        if (
          level < 2 &&
          picked
            .slice(-config.artist_gap || picked.length)
            .some((p) => normalizeMusic(p.artist) === normalizeMusic(c.artist)) &&
          config.artist_gap > 0
        )
          return false;
        const last = picked.at(-1);
        if (
          level < 1 &&
          last?.album &&
          c.album &&
          normalizeMusic(last.album) === normalizeMusic(c.album) &&
          normalizeMusic(last.artist) === normalizeMusic(c.artist)
        )
          return false;
        return true;
      });
      if (candidates.length) {
        relaxed =
          level === 0
            ? []
            : level === 1
              ? ["Album adjacency"]
              : ["Album adjacency", "Artist spacing"];
        break;
      }
    }
    if (!candidates.length) break;
    const categorySizes = new Map<MusicCategory, number>();
    for (const c of candidates)
      categorySizes.set(categoryFor(c), (categorySizes.get(categoryFor(c)) ?? 0) + 1);
    const weights = candidates.map((c) => {
      const cat = categoryFor(c);
      // New music never exceeds its requested share while known music is available; known categories absorb unfilled shares.
      const deficit = Math.max(
        isNewMusic(cat) ? 0 : 0.05,
        (config.distribution[cat] / 100) * (selected.length + 1) - counts[cat],
      );
      let weight =
        (deficit * (c.loved ? 1.4 : 1)) /
        ((1 + c.selected_count * 0.2) * (categorySizes.get(cat) ?? 1));
      if (config.favorite_artists.map(normalizeMusic).includes(normalizeMusic(c.artist)))
        weight *= 1.2;
      const last = picked.at(-1);
      const sameGenre = last?.genres.some((g) =>
        c.genres.map(normalizeMusic).includes(normalizeMusic(g)),
      );
      if (sameGenre)
        weight *= config.variety === "similar" ? 1.8 : config.variety === "maximum" ? 0.2 : 0.7;
      if (last?.decade && last.decade === c.decade && config.variety !== "similar") weight *= 0.6;
      return weight;
    });
    if (!weights.some((w) => w > 0)) weights.fill(1); // only new music is left
    let needle =
      Math.min(0.999999, Math.max(0, options.random())) * weights.reduce((a, b) => a + b, 0);
    let chosen = candidates.at(-1);
    for (let i = 0; i < candidates.length; i++) {
      needle -= weights[i] ?? 0;
      if (needle <= 0) {
        chosen = candidates[i];
        break;
      }
    }
    if (!chosen) break;
    const category = categoryFor(chosen);
    counts[category]++;
    selected.push({
      id: chosen.id,
      title: chosen.title,
      artist: chosen.artist,
      category,
      reason: categoryNames[category],
      relaxed,
      duration_ms: chosen.duration_ms,
      duration_source: chosen.duration_source ?? (chosen.duration_ms ? "independent" : "unknown"),
    });
    picked.push(chosen);
    usedKeys.add(candidateKey(chosen.title, chosen.artist));
    duration += chosen.duration_ms ?? 0;
    if (target && duration >= target) break;
  }
  return {
    tracks: selected,
    duration_ms: duration,
    diagnostics: {
      requested: config.distribution,
      actual: counts,
      excluded,
      pool_size: pool.length,
      eligible: eligible.length,
      shortfall: Math.max(0, config.track_count - selected.length),
      target_minutes: options.minutes ?? null,
      unknown_durations: selected.filter((t) => !t.duration_ms).length,
    },
  };
}
// Strict matching prevents silent live/tribute/remix substitutions; ambiguous results require owner review.
export function exactRecordingMatch(
  candidate: { title: string; artist: string },
  track: { name: string; artists: { name: string }[] },
) {
  return (
    normalizeMusic(candidate.title) === normalizeMusic(track.name) &&
    track.artists.some((a) => normalizeMusic(a.name) === normalizeMusic(candidate.artist))
  );
}
export const musicSections = [
  ["home", "Music Home"],
  ["supermix", "My Supermix"],
  ["stations", "Stations"],
  ["now-playing", "Now Playing"],
  ["discovery", "Music Discovery"],
  ["preferences", "My Music Preferences"],
  ["favorites", "Favorites"],
  ["excluded", "Excluded Music"],
  ["history", "Selection History"],
  ["settings", "Music Settings"],
] as const;

export function musicSearchState(s: Record<string, unknown>): {
  q?: string;
  page?: number;
  mix?: string;
} {
  return {
    ...(typeof s["q"] === "string" ? { q: s["q"] } : {}),
    ...(typeof s["page"] === "number" ? { page: s["page"] } : {}),
    ...(typeof s["mix"] === "string" ? { mix: s["mix"] } : {}),
  };
}
