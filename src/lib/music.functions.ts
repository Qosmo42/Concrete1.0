import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireRadioOwner } from "./radio-access-middleware";
import { likedSongsInput, likedSongsImportInput } from "./music-library";
import {
  candidateInput,
  candidateKey,
  musicConfigSchema,
  feedbackInput,
  stationInput,
  generateInput,
  commandInput,
} from "./music";
const listInput = z.object({
  q: z.string().max(100).default(""),
  page: z.number().int().min(1).max(10000).default(1),
  filter: z.string().max(30).default("all"),
  mix: z.string().uuid().optional(),
});
export const getMusic = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => listInput.parse(d))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return (await import("./music.server")).readMusic(context.supabase, context.userId, data);
  });
export const startMusicConnect = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => z.object({ origin: z.string().url() }).parse(d))
  .handler(async ({ context, data }) =>
    (await import("./music-spotify.server")).startSpotify(context.userId, data.origin),
  );
export const finishMusicConnect = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => z.object({ state: z.string().regex(/^[\w-]{43}$/) }).parse(d))
  .handler(async ({ context, data }) =>
    (await import("./music-spotify.server")).finishSpotify(context.userId, data.state),
  );
export const disconnectMusic = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .handler(async ({ context }) =>
    (await import("./music-spotify.server")).disconnectSpotify(context.userId),
  );
export const initializeMusic = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .handler(async ({ context }) =>
    (await import("./music.server")).initializeMusic(context.supabase, context.userId),
  );
export const saveMusicPreferences = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => musicConfigSchema.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./music-manage.server")).saveMusicPreferences(context.supabase, context.userId, data),
  );
export const addMusicCandidate = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => candidateInput.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./music.server")).addMusic(context.supabase, context.userId, {
      ...data,
      source: "user_input",
      source_id: null,
    }),
  );
export const addMusicBrainz = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const r = await (await import("./music-metadata.server")).musicBrainzRecording(data.id);
    return (await import("./music.server")).addMusic(
      context.supabase,
      context.userId,
      candidateInput.parse({ ...r, category: "discovery" }),
    );
  });
export const searchIndependentMusic = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => z.object({ q: z.string().trim().min(2).max(200) }).parse(d))
  .handler(async ({ data }) => (await import("./music-metadata.server")).musicBrainzSearch(data.q));
export const searchSpotifyMusic = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner])
  .inputValidator((d) =>
    z
      .object({
        q: z.string().trim().min(2).max(200),
        type: z.enum(["track", "artist", "album"]).default("track"),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) =>
    (await import("./music-spotify.server")).spotifyCatalogSearch(
      context.userId,
      data.q,
      data.type,
    ),
  );
export const resolveMusicCandidate = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        spotify_id: z
          .string()
          .regex(/^[a-zA-Z0-9]{22}$/)
          .optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const s = await import("./music-spotify.server");
    return data.spotify_id
      ? {
          status: "matched",
          matches: [
            await s.confirmRecording(context.supabase, context.userId, data.id, data.spotify_id),
          ],
        }
      : s.resolveCandidate(context.supabase, context.userId, data.id);
  });
export const generateMusicMix = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => generateInput.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./music.server")).generateMusic(context.supabase, context.userId, data),
  );
export const submitMusicFeedback = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => feedbackInput.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./music-live.server")).applyLiveFeedback(context.supabase, context.userId, data),
  );

export const refreshMusicRadio = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .handler(async ({ context }) =>
    (await import("./music-live.server")).refreshLiveMusic(context.supabase, context.userId),
  );
export const saveMusicStation = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => stationInput.parse(d))
  .handler(async ({ context, data }) => {
    const saved = await (await import("./music-manage.server")).saveMusicStation(context.supabase, context.userId, data);
    return { id: saved.id };
  });
export const deleteMusicStation = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await (await import("./music-manage.server")).deleteMusicStation(context.supabase, context.userId, data.id);
    return { deleted: true };
  });
export const syncMusicMix = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) =>
    z.object({ mix_id: z.string().uuid(), separate: z.boolean().default(false) }).parse(d),
  )
  .handler(async ({ context, data }) =>
    (await import("./music.server")).syncMusic(context.supabase, context.userId, data),
  );
export const getMusicPlayback = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return (await import("./music.server")).musicPlayback(context.userId);
  });

export const getMusicDevices = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { spotifyCall } = await import("./music-spotify.server");
    return z.object({ devices: z.array(z.object({ id: z.string().nullable(), is_restricted: z.boolean(), is_active: z.boolean() })) })
      .parse(await spotifyCall(context.userId, "/me/player/devices")).devices;
  });
export const controlMusicPlayback = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => commandInput.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./music.server")).controlMusic(context.supabase, context.userId, data),
  );
// Only the browser SDK receives the short-lived token; never persist it client-side.
export const getMusicSDKToken = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return {
      access_token: await (await import("./music-spotify.server")).spotifyAccess(context.userId),
    };
  });
export const exportIndependentMusic = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => z.object({ page: z.number().int().min(0).max(10000) }).parse(d))
  .handler(async ({ context, data }) =>
    (await import("./music.server")).exportMusicPage(context.supabase, context.userId, data.page),
  );
export const importIndependentMusic = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) =>
    z
      .object({
        candidates: z
          .array(
            candidateInput.extend({
              loved: z.boolean().default(false),
              excluded: z.boolean().default(false),
              snoozed_until: z.string().datetime().nullable().default(null),
            }),
          )
          .max(300),
        preferences: musicConfigSchema.optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const rows = data.candidates.map((c) => ({
      ...c,
      source: "csv_import" as const,
      source_id: null,
      user_id: context.userId,
      normalized_key: candidateKey(c.title, c.artist),
    }));
    const unique = [...new Map(rows.map((r) => [r.normalized_key, r])).values()];
    if (unique.length) {
      const r = await context.supabase
        .from("music_candidates")
        .upsert(unique, { onConflict: "user_id,normalized_key", ignoreDuplicates: true });
      if (r.error) throw new Error("Music import could not be saved.");
    }
    if (data.preferences) {
      const r = await context.supabase
        .from("music_preferences")
        .upsert({ user_id: context.userId, config: data.preferences });
      if (r.error) throw new Error("Imported music was saved, but preferences could not be saved.");
    }
    return { imported: unique.length };
  });

export const getMusicConnection = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return (await import("./music-spotify.server")).musicConnection(context.userId);
  });

export const getSpotifyLikedSongs = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => likedSongsInput.parse(d))
  .handler(async ({ context, data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    return (await import("./music-library.server")).readLikedSongs(context.userId, data.offset);
  });

export const importSpotifyLikedSongs = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => likedSongsImportInput.parse(d))
  .handler(async ({ context, data }) =>
    (await import("./music-library.server")).importLikedSongs(context.supabase, context.userId, data),
  );

export const dismissMusicDiscovery = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) =>
    z.object({ id: z.string().uuid(), restore: z.boolean().default(false) }).parse(d),
  )
  .handler(async ({ context, data }) =>
    (await import("./music-manage.server")).dismissMusicDiscovery(context.supabase, context.userId, data),
  );
export const editMusicCandidate = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) => candidateInput.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) =>
    (await import("./music-manage.server")).editMusicCandidate(context.supabase, context.userId, data),
  );
export const editMusicArtistPreference = createServerFn({ method: "POST" })
  .middleware([requireRadioOwner])
  .inputValidator((d) =>
    z.object({ id: z.string().uuid(), action: z.enum(["block", "prefer"]) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const saved = await (await import("./music-manage.server")).editMusicArtistPreference(context.supabase, context.userId, data);
    return { saved: saved.saved, radio_status: saved.radio_status };
  });
