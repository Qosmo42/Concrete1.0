import Groq from "groq-sdk";
import { TOOL_DEFINITIONS } from "./tools.js";
import type { ModelCompletion, ModelToolCall } from "./types.js";
import type { StudioMessage } from "./studioCoach.js";

export const DEFAULT_MODEL = "openai/gpt-oss-120b";
export const GROQ_CALL_TIMEOUT_MS = 8000;

export function configuredModel(): string {
  return process.env.RR_MODEL?.trim() || DEFAULT_MODEL;
}

function client(): Groq | null {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;
  return new Groq({ apiKey });
}

export function groqConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

export function activeGroqModel(): string {
  return configuredModel();
}

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return {};
  }
  return {};
}

export async function groqComplete(messages: StudioMessage[]): Promise<ModelCompletion> {
  const groq = client();
  if (!groq) {
    throw new Error("GROQ_API_KEY is not set");
  }
  const model = configuredModel();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GROQ_CALL_TIMEOUT_MS);
  let response: Awaited<ReturnType<typeof groq.chat.completions.create>>;
  try {
    response = await groq.chat.completions.create(
      {
        model,
        temperature: 0.2,
        max_tokens: 4096,
        messages: messages.map((message) => {
          if (message.role === "tool") {
            return {
              role: "tool" as const,
              content: message.content,
              tool_call_id: message.toolCallId ?? message.name ?? "call_unknown",
            };
          }
          if (message.role === "assistant" && message.toolCalls?.length) {
            return {
              role: "assistant" as const,
              content: message.content || null,
              tool_calls: message.toolCalls.map((toolCall) => ({
                id: toolCall.id,
                type: "function" as const,
                function: {
                  name: toolCall.name,
                  arguments: JSON.stringify(toolCall.arguments),
                },
              })),
            };
          }
          return { role: message.role, content: message.content };
        }),
        tools: TOOL_DEFINITIONS.map((tool) => ({
          type: "function" as const,
          function: {
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters,
          },
        })),
      },
      { signal: controller.signal },
    );
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`Groq request timed out after ${GROQ_CALL_TIMEOUT_MS} ms`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }

  const choice = response.choices[0];
  const toolCalls: ModelToolCall[] = (choice?.message.tool_calls ?? []).map((toolCall, index) => ({
    id: toolCall.id || `call_${index}`,
    name: toolCall.function.name,
    arguments: parseArgs(toolCall.function.arguments || "{}"),
  }));

  return {
    text: choice?.message.content ?? "",
    toolCalls,
    inputTokens: response.usage?.prompt_tokens ?? 0,
    outputTokens: response.usage?.completion_tokens ?? 0,
    tokenSource: "provider",
    model: response.model || model,
    responseId: response.id,
    finishReason: choice?.finish_reason ?? "stop",
  };
}
