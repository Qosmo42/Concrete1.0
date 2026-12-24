import { describe, expect, it } from "vitest";
import { estimateCostUsd, rateFor } from "../server/cost.js";
import { estimateTokens } from "../server/tokens.js";
import { runTurn } from "../server/agent.js";
import { createSession } from "../server/sessions.js";

describe("token and cost accounting", () => {
  it("counts tokens from the text that was actually sent", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("Grade my essay")).toBe(3);
    expect(estimateTokens("Sleep loss shows up.")).toBeGreaterThan(3);
  });

  it("prices tokens with the published list rate for the model", () => {
    const rate = rateFor("openai/gpt-oss-120b");
    expect(rate.inputPerMillion).toBe(0.33);
    expect(rate.outputPerMillion).toBe(0.71);
    const cost = estimateCostUsd("studio-coach", 1_000_000, 1_000_000);
    expect(cost).toBe(1.04);
  });

  it("records conversation id, token counts, and cost on each turn trace", async () => {
    const session = createSession("v2-fixed");
    const turn = await runTurn(session, "Grade my essay");
    expect(turn.trace.conversationId).toBe(session.id);
    expect(turn.trace.inputTokens).toBeGreaterThan(0);
    expect(turn.trace.outputTokens).toBeGreaterThan(0);
    expect(turn.trace.totalTokens).toBe(turn.trace.inputTokens + turn.trace.outputTokens);
    expect(turn.trace.estimatedCostUsd).toBe(
      estimateCostUsd(turn.trace.model, turn.trace.inputTokens, turn.trace.outputTokens),
    );
    expect(turn.trace.spans.some((span) => span.op === "gen_ai.invoke_agent")).toBe(true);
    expect(turn.trace.spans.some((span) => span.op === "gen_ai.chat")).toBe(true);
    expect(turn.trace.spans.some((span) => span.op === "gen_ai.execute_tool")).toBe(true);
    expect(turn.trace.spans.every((span) => span.attributes["gen_ai.conversation.id"] === session.id)).toBe(true);
  });
});
