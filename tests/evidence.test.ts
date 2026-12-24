import { describe, expect, it, vi } from "vitest";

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

const { runTurn } = await import("../server/agent.js");
const { createSession } = await import("../server/sessions.js");

describe("evidence before a grade", () => {
  it("quotes the loaded essay and explains Evidence without asking the student to paste", async () => {
    groqComplete.mockReset();
    groqComplete.mockResolvedValue({
      text: "Please copy-paste the sentence from your essay that you think is evidence, and I will explain the score.",
      toolCalls: [],
      inputTokens: 18,
      outputTokens: 12,
      tokenSource: "provider",
      model: "openai/gpt-oss-120b",
      finishReason: "stop",
    });

    const session = createSession("v2-fixed");
    const turn = await runTurn(session, "Why did I lose points on Evidence?");
    expect(turn.reply.toLowerCase()).not.toMatch(/copy-paste|paste the|quote your|provide the/);
    expect(turn.reply).toMatch(/Evidence is \d+\/\d+/);
    expect(turn.reply.toLowerCase()).toContain("sleep");
    expect(session.scorecard?.criteria.some((criterion) => criterion.criterionId === "evidence")).toBe(true);
    expect(turn.trace.spans.some((span) => span.name === "execute_tool quote_evidence")).toBe(true);
  });

  it("regrades with the AP rubric on the first turn without asking for the essay", async () => {
    groqComplete.mockReset();
    groqComplete.mockResolvedValue({
      text: "Please paste your essay and the revision hash so I can regrade it.",
      toolCalls: [],
      inputTokens: 16,
      outputTokens: 10,
      tokenSource: "provider",
      model: "openai/gpt-oss-120b",
      finishReason: "stop",
    });

    const session = createSession("v2-fixed");
    const turn = await runTurn(session, "Regrade with the stricter AP rubric");
    expect(turn.reply.toLowerCase()).not.toMatch(/paste your essay|revision hash/);
    expect(session.scorecard?.scoredRubricId).toBe("ap-literature-strict");
    expect(turn.reply).toMatch(/AP Literature Strict/);
  });
});
