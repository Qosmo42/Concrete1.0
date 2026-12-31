import fs from "node:fs";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  isAllowedElectronPermission,
  isAllowedExternalUrl,
  isAuthorizedIpcSender,
  isExplicitDevMode,
  isTrustedNavigationUrl,
} from "../electron/securityPolicy.js";
import { createServerApp, type ServerAppHandle } from "../server/app.js";
import { ConfigStore } from "../server/config.js";
import { API_TOKEN_HEADER } from "../server/security.js";

function startIsolatedServer(fetchImpl: typeof fetch): Promise<{
  server: http.Server;
  handle: ServerAppHandle;
  port: number;
  baseUrl: string;
  configDir: string;
}> {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), "opensky-sec-"));
  const configStore = new ConfigStore({
    configPath: () => path.join(configDir, "config.json"),
  });
  const handle = createServerApp({ fetchImpl, configStore });

  return new Promise((resolve) => {
    const server = handle.app.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo;
      handle.registerBoundPort(addr.port);
      resolve({
        server,
        handle,
        port: addr.port,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        configDir,
      });
    });
  });
}

describe("Local API security boundary", () => {
  let active: Awaited<ReturnType<typeof startIsolatedServer>> | null = null;
  let upstreamCalls = 0;

  beforeEach(() => {
    upstreamCalls = 0;
  });

  afterEach(async () => {
    if (active) {
      await new Promise<void>((resolve) => active!.server.close(() => resolve()));
      fs.rmSync(active.configDir, { recursive: true, force: true });
      active = null;
    }
  });

  it("rejects missing or invalid auth tokens with 401 on every /api route and triggers zero upstream calls", async () => {
    const mockFetch: typeof fetch = async () => {
      upstreamCalls += 1;
      return new Response("{}", { status: 200 });
    };
    active = await startIsolatedServer(mockFetch);

    const routes: Array<{ method: string; path: string; body?: string }> = [
      { method: "GET", path: "/api/health" },
      { method: "GET", path: "/api/config" },
      { method: "POST", path: "/api/config", body: JSON.stringify({ orgoApiKey: "fake-value" }) },
      { method: "GET", path: "/api/orgo/workspaces" },
      { method: "POST", path: "/api/orgo/computers", body: JSON.stringify({ name: "vm-1" }) },
      { method: "GET", path: "/api/orgo/computers/comp_123/vnc" },
      { method: "POST", path: "/api/live/session", body: JSON.stringify({ sdp: "v=0" }) },
      {
        method: "POST",
        path: "/api/agent/run",
        body: JSON.stringify({ computerId: "comp_123", messages: [{ role: "user", content: "hi" }] }),
      },
      { method: "POST", path: "/api/agent/cancel", body: JSON.stringify({ computerId: "comp_123" }) },
    ];

    for (const r of routes) {
      // Missing token
      const resMissing = await fetch(`${active.baseUrl}${r.path}`, {
        method: r.method,
        headers: r.body ? { "Content-Type": "application/json" } : undefined,
        body: r.body,
      });
      expect(resMissing.status).toBe(401);

      // Wrong token
      const resWrong = await fetch(`${active.baseUrl}${r.path}`, {
        method: r.method,
        headers: {
          ...(r.body ? { "Content-Type": "application/json" } : {}),
          [API_TOKEN_HEADER]: "wrong-token-value",
        },
        body: r.body,
      });
      expect(resWrong.status).toBe(401);
    }

    expect(upstreamCalls).toBe(0);
  });

  it("blocks Origin: null, other localhost ports, and foreign origins with 403 and zero CORS headers", async () => {
    active = await startIsolatedServer(fetch);
    const token = active.handle.getAuthToken();

    const hostileOrigins = [
      "null",
      "file://",
      "https://evil.example",
      `http://127.0.0.1:${active.port + 1}`,
      `http://localhost:${active.port + 2}`,
    ];

    for (const origin of hostileOrigins) {
      const res = await fetch(`${active.baseUrl}/api/config`, {
        method: "GET",
        headers: {
          Origin: origin,
          [API_TOKEN_HEADER]: token,
        },
      });
      expect(res.status).toBe(403);
      expect(res.headers.get("access-control-allow-origin")).toBeNull();
    }

    // Exact trusted origin succeeds
    const okRes = await fetch(`${active.baseUrl}/api/config`, {
      method: "GET",
      headers: {
        Origin: active.baseUrl,
        [API_TOKEN_HEADER]: token,
      },
    });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("access-control-allow-origin")).toBe(active.baseUrl);
  });

  it("blocks DNS rebinding via spoofed Host headers with 403", async () => {
    active = await startIsolatedServer(fetch);
    const token = active.handle.getAuthToken();

    const net = await import("node:net");
    const rawResponse = await new Promise<string>((resolve, reject) => {
      const socket = net.createConnection({ host: "127.0.0.1", port: active!.port }, () => {
        socket.write(
          `GET /api/config HTTP/1.1\r\nHost: rebind.attacker.example:${active!.port}\r\n${API_TOKEN_HEADER}: ${token}\r\nConnection: close\r\n\r\n`,
        );
      });
      let data = "";
      socket.on("data", (chunk) => {
        data += chunk.toString("utf8");
      });
      socket.on("end", () => resolve(data));
      socket.on("error", reject);
    });

    expect(rawResponse).toContain("HTTP/1.1 403 Forbidden");
    expect(rawResponse).toContain("invalid_host");
  });

  it("requires application/json Content-Type on write routes (returns 415 otherwise)", async () => {
    active = await startIsolatedServer(fetch);
    const token = active.handle.getAuthToken();

    const resPlain = await fetch(`${active.baseUrl}/api/orgo/computers`, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        [API_TOKEN_HEADER]: token,
      },
      body: "{}",
    });
    expect(resPlain.status).toBe(415);

    const resNoCt = await fetch(`${active.baseUrl}/api/agent/cancel`, {
      method: "POST",
      headers: {
        [API_TOKEN_HEADER]: token,
      },
    });
    expect(resNoCt.status).toBe(415);
  });

  it("invalidates previous tokens immediately on session rotation (window close)", async () => {
    active = await startIsolatedServer(fetch);
    const firstToken = active.handle.getAuthToken();

    const before = await fetch(`${active.baseUrl}/api/health`, {
      headers: { [API_TOKEN_HEADER]: firstToken },
    });
    expect(before.status).toBe(200);

    const nextToken = active.handle.rotateAuthToken();
    expect(nextToken).not.toBe(firstToken);

    const afterOld = await fetch(`${active.baseUrl}/api/health`, {
      headers: { [API_TOKEN_HEADER]: firstToken },
    });
    expect(afterOld.status).toBe(401);

    const afterNew = await fetch(`${active.baseUrl}/api/health`, {
      headers: { [API_TOKEN_HEADER]: nextToken },
    });
    expect(afterNew.status).toBe(200);
  });
});

describe("Electron security policy", () => {
  it("defaults dev mode to false unless OPENSKY_DEV_MODE=1 is explicitly set", () => {
    expect(isExplicitDevMode({})).toBe(false);
    expect(isExplicitDevMode({ OPENSKY_DEV_MODE: "0" })).toBe(false);
    expect(isExplicitDevMode({ OPENSKY_DEV_MODE: "true" })).toBe(false);
    expect(isExplicitDevMode({ OPENSKY_DEV_MODE: "1" })).toBe(true);
  });

  it("blocks navigation away from exact trusted origin", () => {
    const trusted = "http://127.0.0.1:54321";
    expect(isTrustedNavigationUrl("http://127.0.0.1:54321/", trusted)).toBe(true);
    expect(isTrustedNavigationUrl("http://127.0.0.1:54321/settings", trusted)).toBe(true);
    expect(isTrustedNavigationUrl("http://127.0.0.1:54322/", trusted)).toBe(false);
    expect(isTrustedNavigationUrl("https://evil.example/", trusted)).toBe(false);
    expect(isTrustedNavigationUrl("file:///etc/passwd", trusted)).toBe(false);
    expect(isTrustedNavigationUrl("javascript:alert(1)", trusted)).toBe(false);
  });

  it("allows only strict https:// URLs in openExternal", () => {
    expect(isAllowedExternalUrl("https://docs.orgo.ai")).toBe(true);
    expect(isAllowedExternalUrl("http://example.com")).toBe(false);
    expect(isAllowedExternalUrl("file:///tmp/test")).toBe(false);
    expect(isAllowedExternalUrl("javascript:alert(1)")).toBe(false);
    expect(isAllowedExternalUrl("smb://server/share")).toBe(false);
    expect(isAllowedExternalUrl("data:text/html,hi")).toBe(false);
  });

  it("verifies main-frame origin and WebContents identity for IPC senders", () => {
    const trusted = "http://127.0.0.1:54321";
    expect(
      isAuthorizedIpcSender({
        hasMainWindow: true,
        isSameWebContents: true,
        isMainFrame: true,
        senderFrameUrl: "http://127.0.0.1:54321/",
        trustedOrigin: trusted,
      }),
    ).toBe(true);

    // Reject subframes, wrong window, or foreign origin
    expect(
      isAuthorizedIpcSender({
        hasMainWindow: true,
        isSameWebContents: true,
        isMainFrame: false,
        senderFrameUrl: "http://127.0.0.1:54321/",
        trustedOrigin: trusted,
      }),
    ).toBe(false);
    expect(
      isAuthorizedIpcSender({
        hasMainWindow: true,
        isSameWebContents: true,
        isMainFrame: true,
        senderFrameUrl: "https://evil.example/",
        trustedOrigin: trusted,
      }),
    ).toBe(false);
  });

  it("grants only microphone permissions on exact trusted origin and denies clipboard/notifications", () => {
    const trusted = "http://127.0.0.1:54321";
    expect(isAllowedElectronPermission("media", "http://127.0.0.1:54321/", trusted)).toBe(true);
    expect(isAllowedElectronPermission("audioCapture", "http://127.0.0.1:54321/", trusted)).toBe(true);
    expect(isAllowedElectronPermission("clipboard-read", "http://127.0.0.1:54321/", trusted)).toBe(false);
    expect(isAllowedElectronPermission("notifications", "http://127.0.0.1:54321/", trusted)).toBe(false);
    expect(isAllowedElectronPermission("media", "https://evil.example/", trusted)).toBe(false);
  });
});
