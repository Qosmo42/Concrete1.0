import { describe, expect, it } from "vitest";
import * as Sentry from "@sentry/node";
import { runTurn } from "../server/agent.js";
import { createSession, upsertCustomSubmission } from "../server/sessions.js";

interface SpanItem {
  name?: string;
  attributes?: Record<string, { value?: unknown }>;
}

function attr(span: SpanItem, key: string): unknown {
  return span.attributes?.[key]?.value;
}

function captureSpans(): { captured: SpanItem[]; raw: string[] } {
  const captured: SpanItem[] = [];
  const raw: string[] = [];

  Sentry.init({
    dsn: "https://public@sentry.example.invalid/1",
    tracesSampleRate: 1,
    defaultIntegrations: false,
    transport: () => ({
      send: async (envelope) => {
        raw.push(JSON.stringify(envelope));
        for (const item of envelope[1] ?? []) {
          const payload = item[1] as { items?: SpanItem[]; spans?: SpanItem[] };
          if (Array.isArray(payload?.items)) captured.push(...payload.items);
          if (Array.isArray(payload?.spans)) captured.push(...payload.spans);
        }
        return {};
      },
      flush: async () => true,
    }),
  });

  return { captured, raw };
}

describe("Sentry trace privacy", () => {
  it("keeps conversation, tool, and token telemetry without visitor essay or chat text", async () => {
    const { captured, raw } = captureSpans();
    const marker = "ZEBRA_PROMPT_MARKER_91";
    const essay = "Private draft sentence about midnight buses and a quiet library corner.";
    const session = createSession("v1-buggy");
    upsertCustomSubmission(session, "Pasted draft", essay);

    await runTurn(session, `Grade my essay ${marker}`);
    await Sentry.flush(2000);

    const payload = raw.join("\n");
    expect(payload).not.toContain(marker);
    expect(payload).not.toContain(essay);
    expect(payload).not.toContain("midnight buses");
    expect(payload).not.toContain("Grade my essay");

    const ops = captured.map((span) => attr(span, "sentry.op")).filter(Boolean);
    expect(ops).toContain("gen_ai.invoke_agent");
    expect(ops).toContain("gen_ai.chat");
    expect(ops).toContain("gen_ai.execute_tool");

    const chat = captured.find((span) => attr(span, "sentry.op") === "gen_ai.chat");
    expect(attr(chat ?? {}, "gen_ai.conversation.id")).toBe(session.id);
    expect(Number(attr(chat ?? {}, "gen_ai.usage.input_tokens"))).toBeGreaterThan(0);
    expect(Number(attr(chat ?? {}, "rubric_room.input_chars"))).toBeGreaterThan(0);

    const tool = captured.find((span) => attr(span, "sentry.op") === "gen_ai.execute_tool");
    expect(String(attr(tool ?? {}, "gen_ai.tool.name") ?? "")).not.toBe("");
    expect(attr(tool ?? {}, "gen_ai.conversation.id")).toBe(session.id);
    expect(String(attr(tool ?? {}, "gen_ai.tool.call.arguments") ?? "")).toContain("rubricId");
    expect(String(attr(tool ?? {}, "gen_ai.tool.call.result") ?? "")).toContain("ok");
    expect(String(attr(tool ?? {}, "gen_ai.tool.call.result") ?? "")).not.toContain("midnight buses");
  });
});
