// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadLinkInput, isCaptivateEpisodeUrl, isCaptivateMediaUrl } from "@/lib/captivate-download";
import { resolveCaptivateDownload } from "@/lib/captivate-download.server";
const source = "https://episodes.captivate.fm/episode/eb4903e5-58bd-4d44-8d32-e5d96e76869b.mp3";
const target = "https://podcasts.captivate.fm/media/e9022bdf-e0cd-4365-aea4-61321dc01f07/Episode-442.mp3";
afterEach(() => vi.unstubAllGlobals());
describe("Bounded Captivate redirect resolution", () => {
  it("accepts only episode IDs and fixed HTTPS source paths", () => {
    expect(downloadLinkInput.safeParse({ episodeId: "not-uuid" }).success).toBe(false);
    expect(isCaptivateEpisodeUrl(source)).toBe(true);
    for (const value of [source.replace("https:", "http:"), source.replace("episodes.captivate.fm", "episodes.captivate.fm.evil.example"), source.replace("https://", "https://user:password@"), source + "?redirect=https://evil.example", source.replace("/episode/", "/other/"), "http://127.0.0.1/audio.mp3"]) expect(isCaptivateEpisodeUrl(value)).toBe(false);
  });
  it("returns only validated Captivate media paths without following or downloading them", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 302, headers: { Location: target } })); vi.stubGlobal("fetch", fetcher);
    expect(await resolveCaptivateDownload(source)).toBe(target);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(source, expect.objectContaining({ method: "HEAD", redirect: "manual", credentials: "omit", signal: expect.any(AbortSignal) }));
  });
  it.each(["https://127.0.0.1/audio.mp3", target.replace("podcasts.captivate.fm", "podcasts.captivate.fm.evil.example"), target.replace("https://", "https://user:pass@"), target + "?token=anything", "/relative.mp3", source])("rejects unsafe redirect %s", async location => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 302, headers: { Location: location } })));
    expect(isCaptivateMediaUrl(location)).toBe(false); expect(await resolveCaptivateDownload(source)).toBeNull();
  });
  it("never requests arbitrary sources, and treats failed/nonredirect responses as unavailable", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("timeout")); vi.stubGlobal("fetch", fetcher);
    expect(await resolveCaptivateDownload("https://evil.example/file.mp3")).toBeNull(); expect(fetcher).not.toHaveBeenCalled();
    expect(await resolveCaptivateDownload(source)).toBeNull();
    fetcher.mockResolvedValue(new Response(null, { status: 200, headers: { Location: target } }));
    expect(await resolveCaptivateDownload(source)).toBeNull();
  });
});