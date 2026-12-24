import { describe, expect, it } from "vitest";
import { runTurn } from "../server/agent.js";
import { runExperiment } from "../server/experiment.js";
import { createSession } from "../server/sessions.js";
import { executeTool } from "../server/tools.js";

describe("v1 buggy and v2 fixed engines", () => {
  it("lets the buggy engine reuse the cached rubric after the student asks for AP Literature", async () => {
    const session = createSession("v1-buggy");
    await runTurn(session, "Grade my essay");
    expect(session.cache.rubricId).toBe("argumentative-standard");

    const regrade = await runTurn(session, "Regrade with the stricter AP rubric");
    expect(session.requestedRubricId).toBe("ap-literature-strict");
    expect(session.scorecard?.scoredRubricId).toBe("argumentative-standard");
    expect(regrade.trace.rubricConsistent).toBe(false);
    expect(regrade.reply).toContain("AP Literature Strict");

    const loadSpan = regrade.trace.spans.find((span) => span.name === "execute_tool load_rubric");
    expect(loadSpan?.status).toBe("ok");
    expect(loadSpan?.attributes["rubric_room.result_rubric"]).toBe("argumentative-standard");
    expect(String(loadSpan?.attributes["gen_ai.tool.call.arguments"])).toContain("ap-literature-strict");
  });

  it("returns the first criterion from buggy get_criterion even when criterionId asks for evidence", () => {
    const session = createSession("v1-buggy");
    executeTool(session, "load_rubric", { rubricId: "argumentative-standard", submissionId: "essay-later-start-v1" });
    const { result } = executeTool(session, "get_criterion", {
      rubricId: "argumentative-standard",
      criterionId: "evidence",
      submissionId: "essay-later-start-v1",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.criterionId).toBe("claim");
  });

  it("compares a draft with itself in the buggy engine and with the revision in the fixed engine", async () => {
    const buggy = createSession("v1-buggy");
    await runTurn(buggy, "Grade my essay");
    const buggyCompare = await runTurn(buggy, "Compare Draft v1 vs v2");
    const buggySpan = buggyCompare.trace.spans.find((span) => span.name === "execute_tool compare_revisions");
    expect(buggySpan?.attributes["rubric_room.result_submission_b"]).toBe("essay-later-start-v1");
    expect(buggyCompare.reply.toLowerCase()).toContain("even");

    const fixed = createSession("v2-fixed");
    await runTurn(fixed, "Grade my essay");
    const fixedCompare = await runTurn(fixed, "Compare Draft v1 vs v2");
    const fixedSpan = fixedCompare.trace.spans.find((span) => span.name === "execute_tool compare_revisions");
    expect(fixedSpan?.status).toBe("ok");
    expect(fixedCompare.reply).toMatch(/Draft v2 scores \d+ points/);
  });

  it("keeps the fixed engine on the requested AP rubric and spends fewer input tokens than the buggy engine", async () => {
    const experiment = await runExperiment();
    expect(experiment.buggy.totals.rubricConsistent).toBe(false);
    expect(experiment.fixed.totals.rubricConsistent).toBe(true);
    expect(experiment.fixed.turns[1]?.trace.scoredRubricId).toBe("ap-literature-strict");
    expect(experiment.buggy.turns[1]?.trace.scoredRubricId).toBe("argumentative-standard");
    expect(experiment.buggy.totals.inputTokens).toBeGreaterThan(experiment.fixed.totals.inputTokens);
    expect(experiment.buggy.conversationId).not.toBe(experiment.fixed.conversationId);
    expect(experiment.buggy.turns.every((turn) => turn.trace.conversationId === experiment.buggy.conversationId)).toBe(true);
  });
});
