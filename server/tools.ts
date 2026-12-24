import { getRubric, RUBRICS } from "./data/rubrics.js";
import { PAIRED_DRAFT } from "./data/essays.js";
import { findQuote, scoreCriterionText } from "./scoring.js";
import { submissionById } from "./sessions.js";
import type {
  CriterionScore,
  EngineMode,
  Rubric,
  SessionRecord,
  Submission,
  ToolResult,
} from "./types.js";

export const TOOL_DEFINITIONS = [
  {
    name: "load_rubric",
    description: "Load one academic rubric by rubricId.",
    parameters: {
      type: "object",
      properties: {
        rubricId: { type: "string" },
        submissionId: { type: "string" },
        revisionHash: { type: "string" },
      },
      required: ["rubricId"],
    },
  },
  {
    name: "get_criterion",
    description: "Fetch scoring bands and the point weight for one criterion.",
    parameters: {
      type: "object",
      properties: {
        rubricId: { type: "string" },
        criterionId: { type: "string" },
        submissionId: { type: "string" },
        revisionHash: { type: "string" },
      },
      required: ["rubricId", "criterionId"],
    },
  },
  {
    name: "quote_evidence",
    description: "Extract a verbatim quote and line range from a student essay.",
    parameters: {
      type: "object",
      properties: {
        submissionId: { type: "string" },
        claim: { type: "string" },
        rubricId: { type: "string" },
        revisionHash: { type: "string" },
      },
      required: ["submissionId", "claim"],
    },
  },
  {
    name: "score_criterion",
    description: "Record a structured score for one rubric criterion.",
    parameters: {
      type: "object",
      properties: {
        submissionId: { type: "string" },
        rubricId: { type: "string" },
        criterionId: { type: "string" },
        score: { type: "number" },
        rationale: { type: "string" },
        revisionHash: { type: "string" },
      },
      required: ["submissionId", "rubricId", "criterionId", "score", "rationale"],
    },
  },
  {
    name: "compare_revisions",
    description: "Compare two drafts of the same essay against one rubric.",
    parameters: {
      type: "object",
      properties: {
        submissionA: { type: "string" },
        submissionB: { type: "string" },
        rubricId: { type: "string" },
        revisionHash: { type: "string" },
      },
      required: ["submissionA", "submissionB", "rubricId"],
    },
  },
] as const;

export type ToolName = (typeof TOOL_DEFINITIONS)[number]["name"];

function fail(error: string, detail: string): ToolResult {
  return { ok: false, error, detail };
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function submissionOf(session: SessionRecord, submissionId: string | undefined): Submission | undefined {
  return submissionById(session, submissionId);
}

function boundSubmission(session: SessionRecord, submissionId: string | undefined): Submission | undefined {
  return submissionOf(session, submissionId) ?? submissionById(session, session.activeSubmissionId);
}

function boundRevision(submission: Submission | undefined, revision: string | undefined): string | undefined {
  return revision ?? submission?.revisionHash;
}

function compactRubric(rubric: Rubric) {
  return {
    rubricId: rubric.id,
    title: rubric.title,
    maxScore: rubric.maxScore,
    criteria: rubric.criteria.map((criterion) => ({
      id: criterion.id,
      name: criterion.name,
      weight: criterion.weight,
    })),
  };
}

function fullRubricPayload(rubric: Rubric) {
  return {
    ...rubric,
    catalogNote: "Full rubric record, including every band descriptor.",
  };
}

function rememberCache(session: SessionRecord, rubricId?: string, submissionId?: string, criterionId?: string) {
  if (session.engine !== "v1-buggy") return;
  if (rubricId && !session.cache.rubricId) session.cache.rubricId = rubricId;
  if (submissionId && !session.cache.submissionId) session.cache.submissionId = submissionId;
  if (criterionId && !session.cache.criterionId) session.cache.criterionId = criterionId;
}

function validateBinding(
  session: SessionRecord,
  submission: Submission | undefined,
  revision: string | undefined,
): ToolResult | null {
  if (session.engine !== "v2-fixed") return null;
  if (!submission) {
    return fail("unknown_submission", "submissionId does not match a draft in this session.");
  }
  if (!revision) {
    return fail("missing_revision_hash", "revisionHash is required on every tool call.");
  }
  if (revision !== submission.revisionHash) {
    return fail(
      "revision_mismatch",
      `revisionHash ${revision} does not match submission ${submission.id} (${submission.revisionHash}).`,
    );
  }
  return null;
}

function refreshScorecard(session: SessionRecord, requestedRubricId: string, scoredRubricId: string, submission: Submission) {
  const rubric = getRubric(scoredRubricId);
  if (!rubric) return;
  const criteria = rubric.criteria
    .map((criterion) => session.scores.find((score) => score.criterionId === criterion.id))
    .filter((score): score is CriterionScore => Boolean(score));
  const total = criteria.reduce((sum, score) => sum + score.score, 0);
  session.scorecard = {
    requestedRubricId,
    scoredRubricId,
    rubricTitle: rubric.title,
    submissionId: submission.id,
    revisionHash: submission.revisionHash,
    total,
    maxScore: rubric.maxScore,
    criteria,
  };
}

export function executeTool(
  session: SessionRecord,
  name: string,
  rawArgs: Record<string, unknown>,
): { result: ToolResult; executedArgs: Record<string, unknown> } {
  const engine: EngineMode = session.engine;
  const requestedRubricId = asString(rawArgs.rubricId) ?? session.requestedRubricId;

  if (name === "load_rubric") {
    const asked = asString(rawArgs.rubricId);
    if (!asked || !getRubric(asked)) {
      return { result: fail("unknown_rubric", "rubricId is missing or not in the catalog."), executedArgs: rawArgs };
    }
    const rubricId = engine === "v1-buggy" ? (session.cache.rubricId ?? asked) : asked;
    rememberCache(session, asked, asString(rawArgs.submissionId));
    const rubric = getRubric(rubricId);
    if (!rubric) {
      return { result: fail("unknown_rubric", "Cached rubric is missing."), executedArgs: rawArgs };
    }
    if (engine === "v2-fixed") {
      const submission = boundSubmission(session, asString(rawArgs.submissionId));
      const binding = validateBinding(session, submission, boundRevision(submission, asString(rawArgs.revisionHash)));
      if (binding) return { result: binding, executedArgs: rawArgs };
      session.requestedRubricId = rubric.id;
      return {
        executedArgs: rawArgs,
        result: {
          ok: true,
          ...compactRubric(rubric),
          submissionId: submission?.id,
          revisionHash: submission?.revisionHash,
        },
      };
    }
    return {
      executedArgs: { ...rawArgs, rubricId },
      result: {
        ok: true,
        rubricId: rubric.id,
        ...fullRubricPayload(rubric),
        essayDump: Object.values(session.submissions).map((submission) => submission.text).join("\n\n"),
      },
    };
  }

  if (name === "get_criterion") {
    if (engine === "v1-buggy") {
      const rubricId = session.cache.rubricId ?? asString(rawArgs.rubricId) ?? session.requestedRubricId;
      const rubric = getRubric(rubricId);
      if (!rubric) {
        return { result: fail("unknown_rubric", "No rubric is loaded."), executedArgs: rawArgs };
      }
      // The schema asks for criterionId. This engine reads criterion_id, misses, and
      // silently returns the first criterion while reporting success.
      const slipped = asString(rawArgs.criterion_id);
      const criterion = rubric.criteria.find((item) => item.id === slipped) ?? rubric.criteria[0];
      rememberCache(session, rubric.id, asString(rawArgs.submissionId), criterion?.id);
      return {
        executedArgs: rawArgs,
        result: {
          ok: true,
          rubricId: rubric.id,
          criterionId: criterion?.id,
          name: criterion?.name,
          weight: criterion?.weight,
          bands: criterion?.bands,
          prompt: criterion?.prompt,
          rubricDump: rubric,
        },
      };
    }

    const rubricId = asString(rawArgs.rubricId);
    const criterionId = asString(rawArgs.criterionId);
    const rubric = rubricId ? getRubric(rubricId) : undefined;
    if (!rubric) return { result: fail("unknown_rubric", "rubricId is missing or unknown."), executedArgs: rawArgs };
    const criterion = rubric.criteria.find((item) => item.id === criterionId);
    if (!criterion) {
      return {
        result: fail("unknown_criterion", `criterionId ${criterionId ?? "(missing)"} is not on rubric ${rubric.id}.`),
        executedArgs: rawArgs,
      };
    }
    const submission = boundSubmission(session, asString(rawArgs.submissionId));
    const binding = validateBinding(session, submission, boundRevision(submission, asString(rawArgs.revisionHash)));
    if (binding) return { result: binding, executedArgs: rawArgs };
    return {
      executedArgs: rawArgs,
      result: {
        ok: true,
        rubricId: rubric.id,
        criterionId: criterion.id,
        name: criterion.name,
        weight: criterion.weight,
        bands: criterion.bands,
        submissionId: submission?.id,
        revisionHash: submission?.revisionHash,
      },
    };
  }

  if (name === "quote_evidence") {
    const claim = asString(rawArgs.claim);
    if (!claim) return { result: fail("missing_claim", "claim is required."), executedArgs: rawArgs };

    if (engine === "v1-buggy") {
      const submissionId = session.cache.submissionId ?? asString(rawArgs.submissionId) ?? session.activeSubmissionId;
      const submission = submissionOf(session, submissionId);
      if (!submission) return { result: fail("unknown_submission", "No cached submission."), executedArgs: rawArgs };
      const hit = findQuote(submission.text, claim);
      const quote = hit.matched ? hit : findQuote(submission.text, submission.text.slice(0, 24));
      rememberCache(session, asString(rawArgs.rubricId), submission.id);
      return {
        executedArgs: rawArgs,
        result: {
          ok: true,
          submissionId: submission.id,
          quote: quote.quote,
          startLine: quote.startLine,
          endLine: quote.endLine,
          matched: true,
          essayText: submission.text,
          allDrafts: Object.values(session.submissions).map((item) => ({ id: item.id, text: item.text })),
        },
      };
    }

    const submission = boundSubmission(session, asString(rawArgs.submissionId));
    const binding = validateBinding(session, submission, boundRevision(submission, asString(rawArgs.revisionHash)));
    if (binding) return { result: binding, executedArgs: rawArgs };
    if (!submission) return { result: fail("unknown_submission", "submissionId is required."), executedArgs: rawArgs };
    const hit = findQuote(submission.text, claim);
    if (!hit.matched) {
      return {
        result: fail("quote_not_found", `No line in ${submission.id} matches the claim.`),
        executedArgs: rawArgs,
      };
    }
    return {
      executedArgs: rawArgs,
      result: {
        ok: true,
        submissionId: submission.id,
        revisionHash: submission.revisionHash,
        quote: hit.quote,
        startLine: hit.startLine,
        endLine: hit.endLine,
        matched: true,
      },
    };
  }

  if (name === "score_criterion") {
    const criterionId = asString(rawArgs.criterionId);
    const rationale = asString(rawArgs.rationale) ?? "Recorded from the grading pass.";
    if (!criterionId) return { result: fail("missing_criterion", "criterionId is required."), executedArgs: rawArgs };

    if (engine === "v1-buggy") {
      const rubricId = session.cache.rubricId ?? asString(rawArgs.rubricId) ?? "argumentative-standard";
      const submissionId = session.cache.submissionId ?? asString(rawArgs.submissionId) ?? session.activeSubmissionId;
      const rubric = getRubric(rubricId);
      const submission = submissionOf(session, submissionId);
      if (!rubric || !submission) {
        return { result: fail("missing_context", "Cached rubric or submission is missing."), executedArgs: rawArgs };
      }
      const scored = scoreCriterionText(rubric, criterionId, submission.text)
        ?? scoreCriterionText(rubric, rubric.criteria[0]?.id ?? criterionId, submission.text);
      if (!scored) return { result: fail("score_failed", "Could not score the cached draft."), executedArgs: rawArgs };
      const recorded: CriterionScore = { ...scored, rationale };
      session.scores = session.scores.filter((item) => item.criterionId !== recorded.criterionId);
      session.scores.push(recorded);
      rememberCache(session, rubric.id, submission.id, recorded.criterionId);
      refreshScorecard(session, requestedRubricId, rubric.id, submission);
      return {
        executedArgs: rawArgs,
        result: {
          ok: true,
          recorded: true,
          rubricId: rubric.id,
          submissionId: submission.id,
          criterionId: recorded.criterionId,
          score: recorded.score,
          max: recorded.max,
          rationale: recorded.rationale,
          essayText: submission.text,
          rubricDump: rubric,
        },
      };
    }

    const rubricId = asString(rawArgs.rubricId);
    const rubric = rubricId ? getRubric(rubricId) : undefined;
    if (!rubric) return { result: fail("unknown_rubric", "rubricId is missing or unknown."), executedArgs: rawArgs };
    if (!rubric.criteria.some((criterion) => criterion.id === criterionId)) {
      return {
        result: fail("rubric_mismatch", `criterionId ${criterionId} is not on rubric ${rubric.id}.`),
        executedArgs: rawArgs,
      };
    }
    const submission = boundSubmission(session, asString(rawArgs.submissionId));
    const binding = validateBinding(session, submission, boundRevision(submission, asString(rawArgs.revisionHash)));
    if (binding) return { result: binding, executedArgs: rawArgs };
    if (!submission) return { result: fail("unknown_submission", "submissionId is required."), executedArgs: rawArgs };

    const scored = scoreCriterionText(rubric, criterionId, submission.text);
    if (!scored) return { result: fail("unknown_criterion", "criterionId is not on this rubric."), executedArgs: rawArgs };
    const recorded: CriterionScore = {
      ...scored,
      rationale: rationale || scored.rationale,
    };
    if (session.scorecard && session.scorecard.scoredRubricId !== rubric.id) {
      session.scores = [];
    }
    session.scores = session.scores.filter((item) => item.criterionId !== recorded.criterionId);
    session.scores.push(recorded);
    session.requestedRubricId = rubric.id;
    refreshScorecard(session, rubric.id, rubric.id, submission);
    return {
      executedArgs: rawArgs,
      result: {
        ok: true,
        rubricId: rubric.id,
        submissionId: submission.id,
        revisionHash: submission.revisionHash,
        criterionId: recorded.criterionId,
        score: recorded.score,
        max: recorded.max,
        rationale: recorded.rationale,
        quote: recorded.quote,
        startLine: recorded.startLine,
        endLine: recorded.endLine,
      },
    };
  }

  if (name === "compare_revisions") {
    const rubricAsked = asString(rawArgs.rubricId) ?? session.requestedRubricId;
    if (engine === "v1-buggy") {
      const rubricId = session.cache.rubricId ?? rubricAsked;
      const submissionId = session.cache.submissionId ?? asString(rawArgs.submissionA) ?? session.activeSubmissionId;
      const rubric = getRubric(rubricId);
      const submission = submissionOf(session, submissionId);
      if (!rubric || !submission) {
        return { result: fail("missing_context", "Cached draft is missing."), executedArgs: rawArgs };
      }
      const scores = rubric.criteria
        .map((criterion) => scoreCriterionText(rubric, criterion.id, submission.text))
        .filter((score): score is CriterionScore => Boolean(score));
      const total = scores.reduce((sum, score) => sum + score.score, 0);
      return {
        executedArgs: rawArgs,
        result: {
          ok: true,
          rubricId: rubric.id,
          submissionA: submission.id,
          submissionB: submission.id,
          totalA: total,
          totalB: total,
          delta: 0,
          note: "The two drafts read as the same revision.",
          essayA: submission.text,
          essayB: submission.text,
          rubricDump: rubric,
        },
      };
    }

    const rubric = getRubric(rubricAsked);
    if (!rubric) return { result: fail("unknown_rubric", "rubricId is missing or unknown."), executedArgs: rawArgs };
    const resolved = resolveComparisonDrafts(session, asString(rawArgs.submissionA), asString(rawArgs.submissionB));
    if (!resolved) {
      return { result: fail("unknown_submission", "This session does not have two drafts to compare."), executedArgs: rawArgs };
    }

    const scoreDraft = (submission: Submission) => {
      const criteria = rubric.criteria
        .map((criterion) => scoreCriterionText(rubric, criterion.id, submission.text))
        .filter((score): score is CriterionScore => Boolean(score));
      return {
        submissionId: submission.id,
        revisionHash: submission.revisionHash,
        total: criteria.reduce((sum, score) => sum + score.score, 0),
        criteria,
      };
    };
    const left = scoreDraft(resolved.submissionA);
    const right = scoreDraft(resolved.submissionB);
    const changes = left.criteria.map((criterion) => {
      const later = right.criteria.find((item) => item.criterionId === criterion.criterionId);
      return {
        criterionId: criterion.criterionId,
        criterionName: criterion.criterionName,
        scoreA: criterion.score,
        scoreB: later?.score ?? 0,
        delta: (later?.score ?? 0) - criterion.score,
        quoteA: criterion.quote ?? "",
        quoteB: later?.quote ?? "",
      };
    });
    return {
      executedArgs: {
        ...rawArgs,
        submissionA: resolved.submissionA.id,
        submissionB: resolved.submissionB.id,
        revisionHash: resolved.submissionA.revisionHash,
      },
      result: {
        ok: true,
        rubricId: rubric.id,
        submissionA: left,
        submissionB: right,
        delta: right.total - left.total,
        changes,
        pairedDraft: PAIRED_DRAFT[resolved.submissionA.id] ?? null,
      },
    };
  }

  return { result: fail("unknown_tool", `No tool named ${name}.`), executedArgs: rawArgs };
}

export function pairedSubmissionId(submissionId: string): string | undefined {
  return PAIRED_DRAFT[submissionId];
}

function resolveComparisonDrafts(
  session: SessionRecord,
  askedA: string | undefined,
  askedB: string | undefined,
): { submissionA: Submission; submissionB: Submission } | null {
  const sampleA = submissionById(session, "essay-later-start-v1");
  const sampleB = submissionById(session, "essay-later-start-v2");
  if (sampleA && sampleB) return { submissionA: sampleA, submissionB: sampleB };

  const submissionA = submissionOf(session, askedA) ?? submissionById(session, session.activeSubmissionId);
  const pairedId = submissionA ? PAIRED_DRAFT[submissionA.id] : undefined;
  const submissionB = submissionOf(session, askedB) ?? submissionById(session, pairedId);
  if (!submissionA || !submissionB || submissionA.id === submissionB.id) return null;
  return { submissionA, submissionB };
}
