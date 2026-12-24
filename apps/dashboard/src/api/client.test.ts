/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, buildQuery, setCsrfToken, setUnauthorizedHandler } from "./client";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  setCsrfToken(null);
  setUnauthorizedHandler(null);
});
afterEach(() => vi.unstubAllGlobals());

const headersOf = (call: number): Record<string, string> =>
  (fetchMock.mock.calls[call]?.[1] as { headers: Record<string, string> }).headers;

describe("api client", () => {
  it("sends the CSRF token on non-GET requests and not on GET", async () => {
    setCsrfToken("tok");
    fetchMock.mockImplementation(() => Promise.resolve(json({ ok: true })));
    await api("/thing");
    await api("/thing", { method: "POST", body: { a: 1 } });
    expect(headersOf(0)["x-csrf-token"]).toBeUndefined();
    expect(headersOf(1)["x-csrf-token"]).toBe("tok");
    expect(headersOf(1)["content-type"]).toBe("application/json");
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      credentials: "same-origin",
      method: "POST",
    });
  });

  it("fetches the CSRF token from /auth/me when it is missing", async () => {
    fetchMock
      .mockResolvedValueOnce(json({ csrfToken: "fresh" }))
      .mockResolvedValueOnce(json({ ok: true }));
    await api("/tickets/1/close", { method: "POST" });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/auth/me");
    expect(headersOf(1)["x-csrf-token"]).toBe("fresh");
  });

  it("parses the API error envelope into ApiError", async () => {
    fetchMock.mockResolvedValue(
      json({ error: { code: "forbidden", message: "Nope", details: [{ path: "x" }] } }, 403),
    );
    const err = await api("/x").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 403,
      code: "forbidden",
      message: "Nope",
      details: [{ path: "x" }],
    });
  });

  it("falls back for non-JSON errors and network failures", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("boom", { status: 502, statusText: "Bad Gateway" }),
    );
    await expect(api("/x")).rejects.toMatchObject({ status: 502, code: "http_502" });
    fetchMock.mockRejectedValueOnce(new TypeError("fail"));
    await expect(api("/x")).rejects.toMatchObject({ status: 0, code: "network_error" });
  });

  it("calls the unauthorized handler on 401 for protected requests only", async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        json({ error: { code: "unauthorized", message: "Authentication required" } }, 401),
      ),
    );
    await expect(api("/tickets")).rejects.toBeInstanceOf(ApiError);
    expect(handler).toHaveBeenCalledTimes(1);
    await expect(api("/auth/me", { protectedRequest: false })).rejects.toBeInstanceOf(ApiError);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("returns undefined for 204 and builds query strings", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(api("/x", { method: "DELETE", protectedRequest: false })).resolves.toBeUndefined();
    expect(buildQuery({ a: "1", b: undefined, c: "", d: ["x", "y"], e: false })).toBe(
      "?a=1&d=x%2Cy&e=false",
    );
  });
});
