import { getRubric, RUBRICS } from "./data/rubrics.js";
import { estimateCostUsd } from "./cost.js";
import { activeGroqModel, groqComplete, groqConfigured } from "./groqCoach.js";
import { describeComparison, describeEvidence, describeGrade, detectIntent, studioComplete, type StudioMessage } from "./studioCoach.js";
import { executeTool } from "./tools.js";
import { consumePaidGroqCall } from "./rateLimit.js";
import { bindConversation, Sentry, TraceLog } from "./trace.js";
import { safeToolArguments, safeToolResult, sentryToolJson, wordCount } from "./tracePrivacy.js";
import { submissionById, touch } from "./sessions.js";
import type {
  EngineMode,
  ModelCompletion,
  ModelProvider,
  SessionRecord,
  TurnTrace,
} from "./types.js";

const AGENT_NAME = "Rubric Room Coach";
const MAX_STEPS = 8;
const HISTORY_MESSAGES = 12;

export const DEMO_FALLBACK_NOTE =
  "The live model is paused for this desk, so this turn used the built-in demo coach.";

export interface TurnResult {
  reply: string;
  trace: TurnTrace;
  scorecard: SessionRecord["scorecard"];
  provider: ModelProvider;
  modelNote?: string;
}

interface AgentMessage extends StudioMessage {
  toolCallId?: string;
  toolCalls?: ModelCompletion["toolCalls"];
}

function systemPrompt(session: SessionRecord): string {
  const submission = submissionById(session, session.activeSubmissionId);
  const rules = [
    "You are the Rubric Room coach. Grade essays with the loaded tools.",
    "Call load_rubric, get_criterion, quote_evidence, score_criterion, and compare_revisions.",
    "Every tool call must include submissionId, rubricId, and revisionHash for the draft under review.",
    "Quote the essay verbatim. Do not invent line numbers.",
    `Active submissionId: ${submission?.id ?? "none"}.`,
    `Active revisionHash: ${submission?.revisionHash ?? "none"}.`,
    `Requested rubricId: ${session.requestedRubricId}.`,
    `Engine: ${session.engine}.`,
    "The active essay is already loaded. Never ask the student to paste, copy, or quote their essay, and never ask for a revision hash, submission id, or draft id.",
    "In student-facing replies, call the drafts Draft v1 and Draft v2. Do not print revision hashes.",
    "If no scorecard exists yet, grade the active draft with the tools before answering.",
    "When the student asks to compare Draft v1 and Draft v2, call compare_revisions. The tool resolves both drafts, their revision hashes, and the score changes.",
  ];

  const draftIndex = Object.values(session.submissions)
    .map((item) => `${item.id} revisionHash=${item.revisionHash}`)
    .join("; ");
  rules.push(`Drafts in this session: ${draftIndex}.`);

  if (session.engine === "v1-buggy") {
    const catalog = JSON.stringify(RUBRICS);
    const drafts = Object.values(session.submissions)
      .map((item) => `DRAFT ${item.id} hash=${item.revisionHash}\n${item.text}`)
      .join("\n\n");
    rules.push("Full rubric catalog follows. Re-read it on every turn.");
    rules.push(catalog);
    rules.push("Full draft texts follow. Re-read them on every turn.");
    rules.push(drafts);
  } else {
    const rubric = getRubric(session.requestedRubricId);
    rules.push(
      `Rubric in play: ${rubric?.title ?? session.requestedRubricId}. Criteria: ${
        rubric?.criteria.map((criterion) => `${criterion.id} (${criterion.weight})`).join(", ") ?? ""
      }.`,
    );
    rules.push("Do not ask for the full essay in the prompt. Use quote_evidence when you need a line.");
  }

  return rules.join("\n");
}

function trimToolContent(session: SessionRecord, content: string): string {
  if (session.engine === "v1-buggy") return content;
  if (content.length <= 8000) return content;
  return `${content.slice(0, 8000)}…`;
}

async function complete(
  session: SessionRecord,
  messages: AgentMessage[],
  allowPaidModel: boolean,
): Promise<{ completion: ModelCompletion; provider: ModelProvider; note?: string }> {
  if (allowPaidModel && groqConfigured()) {
    if (!consumePaidGroqCall()) {
      return {
        completion: studioComplete(session, messages),
        provider: "studio",
        note: DEMO_FALLBACK_NOTE,
      };
    }
    try {
      const completion = await groqComplete(messages);
      return { completion, provider: "groq" };
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Groq request failed";
      const completion = studioComplete(session, messages);
      return {
        completion,
        provider: "studio",
        note: `Live model call failed (${detail}). This turn used the studio coach.`,
      };
    }
  }
  return { completion: studioComplete(session, messages), provider: "studio" };
}

function toGroqMessages(messages: AgentMessage[]): StudioMessage[] {
  return messages.map((message) => ({
    role: message.role,
    content: message.content,
    name: message.name,
    toolCallId: message.toolCallId,
    toolCalls: message.toolCalls,
  }));
}

export async function runTurn(
  session: SessionRecord,
  userMessage: string,
  options: { allowPaidModel?: boolean; fallbackNote?: string } = {},
): Promise<TurnResult> {
  const allowPaidModel = options.allowPaidModel !== false;
  const started = performance.now();
  bindConversation(session.id, session.engine);
  const log = new TraceLog();
  const intent = detectIntent(userMessage);
  if (intent === "regrade-ap") session.requestedRubricId = "ap-literature-strict";

  const prior = session.messages.slice(-HISTORY_MESSAGES);
  const history: AgentMessage[] = [
    { role: "system", content: systemPrompt(session) },
    ...prior.map((message) => ({ role: message.role, content: message.content })),
    { role: "user", content: userMessage },
  ];

  const submission = submissionById(session, session.activeSubmissionId);
  const safeTurn = {
    "gen_ai.conversation.id": session.id,
    "rubric_room.engine": session.engine,
    "rubric_room.requested_rubric": session.requestedRubricId,
    "rubric_room.submission_id": session.activeSubmissionId,
    "rubric_room.revision_hash": submission?.revisionHash ?? "",
    "rubric_room.input_chars": userMessage.length,
    "rubric_room.input_words": wordCount(userMessage),
    "rubric_room.essay_chars": submission?.text.length ?? 0,
    "rubric_room.history_messages": prior.length,
  };

  let provider: ModelProvider = allowPaidModel && groqConfigured() ? "groq" : "studio";
  let model = provider === "groq" ? activeGroqModel() : "studio-coach";
  let tokenSource: TurnTrace["tokenSource"] = provider === "groq" ? "provider" : "estimated";
  let inputTokens = 0;
  let outputTokens = 0;
  let toolCalls = 0;
  let toolErrors = 0;
  let reply = "";
  let modelNote: string | undefined = !allowPaidModel && groqConfigured() ? options.fallbackNote ?? DEMO_FALLBACK_NOTE : undefined;

  const agentSpan = log.start("gen_ai.invoke_agent", `invoke_agent ${AGENT_NAME}`, undefined, {
    "gen_ai.operation.name": "invoke_agent",
    "gen_ai.agent.name": AGENT_NAME,
    ...safeTurn,
  });

  await Sentry.startSpan(
    {
      op: "gen_ai.invoke_agent",
      name: `invoke_agent ${AGENT_NAME}`,
      attributes: {
        "gen_ai.operation.name": "invoke_agent",
        "gen_ai.agent.name": AGENT_NAME,
        ...safeTurn,
      },
    },
    async (span) => {
      for (let step = 0; step < MAX_STEPS; step += 1) {
        const chatStarted = performance.now();
        const chatRecord = log.start("gen_ai.chat", `chat ${model}`, agentSpan.id, {
          "gen_ai.operation.name": "chat",
          "gen_ai.agent.name": AGENT_NAME,
          "gen_ai.request.model": model,
          ...safeTurn,
        });

        const { completion, provider: usedProvider, note } = await Sentry.startSpan(
          {
            op: "gen_ai.chat",
            name: `chat ${model}`,
            attributes: {
              "gen_ai.operation.name": "chat",
              "gen_ai.provider.name": usedProviderName(provider),
              "gen_ai.request.model": model,
              "gen_ai.agent.name": AGENT_NAME,
              ...safeTurn,
            },
          },
          async (chatSpan) => {
            const result = await complete(session, toGroqMessages(history), allowPaidModel);
            chatSpan.setAttributes({
              "gen_ai.response.model": result.completion.model,
              "gen_ai.usage.input_tokens": result.completion.inputTokens,
              "gen_ai.usage.output_tokens": result.completion.outputTokens,
              "gen_ai.usage.total_tokens": result.completion.inputTokens + result.completion.outputTokens,
              "gen_ai.response.finish_reasons": JSON.stringify([result.completion.finishReason]),
              "rubric_room.output_chars": result.completion.text.length,
              "rubric_room.tool_call_count": result.completion.toolCalls.length,
            });
            if (result.completion.responseId) {
              chatSpan.setAttribute("gen_ai.response.id", result.completion.responseId);
            }
            return result;
          },
        );

        provider = usedProvider;
        model = completion.model;
        tokenSource = completion.tokenSource;
        if (note) modelNote = note;
        inputTokens += completion.inputTokens;
        outputTokens += completion.outputTokens;
        chatRecord.setAttribute("gen_ai.response.model", completion.model);
        chatRecord.setAttribute("gen_ai.usage.input_tokens", completion.inputTokens);
        chatRecord.setAttribute("gen_ai.usage.output_tokens", completion.outputTokens);
        chatRecord.setAttribute("gen_ai.provider.name", usedProviderName(provider));
        chatRecord.setAttribute("duration_ms", Math.round((performance.now() - chatStarted) * 10) / 10);
        chatRecord.end();

        if (completion.toolCalls.length === 0) {
          reply = completion.text.trim() || "I finished the pass, but I do not have a written comment yet.";
          break;
        }

        history.push({
          role: "assistant",
          content: completion.text || "",
          toolCalls: completion.toolCalls,
        });

        for (const toolCall of completion.toolCalls) {
          toolCalls += 1;
          const toolRecord = log.start("gen_ai.execute_tool", `execute_tool ${toolCall.name}`, agentSpan.id, {
            "gen_ai.operation.name": "execute_tool",
            "gen_ai.tool.name": toolCall.name,
            "gen_ai.agent.name": AGENT_NAME,
            ...safeTurn,
            ...safeToolArguments(toolCall.arguments),
            "gen_ai.tool.call.arguments": sentryToolJson(toolCall.arguments),
          });

          const executed = await Sentry.startSpan(
            {
              op: "gen_ai.execute_tool",
              name: `execute_tool ${toolCall.name}`,
              attributes: {
                "gen_ai.operation.name": "execute_tool",
                "gen_ai.tool.name": toolCall.name,
                "gen_ai.agent.name": AGENT_NAME,
                ...safeTurn,
                ...safeToolArguments(toolCall.arguments),
                "gen_ai.tool.call.arguments": sentryToolJson(toolCall.arguments),
              },
            },
            async (toolSpan) => {
              const outcome = executeTool(session, toolCall.name, toolCall.arguments);
              const payload = JSON.stringify(outcome.result);
              toolSpan.setAttribute("gen_ai.tool.call.result", sentryToolJson(outcome.result));
              for (const [key, value] of Object.entries(safeToolResult(outcome.result as unknown as Record<string, unknown>))) {
                toolSpan.setAttribute(key, value);
              }
              const scoredRubric =
                outcome.result.ok && typeof outcome.result.rubricId === "string" ? outcome.result.rubricId : "";
              if (scoredRubric) {
                toolSpan.setAttribute("rubric_room.result_rubric", scoredRubric);
                toolRecord.setAttribute("rubric_room.result_rubric", scoredRubric);
              }
              if (!outcome.result.ok) {
                toolSpan.setStatus({ code: 2, message: outcome.result.error });
                toolSpan.setAttribute("error.type", outcome.result.error);
                toolRecord.setStatus("error");
                toolRecord.setAttribute("error.type", outcome.result.error);
                toolErrors += 1;
              } else if (
                session.engine === "v2-fixed" &&
                scoredRubric &&
                scoredRubric !== session.requestedRubricId &&
                toolCall.name !== "compare_revisions"
              ) {
                toolSpan.setStatus({ code: 2, message: "rubric_mismatch" });
              }
              return outcome;
            },
          );

          const payload = JSON.stringify(executed.result);
          toolRecord.setAttribute("gen_ai.tool.call.arguments", JSON.stringify(toolCall.arguments));
          toolRecord.setAttribute("gen_ai.tool.call.result", sentryToolJson(executed.result));
          toolRecord.setAttribute("rubric_room.requested_submission", session.activeSubmissionId);
          if (executed.result.ok && typeof executed.result.submissionId === "string") {
            toolRecord.setAttribute("rubric_room.result_submission", executed.result.submissionId);
          }
          if (executed.result.ok && typeof executed.result.submissionB === "string") {
            toolRecord.setAttribute("rubric_room.result_submission_b", executed.result.submissionB);
          }
          toolRecord.end();

          history.push({
            role: "tool",
            name: toolCall.name,
            toolCallId: toolCall.id,
            content: trimToolContent(session, payload),
          });
        }
      }

      if (!reply) {
        reply = "I reached the tool-call limit for this turn. Ask a narrower question and I will continue from the scorecard.";
      }

      if (shouldFinishFromLoadedEssay(session, intent, reply)) {
        const finished = finishFromLoadedEssay(session, intent, log, agentSpan.id, safeTurn);
        toolCalls += finished.toolCalls;
        toolErrors += finished.toolErrors;
        reply = finished.reply;
      }

      if (intent === "compare" && session.engine === "v2-fixed" && asksStudentForDraftSecret(reply)) {
        const outcome = executeTool(session, "compare_revisions", { rubricId: session.requestedRubricId });
        const toolRecord = log.start("gen_ai.execute_tool", "execute_tool compare_revisions", agentSpan.id, {
          "gen_ai.operation.name": "execute_tool",
          "gen_ai.tool.name": "compare_revisions",
          "gen_ai.agent.name": AGENT_NAME,
          ...safeTurn,
          "gen_ai.tool.call.arguments": sentryToolJson({ rubricId: session.requestedRubricId }),
          "gen_ai.tool.call.result": sentryToolJson(outcome.result),
        });
        toolRecord.end();
        toolCalls += 1;
        if (!outcome.result.ok) toolErrors += 1;
        reply = describeComparison(JSON.stringify(outcome.result), session);
      }

      span.setAttribute("gen_ai.usage.input_tokens", inputTokens);
      span.setAttribute("gen_ai.usage.output_tokens", outputTokens);
      span.setAttribute("rubric_room.output_chars", reply.length);
      span.setAttribute("rubric_room.scored_rubric", session.scorecard?.scoredRubricId ?? "");
    },
  );

  const latencyMs = Math.round((performance.now() - started) * 10) / 10;
  const estimatedCostUsd = estimateCostUsd(model, inputTokens, outputTokens);
  agentSpan.setAttribute("gen_ai.usage.input_tokens", inputTokens);
  agentSpan.setAttribute("gen_ai.usage.output_tokens", outputTokens);
  agentSpan.setAttribute("rubric_room.latency_ms", latencyMs);
  agentSpan.setAttribute("rubric_room.estimated_cost_usd", estimatedCostUsd);
  agentSpan.setAttribute("rubric_room.scored_rubric", session.scorecard?.scoredRubricId ?? "");
  agentSpan.end();

  reply = studentFacingReply(session, reply);

  session.messages.push({ role: "user", content: userMessage });
  session.messages.push({ role: "assistant", content: reply });
  touch(session);

  const scoredRubricId = session.scorecard?.scoredRubricId ?? null;
  const trace: TurnTrace = {
    conversationId: session.id,
    engine: session.engine,
    provider,
    model,
    tokenSource,
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    latencyMs,
    estimatedCostUsd,
    toolCalls,
    toolErrors,
    requestedRubricId: session.requestedRubricId,
    scoredRubricId,
    rubricConsistent: scoredRubricId ? scoredRubricId === session.requestedRubricId : intent === "compare" || intent === "evidence",
    spans: log.spans,
  };
  session.traces.push(trace);

  return {
    reply,
    trace,
    scorecard: session.scorecard,
    provider,
    modelNote,
  };
}

function usedProviderName(provider: ModelProvider): string {
  return provider === "groq" ? "groq" : "studio";
}

function asksStudentForDraftSecret(reply: string): boolean {
  return /revision hash|submission id|submissionid|draft id/i.test(reply);
}

function studentFacingReply(session: SessionRecord, reply: string): string {
  let next = reply;
  for (const submission of Object.values(session.submissions)) {
    const hash = submission.revisionHash;
    next = next.replace(new RegExp(`\\(\\s*revision\\s+${hash}\\s*\\)`, "gi"), "");
    next = next.replace(new RegExp(`\\brevision\\s+${hash}\\b`, "gi"), "");
    next = next.split(hash).join("");
  }
  return next.replace(/\(\s*\)/g, "").replace(/[ \t]{2,}/g, " ").replace(/ +\n/g, "\n").trim();
}

function asksStudentForEssay(reply: string): boolean {
  return /copy-paste|copy and paste|paste (your|the|a)|quote your|provide the|send (me )?your essay/i.test(reply);
}

function shouldFinishFromLoadedEssay(session: SessionRecord, intent: ReturnType<typeof detectIntent>, reply: string): boolean {
  if (asksStudentForEssay(reply) || asksStudentForDraftSecret(reply)) return intent !== "compare";
  if (!session.scorecard && (intent === "grade" || intent === "evidence" || intent === "regrade-ap" || intent === "followup")) {
    return true;
  }
  if (intent === "evidence" && !/Evidence is \d+\/\d+/.test(reply)) return true;
  if (intent === "regrade-ap" && session.scorecard?.scoredRubricId !== "ap-literature-strict") return true;
  return false;
}

function finishFromLoadedEssay(
  session: SessionRecord,
  intent: ReturnType<typeof detectIntent>,
  log: TraceLog,
  parentId: string,
  safeTurn: Record<string, string | number | boolean>,
): { reply: string; toolCalls: number; toolErrors: number } {
  const rubric = getRubric(session.requestedRubricId);
  const submission = submissionById(session, session.activeSubmissionId);
  let toolCalls = 0;
  let toolErrors = 0;
  if (!rubric || !submission) {
    return { reply: "The draft is already loaded. Ask me to grade it and I will quote the essay from the editor.", toolCalls, toolErrors };
  }

  const base = {
    rubricId: rubric.id,
    submissionId: submission.id,
    revisionHash: submission.revisionHash,
  };
  const run = (name: string, args: Record<string, unknown>) => {
    const outcome = executeTool(session, name, args);
    const record = log.start("gen_ai.execute_tool", `execute_tool ${name}`, parentId, {
      "gen_ai.operation.name": "execute_tool",
      "gen_ai.tool.name": name,
      "gen_ai.agent.name": AGENT_NAME,
      ...safeTurn,
      "gen_ai.tool.call.arguments": sentryToolJson(args),
      "gen_ai.tool.call.result": sentryToolJson(outcome.result),
    });
    if (!outcome.result.ok) {
      record.setStatus("error");
      toolErrors += 1;
    }
    record.end();
    toolCalls += 1;
    return outcome;
  };

  run("load_rubric", base);
  let quotePayload = "";
  for (const criterion of rubric.criteria) {
    run("get_criterion", { ...base, criterionId: criterion.id });
    const quoted = run("quote_evidence", { ...base, claim: criterion.id === "evidence" || /evidence/i.test(criterion.name) ? "sleep" : "claim" });
    if (quoted.result.ok && /evidence/i.test(criterion.name)) quotePayload = JSON.stringify(quoted.result);
    run("score_criterion", {
      ...base,
      criterionId: criterion.id,
      score: 0,
      rationale: `Scored ${criterion.name} against the draft already loaded in the editor.`,
    });
  }

  if (intent === "evidence") {
    return {
      reply: describeEvidence([{ name: "quote_evidence", content: quotePayload }], session),
      toolCalls,
      toolErrors,
    };
  }
  return {
    reply: describeGrade(session, rubric.title, intent === "regrade-ap" ? "regrade-ap" : "grade"),
    toolCalls,
    toolErrors,
  };
}

export function applyEngine(session: SessionRecord, engine: EngineMode): void {
  session.engine = engine;
  session.cache = {};
  touch(session);
}
