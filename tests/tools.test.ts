import { describe, expect, it } from "vitest";
import { createSession } from "../server/sessions.js";
import { executeTool } from "../server/tools.js";
import { revisionHash } from "../server/hash.js";

function fixedArgs(session: ReturnType<typeof createSession>, extra: Record<string, unknown> = {}) {
  const submission = session.submissions[session.activeSubmissionId];
  return {
    rubricId: session.requestedRubricId,
    submissionId: submission.id,
    revisionHash: submission.revisionHash,
    ...extra,
  };
}

describe("grading tools", () => {
  it("loads each catalog rubric in the fixed engine", () => {
    const session = createSession("v2-fixed");
    for (const rubricId of ["argumentative-standard", "ap-literature-strict", "technical-writing"]) {
      const { result } = executeTool(session, "load_rubric", fixedArgs(session, { rubricId }));
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.rubricId).toBe(rubricId);
    }
  });

  it("returns criterion bands and a verbatim quote with line numbers", () => {
    const session = createSession("v2-fixed");
    const criterion = executeTool(session, "get_criterion", fixedArgs(session, { criterionId: "evidence" }));
    expect(criterion.result.ok).toBe(true);
    if (criterion.result.ok) {
      expect(criterion.result.criterionId).toBe("evidence");
      expect(criterion.result.weight).toBe(30);
    }

    const quote = executeTool(session, "quote_evidence", fixedArgs(session, { claim: "sleep" }));
    expect(quote.result.ok).toBe(true);
    if (quote.result.ok) {
      expect(String(quote.result.quote).toLowerCase()).toContain("sleep");
      expect(quote.result.startLine).toBeGreaterThan(0);
      expect(quote.result.matched).toBe(true);
    }
  });

  it("records a criterion score and compares two drafts", () => {
    const session = createSession("v2-fixed");
    const scored = executeTool(
      session,
      "score_criterion",
      fixedArgs(session, {
        criterionId: "claim",
        score: 16,
        rationale: "The claim is present.",
      }),
    );
    expect(scored.result.ok).toBe(true);
    expect(session.scorecard?.criteria[0]?.criterionId).toBe("claim");

    const v1 = session.submissions["essay-later-start-v1"];
    const compared = executeTool(session, "compare_revisions", {
      submissionA: "essay-later-start-v1",
      submissionB: "essay-later-start-v2",
      rubricId: "argumentative-standard",
      revisionHash: v1.revisionHash,
    });
    expect(compared.result.ok).toBe(true);
    if (compared.result.ok) {
      expect(compared.result.delta).not.toBe(0);
      expect((compared.result.submissionA as { submissionId: string }).submissionId).toBe("essay-later-start-v1");
      expect((compared.result.submissionB as { submissionId: string }).submissionId).toBe("essay-later-start-v2");
    }
  });

  it("rejects a revision hash that does not match the submission", () => {
    const session = createSession("v2-fixed");
    const { result } = executeTool(session, "load_rubric", {
      rubricId: "argumentative-standard",
      submissionId: "essay-later-start-v1",
      revisionHash: revisionHash("not the essay"),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe("revision_mismatch");
  });
});
