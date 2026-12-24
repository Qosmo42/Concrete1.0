// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { importWithBrowserFallback, readPodcastInBrowser, type PodcastImportResult } from "@/lib/podcast-reader";
import { parsePodcastReaderSnapshot } from "@/lib/podcast-player";
import { readPodcastForImport } from "@/lib/podcast-player.server";

const url = "https://feeds.captivate.fm/tech-talk-yall/";
const snapshot = JSON.stringify({ status: "ok", feed: { url, title: "Public test show" }, items: [{ title: "Public test episode", guid: "one", enclosure: { link: "https://audio.example.com/one.mp3", type: "audio/mpeg" } }] });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe("Podcast reader hosting fallback", () => {
  it("asks for a browser read after an HTTP failure without fetching the feed host", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("blocked", { status: 403 }));
    vi.stubGlobal("fetch", fetch); vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await readPodcastForImport(url)).toBeNull();
    expect(fetch).toHaveBeenCalledOnce();
    expect(String(fetch.mock.calls[0]?.[0])).toBe(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(url)}`);
  });
  it("validates a browser snapshot server-side without repeating the blocked request", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect((await readPodcastForImport(url, snapshot))?.episodes).toHaveLength(1);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects a snapshot for another feed", () => {
    expect(() => parsePodcastReaderSnapshot("https://example.com/other", snapshot)).toThrow("different podcast feed");
  });
  it("rejects oversized UTF-8 snapshots and removes unsafe audio enclosures", () => {
    expect(() => parsePodcastReaderSnapshot(url, "é".repeat(1500001))).toThrow("safe limit");
    expect(parsePodcastReaderSnapshot(url, snapshot.replace("https://audio.example.com/one.mp3", "https://127.0.0.1/one.mp3")).episodes).toEqual([]);
  });
  it("uses the fallback once for a failed import, sending no credentials to the public reader", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(snapshot)); vi.stubGlobal("fetch", fetch);
    const save = vi.fn< (data: { url: string; readerResponse?: string }) => Promise<PodcastImportResult> >()
      .mockResolvedValueOnce({ requiresBrowserRead: true, url }).mockResolvedValueOnce({ added: 1, message: "saved" });
    expect(await importWithBrowserFallback({ url }, save)).toEqual({ added: 1, message: "saved" });
    expect(save).toHaveBeenLastCalledWith({ url, readerResponse: snapshot });
    expect(fetch).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ credentials: "omit", redirect: "error" }));
  });
  it("does not read in the browser after a successful server import or a rejected owner check", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    await importWithBrowserFallback({ readerResponse: snapshot }, async () => ({ added: 0, message: "already saved" }));
    await expect(importWithBrowserFallback({ readerResponse: snapshot }, async () => { throw new Error("Unauthorized"); })).rejects.toThrow("Unauthorized");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("cancels oversized reader responses before accepting metadata", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x".repeat(3000001))));
    await expect(readPodcastInBrowser(url)).rejects.toThrow("safe limit");
  });
});