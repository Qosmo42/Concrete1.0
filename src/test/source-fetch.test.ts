import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchSourceResponse } from "@/lib/source-fetch.server";
afterEach(() => { vi.unstubAllGlobals(); });
describe("Source reads in the published runtime", () => {
  it("uses supported manual redirects and preserves request headers and timeout", async () => {
    const request = vi.fn(async (_url: string | URL, init: RequestInit) => {
      if (init.redirect === "error") throw new TypeError('Invalid redirect value. Use "follow" or "manual".');
      return new Response("ok");
    });
    vi.stubGlobal("fetch", request);
    const signal = new AbortController().signal;
    const result = await fetchSourceResponse("https://example.com/", { headers: { "X-Connection-Api-Key": "test-only" }, signal });
    expect(await result.text()).toBe("ok");
    expect(request).toHaveBeenCalledWith("https://example.com/", { headers: { "X-Connection-Api-Key": "test-only" }, signal, redirect: "manual" });
  });
  it.each([301, 302, 303, 307, 308])("rejects a %s redirect without following or reading its private body", async (status) => {
    const response = new Response("private source response", { status, headers: { Location: "https://other.example/" } });
    const cancel = vi.spyOn(response.body!, "cancel");
    const request = vi.fn(async () => response);
    vi.stubGlobal("fetch", request);
    await expect(fetchSourceResponse("https://example.com/")).rejects.toThrow("Source redirects are not allowed.");
    expect(cancel).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledOnce();
  });
});