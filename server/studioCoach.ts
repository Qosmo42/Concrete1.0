import { getRubric } from "./data/rubrics.js";
import { submissionById } from "./sessions.js";
import { estimateMessagesTokens, estimateTokens } from "./tokens.js";
import type { ModelCompletion, ModelToolCall, SessionRecord } from "./types.js";

export type CoachIntent = "grade" | "evidence" | "regrade-ap" | "compare" | "followup";

export function detectIntent(message: string): CoachIntent {
  const text = message.toLowerCase();
  if (/compare|draft v1|revised draft|revision/.test(text) && /compare|v2|revised/.test(text)) return "compare";
  if (/ap rubric|ap literature|stricter/.test(text)) return "regrade-ap";
  if (/evidence|lose points|lost points|why did i/.test(text)) return "evidence";
  if (/grade|score|rubric|mark/.test(text)) return "grade";
  return "followup";
}

function call(name: string, args: Record<string, unknown>, index: number): ModelToolCall {
  return { id: `call_${name}_${index}`, name, arguments: args };
}

function toolResults(messages: StudioMessage[]): Array<{ name: string; content: string }> {
  return messages
    .filter((message) => message.role === "tool")
    .map((message) => ({ name: message.name ?? "", content: message.content }));
}

export interface StudioMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  name?: string;
  toolCallId?: string;
  toolCalls?: Array<{ id: string; name: string; arguments: Record<string, unknown> }>;
}

function binding(session: SessionRecord, rubricId: string) {
  const submission = submissionById(session, session.activeSubmissionId);
  return {
    rubricId,
    submissionId: submission?.id,
    revisionHash: submission?.revisionHash,
  };
}

export function studioComplete(session: SessionRecord, messages: StudioMessage[]): ModelCompletion {
  const lastUser = [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
  const intent = detectIntent(lastUser);
  const results = toolResults(messages);
  const rubricId =
    intent === "regrade-ap" ? "ap-literature-strict" : session.requestedRubricId || "argumentative-standard";
  const rubric = getRubric(rubricId) ?? getRubric("argumentative-standard");
  const ids = binding(session, rubric?.id ?? rubricId);
  const inputTokens = estimateMessagesTokens(messages.map((message) => message.content));

  const done = (text: string, toolCalls: ModelToolCall[] = []): ModelCompletion => ({
    text,
    toolCalls,
    inputTokens,
    outputTokens: estimateTokens(text) + toolCalls.length * 12,
    tokenSource: "estimated",
    model: "studio-coach",
    finishReason: toolCalls.length ? "tool_calls" : "stop",
  });

  if (!rubric) return done("I could not find that rubric.");

  if (intent === "compare") {
    if (!results.some((result) => result.name === "compare_revisions")) {
      const other =
        session.activeSubmissionId === "essay-later-start-v1"
          ? "essay-later-start-v2"
          : session.activeSubmissionId === "essay-later-start-v2"
            ? "essay-later-start-v1"
            : "essay-later-start-v2";
      const submissionA = submissionById(session, "essay-later-start-v1") ? "essay-later-start-v1" : session.activeSubmissionId;
      const submissionB = submissionById(session, other) ? other : session.activeSubmissionId;
      return done("", [
        call(
          "compare_revisions",
          {
            submissionA,
            submissionB,
            rubricId: session.requestedRubricId,
            revisionHash: submissionById(session, submissionA)?.revisionHash,
          },
          1,
        ),
      ]);
    }
    const comparison = results.find((result) => result.name === "compare_revisions");
    return done(describeComparison(comparison?.content ?? "", session));
  }

  if (intent === "evidence") {
    if (!results.some((result) => result.name === "get_criterion")) {
      const criterionId = rubric.criteria.find((criterion) => /evidence/i.test(criterion.id) || /evidence/i.test(criterion.name))?.id
        ?? rubric.criteria[0]?.id;
      return done("", [
        call("get_criterion", { ...ids, criterionId }, 1),
        call("quote_evidence", { ...ids, claim: "sleep" }, 2),
      ]);
    }
    return done(describeEvidence(results, session));
  }

  const needsLoad = !results.some((result) => result.name === "load_rubric");
  if (needsLoad && (intent === "grade" || intent === "regrade-ap" || intent === "followup")) {
    return done("", [call("load_rubric", { ...ids, rubricId: rubric.id }, 1)]);
  }

  const scored = results.filter((result) => result.name === "score_criterion").length;
  if (scored < rubric.criteria.length && (intent === "grade" || intent === "regrade-ap" || results.some((result) => result.name === "load_rubric"))) {
    const criterion = rubric.criteria[scored];
    if (criterion) {
      return done("", [
        call("get_criterion", { ...ids, rubricId: rubric.id, criterionId: criterion.id }, scored + 2),
        call("quote_evidence", { ...ids, claim: "sleep" }, scored + 3),
        call(
          "score_criterion",
          {
            ...ids,
            rubricId: rubric.id,
            criterionId: criterion.id,
            rationale: `Scored ${criterion.name} against the draft in front of me.`,
          },
          scored + 4,
        ),
      ]);
    }
  }

  return done(describeGrade(session, rubric.title, intent));
}

export function describeGrade(session: SessionRecord, requestedTitle: string, intent: CoachIntent): string {
  const card = session.scorecard;
  if (!card) {
    return `I read the draft, but the scorecard is still empty. Ask me to grade it again.`;
  }
  const lines = card.criteria
    .map((criterion) => `${criterion.criterionName} ${criterion.score}/${criterion.max}`)
    .join("; ");
  const opener =
    intent === "regrade-ap"
      ? `I regraded the draft with ${requestedTitle}.`
      : `I graded the draft with ${requestedTitle}.`;
  return `${opener} The total is ${card.total}/${card.maxScore}. ${lines}. The weakest line is the one to revise first: add a specific source, then say what that source proves.`;
}

export function describeEvidence(results: Array<{ name: string; content: string }>, session: SessionRecord): string {
  const quote = results.find((result) => result.name === "quote_evidence");
  let excerpt = "";
  try {
    const parsed = JSON.parse(quote?.content ?? "{}") as { quote?: string; startLine?: number };
    if (parsed.quote) excerpt = ` Line ${parsed.startLine}: "${parsed.quote}"`;
  } catch {
    excerpt = "";
  }
  const evidence = session.scorecard?.criteria.find((criterion) => /evidence/i.test(criterion.criterionName));
  if (evidence) {
    return `Evidence is ${evidence.score}/${evidence.max} on the current scorecard.${excerpt} The sentence names a topic, but it does not yet show a checkable source and what that source changes in the argument.`;
  }
  return `The evidence in this draft is still general.${excerpt} Name the source, quote the finding, and say why it supports the claim.`;
}

export function describeComparison(content: string, session: SessionRecord): string {
  try {
    const parsed = JSON.parse(content) as {
      delta?: number;
      totalA?: number;
      totalB?: number;
      submissionA?: { total?: number; criteria?: Array<{ criterionName?: string; score?: number; quote?: string }> } | string;
      submissionB?: { total?: number; criteria?: Array<{ criterionName?: string; score?: number; quote?: string }> } | string;
      changes?: Array<{ criterionName?: string; scoreA?: number; scoreB?: number; quoteB?: string }>;
      note?: string;
    };
    const totalA = typeof parsed.submissionA === "object" ? parsed.submissionA.total : parsed.totalA;
    const totalB = typeof parsed.submissionB === "object" ? parsed.submissionB.total : parsed.totalB;
    const delta = parsed.delta ?? 0;
    const rows = (parsed.changes ?? [])
      .map((change) => `| ${change.criterionName ?? "Criterion"} | ${change.scoreA ?? "—"} | ${change.scoreB ?? "—"} |`)
      .join("\n");
    const quote =
      parsed.changes?.find((change) => change.quoteB)?.quoteB ??
      (typeof parsed.submissionB === "object" ? parsed.submissionB.criteria?.find((criterion) => criterion.quote)?.quote : undefined);
    const table = rows
      ? `\n\n| Criterion | Draft v1 | Draft v2 |\n| --- | ---: | ---: |\n${rows}`
      : "";
    const italic = quote ? `\n\nDraft v2 evidence: *${quote.replace(/\*/g, "")}*` : "";
    if (delta === 0) {
      return `Draft v1 and Draft v2 come out even on this pass (${totalA ?? "—"} and ${totalB ?? "—"}). ${parsed.note ?? "I do not see a scoring change between the two drafts."}${table}${italic}`;
    }
    const direction = delta > 0 ? "higher" : "lower";
    return `Draft v2 scores ${Math.abs(delta)} points ${direction} than Draft v1 (${totalA} to ${totalB}) on ${session.scorecard?.rubricTitle ?? "the current rubric"}.${table}${italic}`;
  } catch {
    return "I compared the two drafts. Open the scorecard to see which criterion moved.";
  }
}
