import { createHash, randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { z } from "zod";
import {
  MUSIC_CLIENT_ID,
  MUSIC_CALLBACK,
  MUSIC_SCOPES,
  exactRecordingMatch,
  normalizeMusic,
} from "./music";
import { fetchSourceResponse } from "./source-fetch.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
export type MusicDB = SupabaseClient<Database>;
export class MusicError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export const hashMusicSecret = (s: string) => createHash("sha256").update(s).digest("hex");
function key() {
  const value = process.env["MUSIC_TOKEN_ENCRYPTION_KEY"];
  if (!value)
    throw new MusicError(503, "setup_required", "Music credential protection is not configured.");
  return createHash("sha256").update(value).digest();
}
export function sealMusic(value: string, owner: string, purpose: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(`${owner}:${purpose}`));
  const bytes = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString("base64");
}
export function openMusic(value: string, owner: string, purpose: string) {
  const b = Buffer.from(value, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
  cipher.setAAD(Buffer.from(`${owner}:${purpose}`));
  cipher.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([cipher.update(b.subarray(28)), cipher.final()]).toString("utf8");
}
const origins = new Set([
  "https://mickeyradio.com",
  "https://www.mickeyradio.com",
  "https://mickeyradio.lovable.app",
  "https://id-preview--aad08a55-0dba-46f4-9812-617e4e1109d9.lovable.app",
  "http://localhost:8080",
]);
export function allowedMusicOrigin(origin: string) {
  return origins.has(origin);
}
async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}
const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().positive(),
  scope: z.string().default(""),
});
async function tokenRequest(params: URLSearchParams) {
  let response: Response;
  try {
    response = await fetchSourceResponse("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params,
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new MusicError(
      503,
      "token_uncertain",
      "Spotify did not confirm authorization. Reconnect rather than repeating this request.",
    );
  }
  if (!response.ok)
    throw new MusicError(
      response.status,
      "authorization_failed",
      "Spotify authorization could not be completed. Check the registered callback and allowlisted account, then reconnect.",
    );
  return tokenSchema.parse(await response.json());
}
export async function startSpotify(owner: string, origin: string) {
  if (!allowedMusicOrigin(origin))
    throw new MusicError(400, "invalid_origin", "Open MickeyRadio from its registered website.");
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const db = await admin();
  // Clean only expired flows for this owner; no growing in-memory credential store.
  await db
    .from("music_oauth_flows")
    .delete()
    .eq("user_id", owner)
    .lt("expires_at", new Date().toISOString());
  const result = await db.from("music_oauth_flows").insert({
    state_hash: hashMusicSecret(state),
    user_id: owner,
    verifier_ciphertext: sealMusic(verifier, owner, "pkce"),
    origin,
    expires_at: new Date(Date.now() + 600000).toISOString(),
  });
  if (result.error)
    throw new MusicError(503, "storage_failed", "The connection could not be started.");
  const url = new URL("https://accounts.spotify.com/authorize");
  url.search = new URLSearchParams({
    client_id: MUSIC_CLIENT_ID,
    response_type: "code",
    redirect_uri: MUSIC_CALLBACK,
    scope: MUSIC_SCOPES.join(" "),
    state,
    code_challenge_method: "S256",
    code_challenge: challenge,
    show_dialog: "true",
  }).toString();
  return { authorization_url: url.toString(), state };
}
export async function spotifyCallback(request: Request) {
  const url = new URL(request.url);
  const parsed = z
    .object({
      state: z.string().regex(/^[\w-]{43}$/),
      code: z.string().min(1).max(3000).optional(),
      error: z.string().max(100).optional(),
    })
    .safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success)
    return new Response("Invalid Spotify return.", {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  const db = await admin();
  const h = hashMusicSecret(parsed.data.state);
  const flow = await db
    .from("music_oauth_flows")
    .select("user_id,origin,status,expires_at")
    .eq("state_hash", h)
    .maybeSingle();
  if (
    flow.error ||
    !flow.data ||
    flow.data.status !== "started" ||
    Date.parse(flow.data.expires_at) < Date.now() ||
    !allowedMusicOrigin(flow.data.origin)
  )
    return new Response("This connection has expired or was already used.", {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  const success = !!parsed.data.code && !parsed.data.error;
  const saved = await db
    .from("music_oauth_flows")
    .update({
      status: success ? "returned" : "denied",
      code_ciphertext: success ? sealMusic(parsed.data.code!, flow.data.user_id, "code") : null,
    })
    .eq("state_hash", h)
    .eq("status", "started")
    .select("state_hash")
    .maybeSingle();
  if (saved.error || !saved.data)
    return new Response("Unable to finish connection.", { status: 503 });
  const payload = JSON.stringify({
    type: "mickeyradio-spotify-return",
    state: parsed.data.state,
    success,
  }).replace(/</g, "\\u003c");
  const target = JSON.stringify(flow.data.origin);
  const nonce = randomBytes(16).toString("base64");
  return new Response(
    `<!doctype html><html lang="en"><head><meta name="referrer" content="no-referrer"><title>Return to MickeyRadio</title></head><body><p>${success ? "Return to MickeyRadio to finish your Spotify connection." : "Spotify permission was not granted. You can close this window."}</p><script nonce="${nonce}">if(window.opener){window.opener.postMessage(${payload},${target});window.close();}</script></body></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`,
      },
    },
  );
}
export async function finishSpotify(owner: string, state: string) {
  const db = await admin();
  const h = hashMusicSecret(state);
  const claim = await db
    .from("music_oauth_flows")
    .update({ status: "consumed" })
    .eq("state_hash", h)
    .eq("user_id", owner)
    .eq("status", "returned")
    .gt("expires_at", new Date().toISOString())
    .select("verifier_ciphertext,code_ciphertext")
    .maybeSingle();
  if (claim.error || !claim.data?.code_ciphertext)
    throw new MusicError(
      400,
      "expired_flow",
      "The connection has expired, was denied, or was already used. Please reconnect.",
    );
  const tokens = await tokenRequest(
    new URLSearchParams({
      grant_type: "authorization_code",
      client_id: MUSIC_CLIENT_ID,
      code: openMusic(claim.data.code_ciphertext, owner, "code"),
      code_verifier: openMusic(claim.data.verifier_ciphertext, owner, "pkce"),
      redirect_uri: MUSIC_CALLBACK,
    }),
  );
  if (!tokens.refresh_token)
    throw new MusicError(
      503,
      "missing_refresh",
      "Spotify did not return renewable access. Reconnect.",
    );
  const profile = await spotifyRaw(tokens.access_token, "/me");
  const user = z.object({ id: z.string() }).parse(profile);
  const stored = await db.from("music_connections").upsert({
    user_id: owner,
    spotify_user_id: user.id,
    tokens_ciphertext: sealMusic(
      JSON.stringify({ access_token: tokens.access_token, refresh_token: tokens.refresh_token }),
      owner,
      "tokens",
    ),
    scopes: tokens.scope.split(" "),
    expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    connected_at: new Date().toISOString(),
    last_error: null,
    refresh_lock_until: null,
  });
  await db.from("music_oauth_flows").delete().eq("state_hash", h).eq("user_id", owner);
  if (stored.error)
    throw new MusicError(
      503,
      "storage_failed",
      "Spotify approved access, but it could not be saved. Please reconnect.",
    );
  return { connected: true };
}
export async function musicConnection(owner: string) {
  const db = await admin();
  const result = await db
    .from("music_connections")
    .select("connected_at,expires_at,refreshed_at,scopes,last_error")
    .eq("user_id", owner)
    .maybeSingle();
  if (result.error)
    throw new MusicError(503, "storage_failed", "Spotify connection status is unavailable.");
  return result.data
    ? { connected: result.data.last_error !== "reconnect_required", ...result.data }
    : { connected: false, scopes: [] as string[], last_error: null };
}
export async function spotifyAccess(owner: string) {
  const db = await admin();
  const read = await db.from("music_connections").select("*").eq("user_id", owner).maybeSingle();
  if (read.error)
    throw new MusicError(503, "storage_failed", "Spotify credentials could not be read.");
  if (!read.data) throw new MusicError(409, "not_connected", "Connect Spotify first.");
  if (read.data.last_error === "reconnect_required")
    throw new MusicError(401, "reconnect_required", "Reconnect Spotify to renew access.");
  const tokens = z
    .object({ access_token: z.string(), refresh_token: z.string() })
    .parse(JSON.parse(openMusic(read.data.tokens_ciphertext, owner, "tokens")));
  if (Date.parse(read.data.expires_at) > Date.now() + 60000) return tokens.access_token;
  const now = new Date().toISOString();
  const locked = await db
    .from("music_connections")
    .update({ refresh_lock_until: new Date(Date.now() + 30000).toISOString() })
    .eq("user_id", owner)
    .or(`refresh_lock_until.is.null,refresh_lock_until.lt.${now}`)
    .select("user_id")
    .maybeSingle();
  if (locked.error || !locked.data) {
    // Another request is renewing; wait briefly for its fresh token instead of failing.
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      const again = await db
        .from("music_connections")
        .select("tokens_ciphertext,expires_at,last_error,refresh_lock_until")
        .eq("user_id", owner)
        .maybeSingle();
      if (again.error || !again.data) break;
      if (again.data.last_error === "reconnect_required")
        throw new MusicError(401, "reconnect_required", "Reconnect Spotify to renew access.");
      if (Date.parse(again.data.expires_at) > Date.now() + 60000)
        return z
          .object({ access_token: z.string() })
          .parse(JSON.parse(openMusic(again.data.tokens_ciphertext, owner, "tokens"))).access_token;
      if (!again.data.refresh_lock_until || Date.parse(again.data.refresh_lock_until) < Date.now())
        return spotifyAccess(owner);
    }
    throw new MusicError(
      503,
      "refresh_busy",
      "Spotify access is being renewed. Try again shortly.",
    );
  }
  try {
    const refreshed = await tokenRequest(
      new URLSearchParams({
        grant_type: "refresh_token",
        client_id: MUSIC_CLIENT_ID,
        refresh_token: tokens.refresh_token,
      }),
    );
    const saved = await db
      .from("music_connections")
      .update({
        tokens_ciphertext: sealMusic(
          JSON.stringify({
            access_token: refreshed.access_token,
            refresh_token: refreshed.refresh_token ?? tokens.refresh_token,
          }),
          owner,
          "tokens",
        ),
        expires_at: new Date(Date.now() + refreshed.expires_in * 1000).toISOString(),
        refreshed_at: new Date().toISOString(),
        refresh_lock_until: null,
        last_error: null,
      })
      .eq("user_id", owner);
    if (saved.error)
      throw new MusicError(503, "storage_failed", "Spotify access could not be saved.");
    return refreshed.access_token;
  } catch (error) {
    await db
      .from("music_connections")
      .update({ last_error: "reconnect_required", refresh_lock_until: null })
      .eq("user_id", owner);
    throw error;
  }
}
const image = z.object({ url: z.string().url() });
export const spotifyTrackSchema = z.object({
  id: z.string(),
  name: z.string(),
  uri: z.string(),
  duration_ms: z.number(),
  explicit: z.boolean(),
  artists: z.array(z.object({ id: z.string().optional(), name: z.string() })),
  album: z.object({ name: z.string(), images: z.array(image).default([]) }),
  external_urls: z.object({ spotify: z.string().url() }).optional(),
});
export type SpotifyTrack = z.infer<typeof spotifyTrackSchema>;
export async function spotifyRaw(access: string, path: string, init: RequestInit = {}) {
  if (!/^\/[a-z]/.test(path) || path.includes("://"))
    throw new MusicError(400, "invalid_path", "Invalid Spotify operation.");
  let response: Response;
  try {
    response = await fetchSourceResponse(`https://api.spotify.com/v1${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${access}`,
        "Content-Type": "application/json",
        ...init.headers,
      },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new MusicError(
      503,
      "provider_uncertain",
      "Spotify did not confirm the request. Check Spotify before repeating a playlist action.",
    );
  }
  if (!response.ok) {
    const body = await response.text();
    let message = "Spotify could not complete this request.";
    try {
      const parsed = JSON.parse(body) as { error?: { message?: string } };
      if (parsed.error?.message) message = parsed.error.message.slice(0, 250);
    } catch {
      /* Keep provider failure bounded. */
    }
    console.error("Spotify request failed", {
      status: response.status,
      path: path.split("?")[0],
      message,
    });
    throw new MusicError(
      response.status,
      response.status === 429
        ? "spotify_rate_limited"
        : response.status === 403
          ? "capability_unavailable"
          : response.status === 401
            ? "reconnect_required"
            : "spotify_error",
      response.status === 429
        ? `Spotify’s request limit was reached. Try after ${response.headers.get("Retry-After") ?? "a few"} seconds.`
        : message,
    );
  }
  if (response.status === 204) return null;
  // Player commands may return 200/202 with an empty or non-JSON body.
  const text = await response.text();
  if (!text.trim()) return null;
  try { return JSON.parse(text) as unknown; } catch { return null; }
}
export async function spotifyCall(owner: string, path: string, init: RequestInit = {}) {
  return spotifyRaw(await spotifyAccess(owner), path, init);
}
export async function spotifySearch(owner: string, q: string, type: "track" = "track") {
  const result = await spotifyCall(
    owner,
    `/search?${new URLSearchParams({ q, type, limit: "10" })}`,
  );
  const parsed = z
    .object({ tracks: z.object({ items: z.array(spotifyTrackSchema) }) })
    .parse(result);
  return parsed.tracks.items;
}
export async function resolveCandidate(db: MusicDB, owner: string, id: string) {
  const read = await db
    .from("music_candidates")
    .select("*")
    .eq("user_id", owner)
    .eq("id", id)
    .maybeSingle();
  if (read.error || !read.data)
    throw new MusicError(404, "not_found", "Music candidate not found.");
  const c = read.data;
  const results = await spotifySearch(owner, `track:${c.title} artist:${c.artist}`);
  if (!Array.isArray(results))
    throw new MusicError(503, "invalid_catalog", "Spotify search could not be read.");
  const exact = results.filter((t) => exactRecordingMatch(c, t));
  // More than one exact recording requires a human choice, even if only one is clean.
  const match = exact.length === 1 ? exact[0] : null;
  const saved = await db
    .from("music_candidates")
    .update({
      spotify_id: match?.id ?? null,
      resolution_status: match ? "matched" : exact.length ? "review" : "unavailable",
      resolved_at: new Date().toISOString(),
      ...(match
        ? { spotify_duration_ms: match.duration_ms, spotify_explicit: match.explicit }
        : {}),
    })
    .eq("id", id)
    .eq("user_id", owner);
  if (saved.error)
    throw new MusicError(503, "storage_failed", "The recording match could not be saved.");
  return {
    status: match ? "matched" : exact.length ? "review" : "unavailable",
    matches: exact.length ? exact : results,
  };
}
export async function confirmRecording(db: MusicDB, owner: string, id: string, spotifyId: string) {
  const read = await db
    .from("music_candidates")
    .select("id,title,artist")
    .eq("user_id", owner)
    .eq("id", id)
    .maybeSingle();
  if (!read.data || read.error) throw new MusicError(404, "not_found", "Candidate not found.");
  const track = spotifyTrackSchema.parse(await spotifyCall(owner, `/tracks/${spotifyId}`));
  if (!exactRecordingMatch(read.data, track))
    throw new MusicError(
      400,
      "recording_mismatch",
      "This recording does not exactly match the song and artist. Edit the independent song entry first if you intend a different version.",
    );
  const result = await db
    .from("music_candidates")
    .update({
      spotify_id: track.id,
      spotify_duration_ms: track.duration_ms,
      spotify_explicit: track.explicit,
      resolution_status: "matched",
      resolved_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("user_id", owner);
  if (result.error)
    throw new MusicError(503, "storage_failed", "The recording could not be saved.");
  return track;
}
export async function disconnectSpotify(owner: string) {
  const db = await admin();
  const clear = await db.rpc("music_disconnect", { p_user: owner });
  if (clear.error)
    throw new MusicError(503, "disconnect_failed", "Spotify data could not be removed. Try again.");
  return { disconnected: true };
}
export function musicArtwork(url: string | undefined) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "i.scdn.co" ? url : null;
  } catch {
    return null;
  }
}

export async function spotifyCatalogSearch(
  owner: string,
  q: string,
  type: "track" | "artist" | "album",
) {
  if (type === "track")
    return (await spotifySearch(owner, q)).map((t) => ({
      id: t.id,
      name: t.name,
      artist: t.artists.map((a) => a.name).join(" & "),
      artists: t.artists.map((a) => a.name),
      url: t.external_urls?.spotify ?? `https://open.spotify.com/track/${t.id}`,
      artwork: musicArtwork(t.album.images[0]?.url),
    }));
  const body = await spotifyCall(owner, `/search?${new URLSearchParams({ q, type, limit: "10" })}`);
  const item = z.object({
    id: z.string(),
    name: z.string(),
    images: z.array(z.object({ url: z.string() })).default([]),
    artists: z.array(z.object({ name: z.string() })).optional(),
  });
  const parsed = z.record(z.string(), z.unknown()).parse(body);
  const list = z
    .object({ items: z.array(item) })
    .parse(parsed[type === "artist" ? "artists" : "albums"]);
  return list.items.map((t) => ({
    id: t.id,
    name: t.name,
    artist: t.artists?.map((a) => a.name).join(" & ") ?? "",
    artists: t.artists?.map((a) => a.name) ?? [],
    url: `https://open.spotify.com/${type}/${t.id}`,
    artwork: musicArtwork(t.images[0]?.url),
  }));
}
