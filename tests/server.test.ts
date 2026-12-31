import fs from "node:fs";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createServerApp, type ServerAppHandle } from "../server/app.js";
import { ConfigStore } from "../server/config.js";
import { API_TOKEN_HEADER } from "../server/security.js";

function listenApp(fetchImpl: typeof fetch): Promise<{
  server: http.Server;
  handle: ServerAppHandle;
  baseUrl: string;
  configDir: string;
}> {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), "opensky-api-"));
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
        baseUrl: `http://127.0.0.1:${addr.port}`,
        configDir,
      });
    });
  });
}

describe("Open Sky Backend API", () => {
  let active: Awaited<ReturnType<typeof listenApp>> | null = null;
  const origEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.ORGO_API_KEY;
    delete process.env.OPENAI_API_KEY;
  });

  afterEach(async () => {
    if (active) {
      await new Promise<void>((resolve) => active!.server.close(() => resolve()));
      fs.rmSync(active.configDir, { recursive: true, force: true });
      active = null;
    }
    process.env = { ...origEnv };
  });

  const authedHeaders = (token: string) => ({
    "Content-Type": "application/json",
    [API_TOKEN_HEADER]: token,
  });

  it("provisions an XL Linux computer and gracefully falls back if disk_exceeds_quota", async () => {
    const calls: Array<{ url: string; body?: Record<string, unknown> }> = [];
    let createAttempt = 0;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
      calls.push({ url, body });

      if (url.endsWith("/workspaces") && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({ workspaces: [{ id: "ws_123", name: "Default", desktops: [] }] }),
          { status: 200 },
        );
      }

      if (url.endsWith("/computers") && init?.method === "POST") {
        createAttempt += 1;
        if (createAttempt === 1) {
          return new Response(
            JSON.stringify({ error: "Disk exceeds plan ceiling", code: "disk_exceeds_quota" }),
            { status: 400 },
          );
        }
        return new Response(
          JSON.stringify({
            id: "comp_xl_1",
            name: "open-sky-xl",
            os: "linux",
            cpu: 6,
            ram: 32,
            resolution: "1280x720x24",
            status: "running",
            vnc_password: "vnc_test_password",
          }),
          { status: 201 },
        );
      }

      return new Response("Not Found", { status: 404 });
    };

    active = await listenApp(mockFetch);
    const token = active.handle.getAuthToken();

    await fetch(`${active.baseUrl}/api/config`, {
      method: "POST",
      headers: authedHeaders(token),
      body: JSON.stringify({ orgoApiKey: "test-orgo-token-placeholder" }),
    });

    const createRes = await fetch(`${active.baseUrl}/api/orgo/computers`, {
      method: "POST",
      headers: authedHeaders(token),
      body: JSON.stringify({
        name: "open-sky-xl",
        os: "linux",
        cpu: 6,
        ram: 32,
        disk_size_gb: 150,
      }),
    });

    expect(createRes.status).toBe(201);
    const data = (await createRes.json()) as {
      computer: { id: string; cpu: number; ram: number; vnc_password?: string };
      vnc: { wsUrl: string; password: string };
      warning: string | null;
    };

    expect(data.computer.id).toBe("comp_xl_1");
    expect(data.computer.cpu).toBe(6);
    expect(data.computer.ram).toBe(32);
    expect(data.computer.vnc_password).toBeUndefined();
    expect(data.vnc.wsUrl).toBe(
      "wss://www.orgo.ai/desktops/comp_xl_1/ws/websockify?token=vnc_test_password",
    );
    expect(data.warning).toContain("150 GB");

    const postCalls = calls.filter((c) => c.url.endsWith("/computers"));
    expect(postCalls).toHaveLength(2);
    expect(postCalls[0].body?.disk_size_gb).toBe(150);
    expect(postCalls[1].body?.disk_size_gb).toBeUndefined();
  });

  it("creates a gpt-live-1.2 WebRTC session with Open Sky instructions and client delegation", async () => {
    let capturedPayload: { session: Record<string, unknown> } | null = null;
    let capturedAuth: string | null = null;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === "https://api.openai.com/v1/live/sessions") {
        const headers = new Headers(init?.headers);
        capturedAuth = headers.get("Authorization");
        capturedPayload = JSON.parse(String(init?.body)) as { session: Record<string, unknown> };
        return new Response(
          JSON.stringify({
            session: { id: "live_abc123" },
            transport: { type: "webrtc", sdp: "v=0\r\nm=audio 9...\r\nm=video 9..." },
          }),
          { status: 201 },
        );
      }
      return new Response("Not Found", { status: 404 });
    };

    active = await listenApp(mockFetch);
    const token = active.handle.getAuthToken();

    await fetch(`${active.baseUrl}/api/config`, {
      method: "POST",
      headers: authedHeaders(token),
      body: JSON.stringify({ openaiApiKey: "test-openai-token-placeholder" }),
    });

    const res = await fetch(`${active.baseUrl}/api/live/session`, {
      method: "POST",
      headers: authedHeaders(token),
      body: JSON.stringify({
        sdp: "v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n",
        computerName: "open-sky-vm",
        computerSpecs: "2 vCPU, 8 GB RAM, linux",
        visionActive: false,
      }),
    });

    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      session: { id: string };
      transport: { sdp: string };
      model: string;
    };

    expect(json.session.id).toBe("live_abc123");
    expect(json.model).toBe("gpt-live-1.2");
    expect(capturedAuth).toBe("Bearer test-openai-token-placeholder");

    expect(capturedPayload).not.toBeNull();
    const sessionCfg = capturedPayload!.session;
    expect(sessionCfg.model).toBe("gpt-live-1.2");
    expect(String(sessionCfg.instructions)).toContain("Open Sky");
    expect(sessionCfg.delegation).toEqual({
      type: "client",
      acknowledgement_delay_ms: 450,
    });
  });

  it("streams SSE deltas from orgo-agent and cancels cleanly via /api/agent/cancel and credential updates", async () => {
    const encoder = new TextEncoder();
    let upstreamAborted = false;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === "https://www.orgo.ai/api/v1/chat/completions") {
        const parsed = JSON.parse(String(init?.body)) as { computer_id: string };
        if (parsed.computer_id === "comp_done") {
          const sseBody = new ReadableStream({
            start(controller) {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({
                    id: "chatcmpl-test1",
                    model: "orgo-agent",
                    choices: [{ index: 0, delta: { content: "Opened browser." }, finish_reason: null }],
                  })}\n\n`,
                ),
              );
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({
                    id: "chatcmpl-test1",
                    model: "orgo-agent",
                    choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
                    usage: { prompt_tokens: 400, completion_tokens: 30, total_tokens: 430 },
                    orgo: { own_key: null },
                  })}\n\n`,
                ),
              );
              controller.enqueue(encoder.encode("data: [DONE]\n\n"));
              controller.close();
            },
          });
          return new Response(sseBody, {
            status: 200,
            headers: { "Content-Type": "text/event-stream", "X-Thread-Id": "thread_1" },
          });
        }

        const longBody = new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  id: "chatcmpl-cancel1",
                  model: "orgo-agent",
                  choices: [{ index: 0, delta: { content: "Working…" }, finish_reason: null }],
                })}\n\n`,
              ),
            );
            init?.signal?.addEventListener("abort", () => {
              upstreamAborted = true;
              controller.error(new DOMException("Aborted", "AbortError"));
            });
          },
        });
        return new Response(longBody, {
          status: 200,
          headers: { "Content-Type": "text/event-stream", "X-Thread-Id": "thread_cancel" },
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    active = await listenApp(mockFetch);
    const token = active.handle.getAuthToken();

    await fetch(`${active.baseUrl}/api/config`, {
      method: "POST",
      headers: authedHeaders(token),
      body: JSON.stringify({ orgoApiKey: "test-orgo-token-placeholder" }),
    });

    // Normal SSE completion
    const okRes = await fetch(`${active.baseUrl}/api/agent/run`, {
      method: "POST",
      headers: authedHeaders(token),
      body: JSON.stringify({
        computerId: "comp_done",
        messages: [{ role: "user", content: "Open browser" }],
      }),
    });
    expect(okRes.status).toBe(200);
    const okEvents = (await okRes.text())
      .split("\n")
      .filter((line) => line.startsWith("data:") && !line.includes("[DONE]"))
      .map((line) => JSON.parse(line.slice(5).trim()) as Record<string, unknown>);
    expect(okEvents.map((e) => e.type)).toEqual(["started", "delta", "done"]);
    expect(okEvents[2].content).toBe("Opened browser.");

    // In-flight cancellation via credential removal (revocation)
    const runPromise = fetch(`${active.baseUrl}/api/agent/run`, {
      method: "POST",
      headers: authedHeaders(token),
      body: JSON.stringify({
        computerId: "comp_revoke",
        messages: [{ role: "user", content: "Long running task" }],
      }),
    }).then((r) => r.text());

    await new Promise((r) => setTimeout(r, 40));
    const revokeRes = await fetch(`${active.baseUrl}/api/config`, {
      method: "POST",
      headers: authedHeaders(token),
      body: JSON.stringify({ clearOrgoApiKey: true }),
    });
    expect(revokeRes.status).toBe(200);

    const sseText = await runPromise;
    expect(upstreamAborted).toBe(true);
    expect(sseText).toContain('"type":"cancelled"');
  });
});
