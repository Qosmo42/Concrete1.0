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
const { executeTool } = await import("../server/tools.js");

describe("draft comparison", () => {
  it("resolves both sample drafts and their hashes without asking the student", () => {
    const session = createSession("v2-fixed");
    session.activeSubmissionId = "essay-later-start-v2";

    const { result } = executeTool(session, "compare_revisions", {
      rubricId: "argumentative-standard",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const left = result.submissionA as { submissionId: string; revisionHash: string; total: number; criteria: Array<{ quote?: string }> };
    const right = result.submissionB as { submissionId: string; revisionHash: string; total: number };
    expect(left.submissionId).toBe("essay-later-start-v1");
    expect(right.submissionId).toBe("essay-later-start-v2");
    expect(left.revisionHash).toBe(session.submissions["essay-later-start-v1"]?.revisionHash);
    expect(right.revisionHash).toBe(session.submissions["essay-later-start-v2"]?.revisionHash);
    expect(right.total).not.toBe(left.total);
    expect(left.criteria.some((criterion) => Boolean(criterion.quote))).toBe(true);
  });

  it("does not ask the student for a revision hash when the live model omits one", async () => {
    groqComplete.mockReset();
    groqComplete.mockImplementation(async (messages: Array<{ role: string; content: string }>) => {
      const tool = [...messages].reverse().find((message) => message.role === "tool");
      if (!tool) {
        return {
          text: "",
          toolCalls: [
            {
              id: "call_compare",
              name: "compare_revisions",
              arguments: {
                submissionA: "essay-later-start-v1",
                submissionB: "essay-later-start-v2",
                rubricId: "argumentative-standard",
              },
            },
          ],
          inputTokens: 20,
          outputTokens: 8,
          tokenSource: "provider",
          model: "openai/gpt-oss-120b",
          finishReason: "tool_calls",
        };
      }
      const parsed = JSON.parse(tool.content) as { ok?: boolean };
      const text = parsed.ok
        ? "Draft v2 scores higher than draft v1 because the revision names a study."
        : "Could you provide the revision hash for Draft v1? I have the hash for Draft v2, but I need the corresponding hash for Draft v1.";
      return {
        text,
        toolCalls: [],
        inputTokens: 24,
        outputTokens: 16,
        tokenSource: "provider",
        model: "openai/gpt-oss-120b",
        finishReason: "stop",
      };
    });

    const session = createSession("v2-fixed");
    session.activeSubmissionId = "essay-later-start-v2";
    const turn = await runTurn(session, "Compare Draft v1 vs v2");
    expect(turn.reply.toLowerCase()).not.toMatch(/revision hash/);
    expect(turn.reply).toMatch(/Draft v2/);
    expect(turn.trace.toolErrors).toBe(0);
  });

  it("replaces a live-model request for a revision hash with the draft comparison", async () => {
    groqComplete.mockReset();
    groqComplete.mockResolvedValue({
      text: "Could you provide the revision hash for Draft v1 (the earlier version of **essay-later-start**)? I have the hash for Draft v2 (503b47126959), but I need the corresponding hash for Draft v1 in order to run the comparison.",
      toolCalls: [],
      inputTokens: 30,
      outputTokens: 20,
      tokenSource: "provider",
      model: "openai/gpt-oss-120b",
      finishReason: "stop",
    });

    const session = createSession("v2-fixed");
    session.activeSubmissionId = "essay-later-start-v2";
    const turn = await runTurn(session, "Compare Draft v1 vs v2");
    expect(turn.reply.toLowerCase()).not.toMatch(/revision hash/);
    expect(turn.reply).not.toContain("**");
    expect(turn.reply).toMatch(/Draft v2/);
    expect(turn.reply).toMatch(/draft v1/i);
  });

  it("drops revision hashes from a student-facing comparison heading", async () => {
    groqComplete.mockReset();
    groqComplete.mockImplementation(async (messages: Array<{ role: string; content: string }>) => {
      const tool = [...messages].reverse().find((message) => message.role === "tool");
      if (!tool) {
        return {
          text: "",
          toolCalls: [
            {
              id: "call_compare",
              name: "compare_revisions",
              arguments: { rubricId: "argumentative-standard" },
            },
          ],
          inputTokens: 20,
          outputTokens: 8,
          tokenSource: "provider",
          model: "openai/gpt-oss-120b",
          finishReason: "tool_calls",
        };
      }
      const sessionHashes = Object.values(createSession("v2-fixed").submissions).map((item) => item.revisionHash);
      return {
        text: `## Draft v1 (revision ${sessionHashes[0]}) vs Draft v2 (revision ${sessionHashes[1]})\n\n| Criterion | Draft v1 | Draft v2 |\n| --- | --- | --- |\n| Evidence | 15 | 27 |\n\nThe revision names a study: *sleep improved*.`,
        toolCalls: [],
        inputTokens: 24,
        outputTokens: 16,
        tokenSource: "provider",
        model: "openai/gpt-oss-120b",
        finishReason: "stop",
      };
    });

    const session = createSession("v2-fixed");
    session.activeSubmissionId = "essay-later-start-v2";
    const turn = await runTurn(session, "Compare Draft v1 vs v2");
    for (const submission of Object.values(session.submissions)) {
      expect(turn.reply).not.toContain(submission.revisionHash);
    }
    expect(turn.reply).toMatch(/Draft v1/);
    expect(turn.reply).toMatch(/Draft v2/);
    expect(turn.reply).toContain("| Criterion | Draft v1 | Draft v2 |");
  });
});
