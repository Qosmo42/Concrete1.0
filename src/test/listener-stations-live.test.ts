// @vitest-environment node
import { expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { handleListener, listenerHash, mintListenerToken } from "@/lib/listener.server";
import { stations } from "@/lib/radio";
const owner = process.env["LISTENER_TEST_OWNER_ID"];
it.skipIf(!owner)("reads real Cloud station aggregates and filtered pages with owner isolation", async () => {
  const deviceId = randomUUID(), foreignDeviceId = randomUUID(), foreignOwner = randomUUID(), token = mintListenerToken();
  const stationId = `listener-check-${randomUUID()}`, foreignStation = `foreign-check-${randomUUID()}`;
  const episodeIds = Array.from({ length: 5 }, () => randomUUID());
  const get = (path: string) => fetch(`http://localhost:8080/api/public/listener/v1/${path}`, { headers: { Authorization: `Bearer ${token}` } });
  try {
    expect((await db.from("stations").insert([stationId, foreignStation].map(id => ({ id, name: "General station API development fixture", description: "Temporary test metadata, not a registry station.", accent: "teal", sort_order: 999 })))).error).toBeNull();
    expect((await db.from("listener_devices").insert([{ id: deviceId, user_id: owner!, name: "Station API development fixture", token_hash: listenerHash(token) }, { id: foreignDeviceId, user_id: foreignOwner, name: "Foreign development fixture", token_hash: listenerHash(mintListenerToken()) }])).error).toBeNull();
    const dates = ["2020-01-01T00:00:00Z", "2020-01-02T00:00:00Z", "2020-01-03T00:00:00Z", "2020-01-04T00:00:00Z", "2020-01-05T00:00:00Z"];
    expect((await db.from("episodes").insert(episodeIds.map((id, n) => ({ id, user_id: n === 4 ? foreignOwner : owner!, station_id: n === 4 ? foreignStation : stationId, title: "General station API development fixture", description: "Not personal content.", is_sample: n === 3, audio_url: n === 0 ? "https://example.com/test.mp3" : null, audio_path: n === 1 ? `${owner}/development-fixture.mp3` : null, created_at: dates[n]! })))).error).toBeNull();
    const response = await get("stations"); expect(response.status).toBe(200); expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const catalogue = (await response.json()).stations as { id: string; episode_count: number; playable_count: number; latest_episode_at: string | null }[];
    expect(catalogue.slice(0, stations.length).map(s => s.id)).toEqual(stations.map(s => s.id));
    expect(catalogue.find(s => s.id === stationId)).toMatchObject({ episode_count: 3, playable_count: 2 });
    expect(Date.parse(catalogue.find(s => s.id === stationId)?.latest_episode_at ?? "")).toBe(Date.parse(dates[2]!));
    expect(catalogue.some(s => s.id === foreignStation)).toBe(false); expect(catalogue.at(-1)?.id).toBe("podcasts");
    const page = await get(`episodes?station_id=${stationId}&offset=0&limit=1`); expect(page.status).toBe(200);
    expect((await page.json()).episodes).toEqual([expect.objectContaining({ id: episodeIds[2], audio_url: null })]);
    // The middle fixture has a private-path reference but no storage object.
    // Choose the oldest page to exercise actual HTTPS audio without signing it.
    const last = await get(`episodes?station_id=${stationId}&offset=2&limit=1`); expect(last.status).toBe(200);
    expect((await last.json()).episodes).toEqual([expect.objectContaining({ id: episodeIds[0], station_id: stationId, station_artwork_url: null })]);
    expect((await get(`episodes?station_id=${foreignStation}`)).status).toBe(400);
    expect((await db.rpc("listener_station_counts", { p_device: foreignDeviceId })).data).toEqual([]);
    expect((await db.from("listener_devices").update({ revoked_at: new Date().toISOString() }).eq("id", deviceId)).error).toBeNull();
    expect((await db.rpc("listener_station_counts", { p_device: deviceId })).data).toEqual([]);
    expect((await get("stations")).status).toBe(401);
    const denied = await handleListener(new Request("http://localhost:8080/api/public/listener/v1/stations"), "stations");
    expect(denied.status).toBe(401);
  } finally {
    expect((await db.from("episodes").delete().in("id", episodeIds)).error).toBeNull();
    expect((await db.from("stations").delete().in("id", [stationId, foreignStation])).error).toBeNull();
    expect((await db.from("listener_devices").delete().in("id", [deviceId, foreignDeviceId])).error).toBeNull();
  }
}, 45000);