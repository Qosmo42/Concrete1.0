// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  rpc: vi.fn(), from: vi.fn(), connection: vi.fn(), spotify: vi.fn(), confirm: vi.fn(), resolve: vi.fn(), search: vi.fn(), refresh: vi.fn(), sync: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: mock }));
vi.mock("@/lib/music-spotify.server", async (original) => ({
  ...(await original<typeof import("@/lib/music-spotify.server")>()),
  musicConnection: mock.connection, spotifyCall: mock.spotify, confirmRecording: mock.confirm, resolveCandidate: mock.resolve, spotifyCatalogSearch: mock.search,
}));
vi.mock("@/lib/music-live.server", async (original) => ({ ...(await original<typeof import("@/lib/music-live.server")>()), refreshLiveMusic: mock.refresh }));
vi.mock("@/lib/music.server", async (original) => ({ ...(await original<typeof import("@/lib/music.server")>()), syncMusic: mock.sync }));
import { handleMusicListener } from "@/lib/music-listener.server";
import { MusicError } from "@/lib/music-spotify.server";
import { balanced, candidateKey, mixPresets, musicConfigSchema, presetConfigs } from "@/lib/music";
import { artistPreference } from "@/lib/music-manage-listener.server";

const owner = "00000000-0000-4000-8000-000000000001", stranger = "00000000-0000-4000-8000-000000000002";
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const FAV = u(11), OUT = u(12), NEW = u(13), THEIRS = u(19), STATION = u(21), THEIR_STATION = u(29), MIX = u(31), REQUEST = u(41), MB = u(51);
const SPOTIFY = "a".repeat(22), OTHER = "b".repeat(22);
const token = `rml_${"a".repeat(64)}`, base = "http://localhost:8080/api/public/listener/v1/music/";
type Row = Record<string, unknown>;
let tables: Record<string, Row[]>, rpcCalls: { name: string; args: Row }[], writes: { table: string; op: string }[], next: number;
const keys: Record<string, string[]> = { music_preferences: ["user_id"], music_discovery_decisions: ["user_id", "source_id"] };

function from(table: string) {
  const rows = () => (tables[table] ??= []);
  const tests: ((r: Row) => boolean)[] = [];
  let op = "select", payload: Row[] = [], conflict: string[] | null = null, ignore = false, single = false, head = false, counted = false, returning = false;
  let range: [number, number] | null = null, limit: number | null = null, sort: { key: string; asc: boolean } | null = null;
  const run = () => {
    let out: Row[] = [];
    if (op === "select") out = rows().filter((r) => tests.every((t) => t(r)));
    else if (op === "delete") { out = rows().filter((r) => tests.every((t) => t(r))); tables[table] = rows().filter((r) => !out.includes(r)); }
    else if (op === "update") { out = rows().filter((r) => tests.every((t) => t(r))); for (const r of out) Object.assign(r, payload[0]); }
    else for (const item of payload) {
      const on = conflict ?? keys[table] ?? ["id"];
      const existing = rows().find((r) => on.every((k) => r[k] === item[k]));
      if (existing && op === "insert") return { data: null, error: { code: "23505", message: "duplicate" } };
      if (existing) { if (!ignore) { Object.assign(existing, item); out.push(existing); } continue; }
      const created = { id: u(900 + next++), created_at: new Date(Date.UTC(2026, 11, 20, 0, 0, next)).toISOString(), ...item };
      rows().push(created); out.push(created);
    }
    if (op !== "select") writes.push({ table, op });
    const total = out.length;
    if (sort) { const { key, asc } = sort; out = [...out].sort((a, b) => (String(a[key]) < String(b[key]) ? -1 : 1) * (asc ? 1 : -1)); }
    if (range) out = out.slice(range[0], range[1] + 1);
    if (limit) out = out.slice(0, limit);
    if (single) return { data: out[0] ?? null, error: null };
    if (op !== "select" && !returning) return { data: null, error: null };
    return { data: head ? null : out, error: null, ...(counted ? { count: total } : {}) };
  };
  const q: Record<string, unknown> = {
    select: (_c?: string, options?: { count?: string; head?: boolean }) => { returning = true; counted = !!options?.count; head = !!options?.head; return q; },
    insert: (v: Row | Row[]) => { op = "insert"; payload = [v].flat(); return q; },
    upsert: (v: Row | Row[], o?: { onConflict?: string; ignoreDuplicates?: boolean }) => { op = "upsert"; payload = [v].flat(); conflict = o?.onConflict?.split(",") ?? null; ignore = !!o?.ignoreDuplicates; return q; },
    update: (v: Row) => { op = "update"; payload = [v]; return q; },
    delete: () => { op = "delete"; return q; },
    eq: (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q; },
    in: (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q; },
    not: (k: string) => { tests.push((r) => r[k] != null); return q; },
    or: () => { tests.push((r) => r["excluded"] === true || r["snoozed_until"] != null); return q; },
    ilike: (k: string, v: string) => { tests.push((r) => String(r[k]).includes(v.replaceAll("%", ""))); return q; },
    order: (key: string, o?: { ascending?: boolean }) => { sort ??= { key, asc: o?.ascending !== false }; return q; },
    range: (a: number, b: number) => { range = [a, b]; return q; },
    limit: (n: number) => { limit = n; return q; },
    maybeSingle: () => { single = true; return q; }, single: () => { single = true; return q; },
    then: (done: (v: unknown) => unknown) => Promise.resolve(run()).then(done),
  };
  return q;
}
const song = (id: string, title: string, artist: string, extra: Row = {}) => ({
  id, user_id: owner, title, artist, album: "Album", genres: [], decade: null, moods: [], category: "favorite", explicit_content: false, duration_ms: 200000,
  source: "user_input", source_id: null, normalized_key: candidateKey(title, artist), loved: false, excluded: false, snoozed_until: null, created_at: "2026-12-01T00:00:00Z",
  spotify_id: SPOTIFY, spotify_duration_ms: 200000, spotify_explicit: false, resolved_at: "2026-12-01T00:00:00Z", resolution_status: "matched", selected_count: 0, last_selected_at: null, ...extra,
});
const config = (extra: Row = {}) => musicConfigSchema.parse({ allow_explicit: true, favorite_artists: ["Known Band"], ...extra });
const station = (id: string, user: string, name: string) => ({ id, user_id: user, name, description: "", preset: null, favorite: false, config: config(), refresh_days: null, refresh_status: "manual", next_refresh_at: null, created_at: "2026-12-01T00:00:00Z" });

function req(method: string, path: string, body?: unknown, auth: string | null = token) {
  return new Request(base + path, { method, headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}
async function call(method: string, action: string, options: { id?: string; body?: unknown; query?: string; auth?: string | null } = {}) {
  const response = await handleMusicListener(req(method, `x${options.query ?? ""}`, options.body, options.auth === undefined ? token : options.auth), action, options.id);
  const json = (await response.json()) as { ok: boolean; data: Record<string, any>; error?: { code: string; message: string } }; // eslint-disable-line @typescript-eslint/no-explicit-any
  return { status: response.status, json, data: json.data };
}
const mine = (table: string, user = owner) => (tables[table] ?? []).filter((r) => r["user_id"] === user);
const likedTrack = (id: string, name: string, artist: string) => ({ id, name, uri: `spotify:track:${id}`, duration_ms: 180000, explicit: false, artists: [{ name: artist }], album: { name: "Liked Album", images: [] } });

beforeEach(() => {
  vi.resetAllMocks(); rpcCalls = []; writes = []; next = 0;
  tables = {
    music_preferences: [{ user_id: owner, config: config() }, { user_id: stranger, config: config({ blocked_artists: ["Private"] }) }],
    music_candidates: [
      song(FAV, "Known Song", "Known Band"),
      song(OUT, "Tired Song", "Blocked Band", { category: "familiar", excluded: true }),
      song(NEW, "Fresh Song", "New Band", { category: "discovery", source: "musicbrainz", source_id: MB, created_at: "2026-12-02T00:00:00Z" }),
      song(THEIRS, "Secret Song", "Secret Band", { user_id: stranger }),
    ],
    music_stations: [station(STATION, owner, "Evening"), station(THEIR_STATION, stranger, "Private station")],
    music_mixes: [
      { id: MIX, user_id: owner, name: "My Supermix", station_id: null, created_at: "2026-12-10T00:00:00Z", duration_ms: 200000, diagnostics: {}, tracks: [{ id: FAV, title: "Known Song", artist: "Known Band", category: "favorite", reason: "A favorite", relaxed: [], duration_ms: 200000, duration_source: "independent" }] },
      { id: u(39), user_id: stranger, name: "Private mix", station_id: null, created_at: "2026-12-19T00:00:00Z", duration_ms: 1, diagnostics: {}, tracks: [] },
    ],
    music_discovery_decisions: [], music_playlist_mappings: [],
  };
  mock.from.mockImplementation(from);
  mock.rpc.mockImplementation(async (name: string, args: Row) => {
    rpcCalls.push({ name, args });
    if (name === "listener_authenticate") return { data: args["p_hash"] === (await import("@/lib/listener.server")).listenerHash(token) ? { id: u(3), user_id: owner, name: "Pixel" } : null, error: null };
    if (name === "music_save_mix") { const id = u(800 + next++); (tables["music_mixes"] ??= []).push({ id, user_id: args["p_user"], name: args["p_name"], station_id: args["p_station"] ?? null, created_at: "2026-12-20T12:00:00Z", duration_ms: args["p_duration"], diagnostics: args["p_diagnostics"], tracks: args["p_tracks"] }); return { data: id, error: null }; }
    return { data: null, error: null };
  });
  mock.connection.mockResolvedValue({ connected: true, scopes: ["user-library-read"], last_error: null });
  mock.spotify.mockRejectedValue(new MusicError(503, "provider_uncertain", "Spotify did not confirm the request."));
  mock.refresh.mockResolvedValue({ status: "inactive_or_busy" });
  mock.sync.mockResolvedValue({ playlist_id: "p", url: "https://open.spotify.com/playlist/p", tracks: 1 });
  mock.confirm.mockResolvedValue(likedTrack(OTHER, "Known Song", "Known Band"));
});

const routes: [string, string, string?][] = [
  ["GET", "overview"], ["PATCH", "preferences"], ["GET", "candidates"], ["POST", "candidates"], ["PATCH", "candidates/id", FAV], ["PATCH", "artists"],
  ["POST", "discovery/id/dismiss", MB], ["GET", "search"], ["POST", "stations"], ["PUT", "stations/id", STATION], ["DELETE", "stations/id", STATION],
  ["POST", "initialize"], ["POST", "radio/refresh"], ["POST", "mix"], ["GET", "liked"], ["POST", "liked/import"],
];

describe("phone music management: who may call", () => {
  it.each(routes)("%s %s answers 401 without a linked phone and touches nothing", async (method, action, id) => {
    for (const auth of [null, `rml_${"b".repeat(64)}`, "not-a-token"]) {
      const r = await call(method, action, { ...(id ? { id } : {}), auth, ...(method === "GET" ? {} : { body: {} }) });
      expect(r.status).toBe(401);
      expect(r.json).toEqual({ ok: false, error: { code: "unauthorized", message: "Unauthorized" } });
    }
    expect(mock.from).not.toHaveBeenCalled();
    expect(mock.spotify).not.toHaveBeenCalled();
  });
  it("answers 404 for unknown nested paths and 405 for unsupported methods", async () => {
    expect((await call("POST", "stations/id", { id: STATION, body: {} })).status).toBe(404);
    expect((await call("DELETE", "overview")).status).toBe(405);
  });
  it("reports a Spotify sign-in problem as 409, never as an unlinked phone", async () => {
    mock.search.mockRejectedValue(new MusicError(401, "reconnect_required", "Reconnect Spotify to renew access."));
    const r = await call("GET", "search", { query: "?q=known" });
    expect(r.status).toBe(409);
    expect(r.json.error).toEqual({ code: "reconnect_required", message: "Reconnect Spotify to renew access." });
  });
});

describe("overview and preferences", () => {
  it("returns only the linked owner's music, with the web's choices and labels", async () => {
    const { status, data } = await call("GET", "overview");
    expect(status).toBe(200);
    expect(data["counts"]).toEqual({ total: 3, favorites: 1, excluded: 1, discovery: 1 });
    expect(data["connection"]).toEqual({ connected: true, needs_reconnect: false, liked_songs_allowed: true });
    expect(data["initialized"]).toBe(false);
    expect(data["stations"].map((s: Row) => s["name"])).toEqual(["Evening"]);
    expect(data["stations"][0]).toMatchObject({ id: STATION, description: "", track_count: 150, favorite: false, refresh_days: null });
    expect(data["history"]).toEqual([{ id: MIX, name: "My Supermix", created_at: "2026-12-10T00:00:00Z", duration_ms: 200000 }]);
    expect(data["upcoming"]["tracks"]).toEqual([{ id: FAV, title: "Known Song", artist: "Known Band", album: "Album", artwork_url: null, spotify_uri: `spotify:track:${SPOTIFY}`, category: "favorite", category_label: "Established favorites", reason: "A favorite", relaxed: [], duration_ms: 200000 }]);
    expect(data["preferences"]["config"]).toEqual(config());
    expect(data["preferences"]["options"]["presets"].map((p: Row) => p["label"])).toEqual(Object.keys(mixPresets));
    expect(data["preferences"]["options"]["variety"]).toContainEqual({ id: "maximum", label: "Maximum variety" });
    expect(JSON.stringify(data)).not.toMatch(/Secret|Private/);
  });
  it("refuses another owner's mix", async () => {
    expect((await call("GET", "overview", { query: `?mix_id=${u(39)}` })).status).toBe(404);
  });
  it("changes only the preferences sent and leaves other owners alone", async () => {
    const r = await call("PATCH", "preferences", { body: { track_count: 40, blocked_artists: ["Blocked Band"] } });
    expect(r.status).toBe(200);
    expect(r.data["preferences"]["config"]).toEqual(config({ track_count: 40, blocked_artists: ["Blocked Band"] }));
    expect(r.data["radio_status"]).toBe("inactive_or_busy");
    expect(mine("music_preferences")[0]?.["config"]).toEqual(config({ track_count: 40, blocked_artists: ["Blocked Band"] }));
    expect(mine("music_preferences", stranger)[0]?.["config"]).toEqual(config({ blocked_artists: ["Private"] }));
    expect(rpcCalls.find((c) => c.name === "music_radio_dirty")?.args).toEqual({ p_user: owner });
    expect(mock.refresh).toHaveBeenCalledWith(mock, owner);
  });
  it.each([[{}], [{ user_id: stranger }], [{ track_count: 0 }], [{ distribution: { ...balanced, favorite: 90 } }], [{ variety: "random" }]])("rejects %j with 400 and saves nothing", async (body) => {
    expect((await call("PATCH", "preferences", { body })).status).toBe(400);
    expect(writes).toEqual([]);
  });
});

describe("library sections", () => {
  it("lists a section with each song's state and artist preference", async () => {
    const r = await call("GET", "candidates", { query: "?section=favorites" });
    expect(r.data).toMatchObject({ section: "favorites", page: 1, page_size: 50, total: 1, has_more: false });
    expect(r.data["candidates"]).toEqual([expect.objectContaining({ id: FAV, title: "Known Song", artist: "Known Band", album: "Album", artwork_url: null, spotify_uri: `spotify:track:${SPOTIFY}`, category_label: "Established favorites", source_label: "Explicit user input", spotify_status: "matched", artist_preference: "favorite", state: { liked: true, loved: false, excluded: false, snoozed_until: null } })]);
    expect((await call("GET", "candidates", { query: "?section=excluded" })).data["candidates"].map((c: Row) => c["id"])).toEqual([OUT]);
    const discovery = (await call("GET", "candidates", { query: "?section=discovery" })).data["candidates"];
    expect(discovery).toEqual([expect.objectContaining({ id: NEW, source_id: MB, source_label: "MusicBrainz (CC0)", artist_preference: null })]);
  });
  it.each(["", "?section=everything", "?section=favorites&page=0", "?section=favorites&page=x"])("rejects %s with 400", async (query) => {
    expect((await call("GET", "candidates", { query })).status).toBe(400);
  });
  it("matches artist preferences the way the web normalizes names", () => {
    expect(artistPreference("KNOWN  band", config({ blocked_artists: ["Other"] }))).toBe("favorite");
    expect(artistPreference("Known Band", config({ blocked_artists: ["known band"] }))).toBe("blocked");
  });
  it("edits only the details sent, clearing the Spotify match as the web does", async () => {
    const r = await call("PATCH", "candidates/id", { id: FAV, body: { title: "Known Song (Live)", genres: ["rock"] } });
    expect(r.status).toBe(200);
    expect(r.data["candidate"]).toMatchObject({ id: FAV, title: "Known Song (Live)", artist: "Known Band", album: "Album", genres: ["rock"], category: "favorite", spotify_uri: null, spotify_status: "unresolved" });
    expect(tables["music_candidates"]?.[0]).toMatchObject({ normalized_key: candidateKey("Known Song (Live)", "Known Band"), source: "user_input", spotify_id: null });
  });
  it("answers 404 for another owner's song and leaves it unchanged", async () => {
    mock.confirm.mockRejectedValue(new MusicError(404, "not_found", "Candidate not found."));
    for (const body of [{ title: "Mine now" }, { spotify_id: OTHER }]) {
      expect((await call("PATCH", "candidates/id", { id: THEIRS, body })).status).toBe(404);
    }
    expect(tables["music_candidates"]?.[3]).toMatchObject({ title: "Secret Song", user_id: stranger, spotify_id: SPOTIFY });
    expect((await call("PATCH", "artists", { body: { id: THEIRS, action: "block" } })).status).toBe(404);
    expect(mine("music_preferences")[0]?.["config"]).toEqual(config());
  });
  it.each([[{}], [{ user_id: stranger }], [{ source: "spotify_library" }], [{ title: "" }], [{ title: "x", spotify_id: OTHER }], [{ spotify_id: "short" }], [{ match: false }]])("rejects the edit %j with 400", async (body) => {
    expect((await call("PATCH", "candidates/id", { id: FAV, body })).status).toBe(400);
    expect((await call("PATCH", "candidates/id", { id: "not-a-uuid", body: { title: "x" } })).status).toBe(400);
    expect(writes).toEqual([]);
  });
  it("answers 409 when an edit would duplicate another song", async () => {
    (tables["music_candidates"] ??= []).length = 4;
    mock.from.mockImplementation((table: string) => {
      const q = from(table) as Record<string, (...a: never[]) => unknown>;
      const update = q["update"]!;
      q["update"] = (v: never) => { update(v); q["then"] = (done: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { code: "23505", message: "duplicate" } }).then(done); return q; };
      return q;
    });
    const r = await call("PATCH", "candidates/id", { id: FAV, body: { title: "Tired Song", artist: "Blocked Band" } });
    expect(r.status).toBe(409);
    expect(r.json.error?.code).toBe("duplicate");
  });
  it("chooses or looks up the intended recording through the web's matcher", async () => {
    const chosen = await call("PATCH", "candidates/id", { id: FAV, body: { spotify_id: OTHER } });
    expect(mock.confirm).toHaveBeenCalledWith(mock, owner, FAV, OTHER);
    expect(chosen.data["match"]).toEqual({ status: "matched", matches: [{ spotify_id: OTHER, title: "Known Song", artist: "Known Band", album: "Liked Album", artwork_url: null, spotify_uri: `spotify:track:${OTHER}`, duration_ms: 180000, explicit: false }] });
    mock.resolve.mockResolvedValue({ status: "review", matches: [likedTrack(SPOTIFY, "Known Song", "Known Band"), likedTrack(OTHER, "Known Song", "Known Band")] });
    const looked = await call("PATCH", "candidates/id", { id: FAV, body: { match: true } });
    expect(mock.resolve).toHaveBeenCalledWith(mock, owner, FAV);
    expect(looked.data["match"]["status"]).toBe("review");
    expect(looked.data["match"]["matches"]).toHaveLength(2);
  });
  it("adds the song's artist to the blocked or favorite list", async () => {
    const r = await call("PATCH", "artists", { body: { id: OUT, action: "block" } });
    expect(r.data).toEqual({ saved: true, artist: "Blocked Band", artist_preference: "blocked", radio_status: "inactive_or_busy" });
    expect(mine("music_preferences")[0]?.["config"]).toEqual(config({ blocked_artists: ["Blocked Band"] }));
    expect((await call("PATCH", "artists", { body: { id: OUT, action: "unblock" } })).status).toBe(400);
  });
  it("dismisses and restores a discovery suggestion for this owner only", async () => {
    expect((await call("POST", "discovery/id/dismiss", { id: MB })).data).toEqual({ saved: true, dismissed: true });
    await call("POST", "discovery/id/dismiss", { id: MB, body: {} });
    expect(tables["music_discovery_decisions"]).toEqual([expect.objectContaining({ user_id: owner, source_id: MB, decision: "dismissed" })]);
    expect((await call("POST", "discovery/id/dismiss", { id: MB, body: { restore: true } })).data).toEqual({ saved: true, dismissed: false });
    expect(tables["music_discovery_decisions"]).toEqual([]);
    expect((await call("POST", "discovery/id/dismiss", { id: "nope" })).status).toBe(400);
    expect((await call("POST", "discovery/id/dismiss", { id: MB, body: { user_id: stranger } })).status).toBe(400);
  });
});

describe("adding music", () => {
  it("searches Spotify for the linked owner", async () => {
    mock.search.mockResolvedValue([{ id: SPOTIFY, name: "Known Song", artist: "Known Band", artists: ["Known Band"], url: "https://open.spotify.com/track/x", artwork: null }]);
    const r = await call("GET", "search", { query: "?q=known" });
    expect(mock.search).toHaveBeenCalledWith(owner, "known", "track");
    expect(r.data).toEqual({ type: "track", results: [expect.objectContaining({ id: SPOTIFY, artists: ["Known Band"] })] });
    for (const query of ["", "?q=a", "?q=known&type=playlist"]) expect((await call("GET", "search", { query })).status).toBe(400);
  });
  it("adds a song once, however often the phone repeats it", async () => {
    const body = { title: "Brand New", artist: "New Band", category: "favorite", spotify_id: OTHER };
    const first = await call("POST", "candidates", { body });
    expect(first.status).toBe(200);
    expect(first.data).toMatchObject({ added: 1, match_error: null, candidate: { title: "Brand New", artist: "New Band", source: "user_input" } });
    expect(mock.confirm).toHaveBeenCalledWith(mock, owner, first.data["candidate"]["id"], OTHER);
    const again = await call("POST", "candidates", { body: { ...body, title: "brand new!" } });
    expect(again.data).toMatchObject({ added: 0, candidate: { id: first.data["candidate"]["id"], title: "Brand New" } });
    expect(mine("music_candidates").filter((c) => c["normalized_key"] === candidateKey("Brand New", "New Band"))).toHaveLength(1);
  });
  it("never re-points a song that already has its recording, and keeps the song when the recording does not match", async () => {
    const existing = await call("POST", "candidates", { body: { title: "Known Song", artist: "Known Band", spotify_id: OTHER } });
    expect(existing.data).toMatchObject({ added: 0, candidate: { id: FAV, spotify_uri: `spotify:track:${SPOTIFY}` } });
    expect(mock.confirm).not.toHaveBeenCalled();
    mock.confirm.mockRejectedValue(new MusicError(400, "recording_mismatch", "This recording does not exactly match."));
    const mismatch = await call("POST", "candidates", { body: { title: "Other Song", artist: "New Band", spotify_id: OTHER } });
    expect(mismatch.status).toBe(200);
    expect(mismatch.data).toMatchObject({ added: 1, match_error: { code: "recording_mismatch" } });
  });
  it.each([[{}], [{ title: "No artist" }], [{ title: "x", artist: "y", source: "spotify_library" }], [{ title: "x", artist: "y", user_id: stranger }], [{ title: "x", artist: "y", category: "banger" }]])("rejects the new song %j with 400", async (body) => {
    expect((await call("POST", "candidates", { body })).status).toBe(400);
    expect(writes).toEqual([]);
  });
});

describe("stations", () => {
  const body = { name: "Road trip", description: "Loud", config: config({ track_count: 20 }) };
  it("creates a station once for a repeated request and updates it by ID", async () => {
    const first = await call("POST", "stations", { body: { ...body, request_id: REQUEST } });
    expect(first.data).toMatchObject({ created: true, station: { id: REQUEST, name: "Road trip", description: "Loud", track_count: 20 } });
    expect((await call("POST", "stations", { body: { ...body, request_id: REQUEST } })).data).toMatchObject({ created: false, station: { id: REQUEST } });
    expect(mine("music_stations")).toHaveLength(2);
    const saved = await call("PUT", "stations/id", { id: REQUEST, body: { ...body, name: "Road trip 2", favorite: true } });
    expect(saved.data["station"]).toMatchObject({ id: REQUEST, name: "Road trip 2", favorite: true, refresh_status: "manual" });
  });
  it("answers 404 for another owner's station and leaves it in place", async () => {
    expect((await call("PUT", "stations/id", { id: THEIR_STATION, body })).status).toBe(404);
    expect((await call("DELETE", "stations/id", { id: THEIR_STATION })).status).toBe(404);
    expect(mine("music_stations", stranger)).toEqual([expect.objectContaining({ name: "Private station" })]);
    expect((await call("POST", "stations", { body: { ...body, request_id: THEIR_STATION } })).status).toBe(409);
  });
  it("deletes the owner's station and refuses refresh for an unpublished one", async () => {
    const refused = await call("PUT", "stations/id", { id: STATION, body: { ...body, refresh_days: 7 } });
    expect(refused.status).toBe(409);
    expect(refused.json.error?.code).toBe("station_not_published");
    expect((await call("DELETE", "stations/id", { id: STATION })).data).toEqual({ deleted: true });
    expect(mine("music_stations")).toEqual([]);
  });
  it.each([[{}], [{ name: "" }], [{ ...body, id: THEIR_STATION }], [{ ...body, user_id: stranger }], [{ ...body, refresh_days: 99 }]])("rejects the station %j with 400", async (bad) => {
    expect((await call("POST", "stations", { body: bad })).status).toBe(400);
    expect((await call("PUT", "stations/id", { id: STATION, body: bad })).status).toBe(400);
    expect(writes).toEqual([]);
  });
  it("creates the starter stations once", async () => {
    const first = await call("POST", "initialize");
    expect(first.data["stations"]).toHaveLength(1 + presetConfigs.length);
    expect((await call("POST", "initialize", { body: {} })).data["stations"]).toHaveLength(1 + presetConfigs.length);
    expect(mine("music_stations", stranger)).toHaveLength(1);
    expect((await call("GET", "overview")).data["initialized"]).toBe(true);
  });
});

describe("mix", () => {
  it("refreshes the live lineup and returns the upcoming selection", async () => {
    const r = await call("POST", "radio/refresh");
    expect(mock.refresh).toHaveBeenCalledWith(mock, owner);
    expect(r.data).toMatchObject({ status: "inactive_or_busy", upcoming: { id: MIX } });
  });
  it("rebuilds the selection without writing to Spotify unless asked to publish", async () => {
    const built = await call("POST", "mix");
    expect(built.status).toBe(200);
    expect(built.data).toMatchObject({ playlist: null, publish_error: null, upcoming: { name: "My Supermix" } });
    expect(built.data["upcoming"]["tracks"].map((t: Row) => t["title"]).sort()).toEqual(["Fresh Song", "Known Song"]);
    expect(mock.sync).not.toHaveBeenCalled();
    const published = await call("POST", "mix", { body: { publish: true } });
    expect(mock.sync).toHaveBeenCalledWith(mock, owner, { mix_id: published.data["upcoming"]["id"], separate: false });
    expect(published.data["playlist"]).toEqual({ url: "https://open.spotify.com/playlist/p", tracks: 1 });
    mock.sync.mockRejectedValue(new MusicError(409, "sync_uncertain", "This playlist is already syncing."));
    const uncertain = await call("POST", "mix", { body: { publish: true } });
    expect(uncertain.status).toBe(200);
    expect(uncertain.data).toMatchObject({ playlist: null, publish_error: { code: "sync_uncertain" }, upcoming: { name: "My Supermix" } });
  });
  it("answers 404 for another owner's station, 409 with nothing to play and 400 for bad input", async () => {
    expect((await call("POST", "mix", { body: { station_id: THEIR_STATION } })).status).toBe(404);
    expect((await call("POST", "mix", { body: { minutes: 0 } })).status).toBe(400);
    expect((await call("POST", "mix", { body: { user_id: stranger } })).status).toBe(400);
    tables["music_candidates"] = mine("music_candidates", stranger);
    const empty = await call("POST", "mix");
    expect(empty.status).toBe(409);
    expect(empty.json.error?.code).toBe("empty_pool");
  });
});

describe("Liked Songs", () => {
  const page = { total: 2, items: [{ track: likedTrack(SPOTIFY, "Known Song", "Known Band") }, { track: likedTrack(OTHER, "Summer Song", "Sun Band") }] };
  it("marks songs already in the collection and imports the rest once", async () => {
    mock.spotify.mockResolvedValue(page);
    const liked = await call("GET", "liked");
    expect(mock.spotify).toHaveBeenCalledWith(owner, "/me/tracks?limit=50&offset=0");
    expect(liked.data).toMatchObject({ offset: 0, total: 2, skipped: 0, next_offset: null });
    expect(liked.data["tracks"]).toEqual([
      { id: SPOTIFY, title: "Known Song", artist: "Known Band", album: "Liked Album", duration_ms: 180000, explicit: false, spotify_uri: `spotify:track:${SPOTIFY}`, imported: true },
      { id: OTHER, title: "Summer Song", artist: "Sun Band", album: "Liked Album", duration_ms: 180000, explicit: false, spotify_uri: `spotify:track:${OTHER}`, imported: false },
    ]);
    expect((await call("POST", "liked/import", { body: { ids: [SPOTIFY, OTHER] } })).data).toEqual({ imported: 1, preserved: 1 });
    expect((await call("POST", "liked/import", { body: { ids: [SPOTIFY, OTHER], offset: 0 } })).data).toEqual({ imported: 0, preserved: 2 });
    expect(mine("music_candidates")).toHaveLength(4);
    expect(mine("music_candidates").at(-1)).toMatchObject({ title: "Summer Song", category: "favorite", source: "spotify_library", spotify_id: OTHER, loved: true });
    expect(tables["music_candidates"]?.[0]).toMatchObject({ source: "user_input", loved: false });
  });
  it("answers 409 when the selection is not on that page or Spotify is not connected", async () => {
    mock.spotify.mockResolvedValue(page);
    expect((await call("POST", "liked/import", { body: { ids: ["c".repeat(22)] } })).status).toBe(409);
    mock.connection.mockResolvedValue({ connected: false, scopes: [], last_error: null });
    const r = await call("GET", "liked");
    expect(r.status).toBe(409);
    expect(r.json.error).toEqual({ code: "not_connected", message: "Connect Spotify first." });
    expect(mine("music_candidates")).toHaveLength(3);
  });
  it.each([[{}], [{ ids: [] }], [{ ids: ["bad"] }], [{ ids: [SPOTIFY], user_id: stranger }], [{ ids: Array(51).fill(SPOTIFY) }]])("rejects the import %j with 400", async (body) => {
    expect((await call("POST", "liked/import", { body })).status).toBe(400);
    expect((await call("GET", "liked", { query: "?offset=-1" })).status).toBe(400);
    expect(mock.spotify).not.toHaveBeenCalled();
  });
});
