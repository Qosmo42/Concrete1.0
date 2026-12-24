import { createServer } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../server/app.js";
import { resetRateLimits } from "../server/rateLimit.js";

const app = createApp();
const server = createServer(app);
let base = "";

beforeAll(async () => {
  resetRateLimits();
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

describe("HTTP API", () => {
  it("reports health and the catalog", async () => {
    const health = await fetch(`${base}/api/health`).then((response) => response.json());
    expect(health.ok).toBe(true);
    expect(health.defaultEngine).toBe("v2-fixed");

    const catalog = await fetch(`${base}/api/catalog`).then((response) => response.json());
    expect(catalog.rubrics).toHaveLength(3);
    expect(catalog.essays).toHaveLength(2);
  });

  it("grades a draft through a session and returns a trace", async () => {
    const session = await fetch(`${base}/api/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ engine: "v2-fixed" }),
    }).then((response) => response.json());

    const chat = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: session.sessionId,
        message: "Grade my essay",
        rubricId: "argumentative-standard",
        submissionId: "essay-later-start-v1",
      }),
    });
    expect(chat.status).toBe(200);
    const body = await chat.json();
    expect(body.reply).toContain("Argumentative Essay Standard");
    expect(body.scorecard.total).toBeGreaterThan(0);
    expect(body.trace.conversationId).toBe(session.sessionId);
    expect(body.trace.spans.length).toBeGreaterThan(2);
  });

  it("grades a newly pasted draft even after the buggy engine cached the sample draft", async () => {
    const session = await fetch(`${base}/api/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ engine: "v1-buggy" }),
    }).then((response) => response.json());

    await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: session.sessionId,
        message: "Grade my essay",
        submissionId: "essay-later-start-v1",
      }),
    });

    const pasted = "School should start later because teenagers need more sleep. A recent study found that students did better when the bell rang at 8:30.";
    const chat = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: session.sessionId,
        message: "Grade my essay",
        essayText: pasted,
        essayTitle: "Pasted draft",
      }),
    });
    const body = await chat.json();
    expect(chat.status).toBe(200);
    expect(body.scorecard.submissionId).toBe("essay-custom");
    expect(body.scorecard.criteria.some((criterion: { quote?: string }) => criterion.quote?.includes("teenagers"))).toBe(true);
  });

  it("ignores a draft id that matches a built-in object property", async () => {
    const session = await fetch(`${base}/api/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ engine: "v2-fixed" }),
    }).then((response) => response.json());

    const chat = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: session.sessionId,
        message: "Grade my essay",
        submissionId: "__proto__",
      }),
    });
    expect(chat.status).toBe(200);
    const body = await chat.json();
    expect(body.session.activeSubmissionId).toBe("essay-later-start-v1");
    expect(body.scorecard.submissionId).toBe("essay-later-start-v1");
  });

  it("runs the before/after experiment", async () => {
    const started = await fetch(`${base}/api/experiment`, { method: "POST" }).then((response) => response.json());
    expect(started.experimentId).toBeTruthy();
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
    const response = await fetch(`${base}/api/experiment/${started.experimentId}`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.buggy.engine).toBe("v1-buggy");
    expect(body.fixed.engine).toBe("v2-fixed");
    expect(body.comparison.fixedRubricConsistent).toBe(true);
    expect(body.comparison.buggyRubricConsistent).toBe(false);
  });
});
