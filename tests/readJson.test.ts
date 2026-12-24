import { describe, expect, it } from "vitest";
import { readJson } from "../src/readJson.js";

describe("readJson", () => {
  it("refuses an HTML error page before parsing JSON", async () => {
    const response = new Response("<!doctype html><html><body>Gateway Timeout</body></html>", {
      status: 504,
      headers: { "content-type": "text/html; charset=utf-8" },
    });

    await expect(readJson(response)).rejects.toThrow(/web page instead of a grading result/i);
    await expect(readJson(response.clone())).rejects.not.toThrow(/Unexpected token|<!doctype/i);
  });

  it("returns JSON bodies and surfaces API details", async () => {
    const ok = new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
    await expect(readJson<{ ok: boolean }>(ok)).resolves.toEqual({ ok: true });

    const failed = new Response(JSON.stringify({ error: "rate_limited", detail: "Wait a few minutes and try again." }), {
      status: 429,
      headers: { "content-type": "application/json" },
    });
    await expect(readJson(failed)).rejects.toThrow(/Wait a few minutes/);
  });
});
