import { createServer } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../server/app.js";
import { resetRateLimits } from "../server/rateLimit.js";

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
});

async function readApi(path: string, init?: RequestInit) {
  const response = await fetch(`${base}${path}`, init);
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();
  return { response, contentType, text };
}

describe("experiment HTTP contract", () => {
  it("returns JSON for unknown API routes and invalid JSON bodies", async () => {
    const missing = await readApi("/api/does-not-exist");
    expect(missing.response.status).toBe(404);
    expect(missing.contentType).toMatch(/application\/json/);
    expect(missing.text.startsWith("<!doctype") || missing.text.startsWith("<!DOCTYPE")).toBe(false);
    expect(JSON.parse(missing.text).error).toBeTruthy();

    const invalid = await readApi("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });
    expect(invalid.response.status).toBe(400);
    expect(invalid.contentType).toMatch(/application\/json/);
    expect(JSON.parse(invalid.text).error).toBeTruthy();
  });

  it("starts an experiment quickly and finishes one coaching turn per request", async () => {
    const startedAt = Date.now();
    const start = await readApi("/api/experiment", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(start.response.status).toBe(200);
    expect(start.contentType).toMatch(/application\/json/);
    expect(Date.now() - startedAt).toBeLessThan(1000);
    const started = JSON.parse(start.text) as {
      experimentId: string;
      turns: string[];
      buggy: { turns: unknown[] };
      fixed: { turns: unknown[] };
    };
    expect(started.experimentId).toBeTruthy();
    expect(started.turns).toEqual([
      "Grade my essay",
      "Regrade with the stricter AP rubric",
      "Compare Draft v1 vs v2",
    ]);
    expect(started.buggy.turns).toHaveLength(0);
    expect(started.fixed.turns).toHaveLength(0);

    for (const engine of ["v1-buggy", "v2-fixed"] as const) {
      for (let turnIndex = 0; turnIndex < started.turns.length; turnIndex += 1) {
        const turnStarted = Date.now();
        const turn = await readApi("/api/experiment/turn", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ experimentId: started.experimentId, engine, turnIndex }),
        });
        expect(turn.response.status).toBe(200);
        expect(turn.contentType).toMatch(/application\/json/);
        expect(Date.now() - turnStarted).toBeLessThan(3000);
        const body = JSON.parse(turn.text) as { prompt: string; trace: { spans: unknown[] } };
        expect(body.prompt).toBe(started.turns[turnIndex]);
        expect(body.trace.spans.length).toBeGreaterThan(0);
      }
    }

    const finished = await readApi(`/api/experiment/${started.experimentId}`);
    expect(finished.response.status).toBe(200);
    const result = JSON.parse(finished.text) as {
      buggy: { engine: string; turns: unknown[]; totals: { rubricConsistent: boolean } };
      fixed: { engine: string; turns: unknown[]; totals: { rubricConsistent: boolean } };
      comparison: { buggyRubricConsistent: boolean; fixedRubricConsistent: boolean };
    };
    expect(result.buggy.engine).toBe("v1-buggy");
    expect(result.fixed.engine).toBe("v2-fixed");
    expect(result.buggy.turns).toHaveLength(3);
    expect(result.fixed.turns).toHaveLength(3);
    expect(result.comparison.buggyRubricConsistent).toBe(false);
    expect(result.comparison.fixedRubricConsistent).toBe(true);
  });
});
