import { createServer } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const groqComplete = vi.fn();

vi.mock("../server/groqCoach.js", async () => {
  const actual = await vi.importActual<typeof import("../server/groqCoach.js")>("../server/groqCoach.js");
  return {
    ...actual,
    groqConfigured: () => true,
    activeGroqModel: () => "openai/gpt-oss-120b",
    groqComplete,
  };
});

const { createApp } = await import("../server/app.js");
const { LIMITS, consumePaidGroqCall, paidGroqCallsUsed, resetRateLimits, resetShortWindows, takeChatTurn } = await import("../server/rateLimit.js");
const { createSession, sessionCount } = await import("../server/sessions.js");

const app = createApp();
const server = createServer(app);
let base = "";

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  base = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

beforeEach(() => {
  resetRateLimits();
  groqComplete.mockReset();
  groqComplete.mockResolvedValue({
    text: "Live coach reply.",
    toolCalls: [],
    inputTokens: 12,
    outputTokens: 4,
    tokenSource: "provider",
    model: "openai/gpt-oss-120b",
    finishReason: "stop",
  });
});

async function openSession() {
  return fetch(`${base}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ engine: "v2-fixed" }),
  }).then((response) => response.json());
}

describe("spend protection", () => {
  it("rejects an overlong chat message before any model call", async () => {
    const session = await openSession();
    const response = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: session.sessionId,
        message: "x".repeat(LIMITS.maxMessageChars + 1),
      }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.detail).toMatch(/1500/);
    expect(groqComplete).not.toHaveBeenCalled();
  });

  it("falls back to the studio coach after the paid chat budget is used", async () => {
    const session = await openSession();
    for (let index = 0; index < LIMITS.chatPaidPerSession; index += 1) {
      const response = await fetch(`${base}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: session.sessionId, message: "Grade my essay" }),
      });
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.provider).toBe("groq");
    }
    expect(groqComplete).toHaveBeenCalledTimes(LIMITS.chatPaidPerSession);

    const fallback = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: session.sessionId, message: "Grade my essay" }),
    });
    expect(fallback.status).toBe(200);
    const body = await fallback.json();
    expect(body.provider).toBe("studio");
    expect(body.modelNote).toMatch(/demo coach/i);
    expect(groqComplete).toHaveBeenCalledTimes(LIMITS.chatPaidPerSession);
  });

  it("returns a friendly 429 after the hard session chat limit", async () => {
    const session = await openSession();
    for (let index = 0; index < LIMITS.chatHardPerSession; index += 1) {
      const response = await fetch(`${base}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: session.sessionId, message: "Grade my essay" }),
      });
      expect(response.status).toBe(200);
    }

    const blocked = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: session.sessionId, message: "Grade my essay" }),
    });
    expect(blocked.status).toBe(429);
    const body = await blocked.json();
    expect(body.error).toBe("rate_limited");
    expect(body.detail).toMatch(/wait a few minutes/i);
  });

  it("returns a friendly 429 after the per-IP session creation limit", async () => {
    for (let index = 0; index < 40; index += 1) {
      const response = await fetch(`${base}/api/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ engine: "v2-fixed" }),
      });
      expect(response.status).toBe(200);
    }

    const blocked = await fetch(`${base}/api/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ engine: "v2-fixed" }),
    });
    expect(blocked.status).toBe(429);
    const body = await blocked.json();
    expect(body.error).toBe("rate_limited");
    expect(body.detail).toMatch(/wait a few minutes/i);
  });

  it("keeps stored sessions at the memory cap", () => {
    for (let index = 0; index < 248; index += 1) {
      createSession("v2-fixed");
    }
    expect(sessionCount()).toBeLessThanOrEqual(240);
  });

  it("counts each paid Groq call against the daily ceiling", async () => {
    groqComplete.mockImplementation(async (messages: Array<{ role: string }>) => {
      const sawTool = messages.some((message) => message.role === "tool");
      if (!sawTool) {
        return {
          text: "",
          toolCalls: [{ id: "call_load", name: "load_rubric", arguments: { rubricId: "argumentative-standard" } }],
          inputTokens: 12,
          outputTokens: 4,
          tokenSource: "provider",
          model: "openai/gpt-oss-120b",
          finishReason: "tool_calls",
        };
      }
      return {
        text: "Live coach reply.",
        toolCalls: [],
        inputTokens: 12,
        outputTokens: 4,
        tokenSource: "provider",
        model: "openai/gpt-oss-120b",
        finishReason: "stop",
      };
    });

    const session = await openSession();
    const response = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: session.sessionId, message: "Grade my essay" }),
    });
    expect(response.status).toBe(200);
    expect(groqComplete.mock.calls.length).toBeGreaterThan(1);
    expect(paidGroqCallsUsed()).toBe(groqComplete.mock.calls.length);
  });

  it("falls back to the studio coach after the daily Groq ceiling", async () => {
    for (let index = 0; index < LIMITS.groqPaidPerDay; index += 1) {
      expect(consumePaidGroqCall()).toBe(true);
    }
    expect(consumePaidGroqCall()).toBe(false);
    expect(takeChatTurn("203.0.113.40", "daily-over").paid).toBe(false);

    const session = await openSession();
    const response = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: session.sessionId, message: "Grade my essay" }),
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.provider).toBe("studio");
    expect(body.modelNote).toMatch(/demo coach/i);
  });

  it("falls back to the studio coach after the paid experiment budget is used", async () => {
    async function runPaidExperiment() {
      const started = await fetch(`${base}/api/experiment`, { method: "POST" }).then((response) => response.json());
      for (const engine of ["v1-buggy", "v2-fixed"]) {
        for (let turnIndex = 0; turnIndex < 3; turnIndex += 1) {
          const turn = await fetch(`${base}/api/experiment/turn`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ experimentId: started.experimentId, engine, turnIndex }),
          });
          expect(turn.status).toBe(200);
        }
      }
      return fetch(`${base}/api/experiment/${started.experimentId}`).then((response) => response.json());
    }

    const first = await runPaidExperiment();
    expect(first.fixed.engine).toBe("v2-fixed");
    expect(groqComplete.mock.calls.length).toBeGreaterThan(0);
    const paidCalls = groqComplete.mock.calls.length;

    const second = await runPaidExperiment();
    expect(second.modelNote).toMatch(/demo coach/i);
    expect(second.fixed.engine).toBe("v2-fixed");
    expect(groqComplete).toHaveBeenCalledTimes(paidCalls);
  });
});
