// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { audioDownloadVersion, downloadAudio, expireAudioDownloads, listAudioDownloads, localAudioUrl, markDownloadPlayed, purgeAudioDownloads, shouldExpireDownload, type DownloadRecord } from "@/lib/audio-downloads";
import type { Episode } from "@/lib/radio";
const DAY = 86400000;
const episode: Episode = { id: "general-fixture", stationId: "curiosity", title: "General download fixture", description: "Not personal content", duration: 10, audio: "https://example.com/fixture.mp3", audioVersion: "owner/attempt/audio.mp3", transcript: "", sample: false, privacy: "general" };
const fetchAudio = vi.fn();
function fakeCaches() {
  const buckets = new Map<string, Map<string, Response>>();
  return { keys: async () => [...buckets.keys()], delete: async (name: string) => buckets.delete(name), open: async (name: string) => {
    if (!buckets.has(name)) buckets.set(name, new Map()); const bucket = buckets.get(name)!;
    return { match: async (key: Request) => bucket.get(key.url)?.clone(), put: async (key: Request, response: Response) => { bucket.set(key.url, response.clone()); }, delete: async (key: Request) => bucket.delete(key.url), keys: async () => [...bucket.keys()].map(url => new Request(url)) };
  } };
}
describe("Private local audio downloads", () => {
  beforeEach(() => { vi.stubGlobal("caches", fakeCaches()); vi.stubGlobal("fetch", fetchAudio); fetchAudio.mockReset(); fetchAudio.mockImplementation(async () => new Response("general audio bytes", { headers: { "Content-Type": "audio/mpeg" } })); });
  afterEach(() => vi.unstubAllGlobals());
  it("stores a complete owner-local audio file without credentials and reuses it", async () => {
    await downloadAudio("owner", episode, new AbortController().signal);
    expect(await listAudioDownloads("owner")).toEqual([{ id: episode.id, version: await audioDownloadVersion(episode), bytes: 19, playedAt: null, expired: false }]);
    expect(fetchAudio).toHaveBeenCalledWith(episode.audio, expect.objectContaining({ credentials: "omit", mode: "cors" }));
    await downloadAudio("owner", { ...episode, audio: "https://example.com/renewed-signed-url.mp3" }, new AbortController().signal);
    expect(fetchAudio).toHaveBeenCalledTimes(1);
    const url = await localAudioUrl("owner", episode); expect(url).toMatch(/^blob:/); if (url) URL.revokeObjectURL(url);
  });
  it("never reads a different owner's downloaded file and discards other owner caches", async () => {
    await downloadAudio("owner", episode, new AbortController().signal);
    expect(await localAudioUrl("visitor", episode)).toBeNull();
    await purgeAudioDownloads("visitor"); expect(await listAudioDownloads("owner")).toEqual([]);
    await downloadAudio("visitor", episode, new AbortController().signal); await purgeAudioDownloads(); expect(await caches.keys()).toEqual([]);
  });
  it("rejects old-version audio after a remake but accepts unchanged signed-url renewal", async () => {
    await downloadAudio("owner", episode, new AbortController().signal);
    expect(await localAudioUrl("owner", { ...episode, audioVersion: "owner/new-attempt/audio.mp3" })).toBeNull();
    await downloadAudio("owner", { ...episode, audioVersion: "owner/new-attempt/audio.mp3" }, new AbortController().signal);
    expect(fetchAudio).toHaveBeenCalledTimes(2);
  });
  it.each([new Response("", { headers: { "Content-Type": "audio/mpeg" } }), new Response("HTML error", { headers: { "Content-Type": "text/html" } }), new Response("partial", { status: 206, headers: { "Content-Type": "audio/mpeg" } })])("never stores empty, HTML or partial audio", async response => {
    fetchAudio.mockResolvedValue(response);
    await expect(downloadAudio("owner", episode, new AbortController().signal)).rejects.toThrow(); expect(await listAudioDownloads("owner")).toEqual([]);
  });
  it("does not store a failed CORS download or an aborted owner-session download", async () => {
    fetchAudio.mockRejectedValueOnce(new TypeError("CORS")); await expect(downloadAudio("owner", episode, new AbortController().signal)).rejects.toThrow();
    const controller = new AbortController(); controller.abort();
    await expect(downloadAudio("owner", episode, controller.signal)).rejects.toThrow(); expect(await listAudioDownloads("owner")).toEqual([]);
  });
  it("downloads Captivate through the private relay after a blocked redirect, preserving the original version and clip retention", async () => {
    const { audioVersion: _version, ...withoutVersion } = episode;
    const podcast = { ...withoutVersion, audio: "https://episodes.captivate.fm/episode/eb4903e5-58bd-4d44-8d32-e5d96e76869b.mp3" };
    const resolve = vi.fn().mockResolvedValue(new Response("general audio bytes", { headers: { "Content-Type": "audio/mpeg" } }));
    fetchAudio.mockRejectedValueOnce(new TypeError("CORS redirect"));
    await downloadAudio("owner", podcast, new AbortController().signal, resolve);
    expect(resolve).toHaveBeenCalledWith(episode.id, expect.any(AbortSignal));
    expect(fetchAudio).toHaveBeenCalledTimes(1);
    expect((await listAudioDownloads("owner"))[0]?.version).toBe(await audioDownloadVersion(podcast));
    await markDownloadPlayed("owner", episode.id, 1000);
    await expireAudioDownloads("owner", new Set([episode.id]), null, true, 100 * DAY);
    expect((await listAudioDownloads("owner"))[0]?.expired).toBe(false);
  });
  it("never relays other hosts, saves denied responses or downloads after abort", async () => {
    const resolve = vi.fn().mockResolvedValue(new Response("Unauthorized", { status: 401 }));
    fetchAudio.mockRejectedValue(new TypeError("CORS"));
    await expect(downloadAudio("owner", episode, new AbortController().signal, resolve)).rejects.toThrow();
    expect(resolve).not.toHaveBeenCalled();
    const podcast = { ...episode, audio: "https://episodes.captivate.fm/episode/eb4903e5-58bd-4d44-8d32-e5d96e76869b.mp3" };
    await expect(downloadAudio("owner", podcast, new AbortController().signal, resolve)).rejects.toThrow();
    expect(fetchAudio).toHaveBeenCalledTimes(2);
    const controller = new AbortController(); controller.abort(); resolve.mockClear();
    await expect(downloadAudio("owner", podcast, controller.signal, resolve)).rejects.toThrow();
    expect(resolve).not.toHaveBeenCalled(); expect(await listAudioDownloads("owner")).toEqual([]);
  });
  it("refuses oversized files before buffering and leaves clipped files untouched when storage is full", async () => {
    fetchAudio.mockResolvedValueOnce(new Response("oversized", { headers: { "Content-Type": "audio/mpeg", "Content-Length": String(257 * 1024 * 1024) } }));
    await expect(downloadAudio("owner", episode, new AbortController().signal)).rejects.toThrow("too large");
    const cache = await caches.open("mickeyradio-audio-v1-owner");
    await cache.put(new Request("https://mickeyradio-cache.invalid/audio/protected"), new Response("protected", { headers: { "Content-Type": "audio/mpeg", "X-Radio-Bytes": String(1024 * 1024 * 1024) } }));
    await expect(downloadAudio("owner", episode, new AbortController().signal)).rejects.toThrow("storage is full");
    expect(await listAudioDownloads("owner")).toHaveLength(1);
    expect(await (await cache.match(new Request("https://mickeyradio-cache.invalid/audio/protected")))?.text()).toBe("protected");
  });
  it("records first full completion, retains audio until seven days, then removes only the local file", async () => {
    await downloadAudio("owner", episode, new AbortController().signal);
    await markDownloadPlayed("owner", episode.id, 1000); await markDownloadPlayed("owner", episode.id, 5000);
    expect((await listAudioDownloads("owner"))[0]?.playedAt).toBe(1000);
    await expireAudioDownloads("owner", new Set(), null, true, 1000 + 7 * DAY - 1);
    expect((await listAudioDownloads("owner"))[0]?.expired).toBe(false);
    await expireAudioDownloads("owner", new Set(), null, true, 1000 + 7 * DAY);
    expect((await listAudioDownloads("owner"))[0]).toMatchObject({ expired: true, bytes: 0, playedAt: 1000 });
    expect(await localAudioUrl("owner", episode)).toBeNull();
  });
  it("always protects clipped audio and unplayed files even far beyond seven days", async () => {
    await downloadAudio("owner", episode, new AbortController().signal);
    await expireAudioDownloads("owner", new Set(), null, true, 100 * DAY);
    expect((await listAudioDownloads("owner"))[0]?.expired).toBe(false);
    await markDownloadPlayed("owner", episode.id, 1000);
    await expireAudioDownloads("owner", new Set([episode.id]), null, true, 100 * DAY);
    expect((await listAudioDownloads("owner"))[0]?.expired).toBe(false);
  });
  it("refuses cleanup without complete clip protection or for the current episode", () => {
    const record: DownloadRecord = { id: episode.id, version: "fixture", bytes: 100, playedAt: 1000, expired: false };
    expect(shouldExpireDownload(record, 100 * DAY, new Set(), null, false)).toBe(false);
    expect(shouldExpireDownload(record, 100 * DAY, new Set(), episode.id, true)).toBe(false);
    expect(shouldExpireDownload(record, 100 * DAY, new Set(), null, true)).toBe(true);
  });
});