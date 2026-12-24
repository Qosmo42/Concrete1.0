import { describe, expect, it } from "vitest";
import * as Sentry from "@sentry/node";
import { runTurn } from "../server/agent.js";
import { createSession } from "../server/sessions.js";

interface SpanItem {
  name?: string;
  attributes?: Record<string, { value?: unknown }>;
}

function attr(span: SpanItem, key: string): unknown {
  return span.attributes?.[key]?.value;
}

describe("Sentry agent tracing", () => {
  it("emits invoke_agent, chat, and execute_tool spans tagged with the conversation id", async () => {
    const captured: SpanItem[] = [];

    Sentry.init({
      dsn: "https://public@sentry.example.invalid/1",
      tracesSampleRate: 1,
      defaultIntegrations: false,
      transport: () => ({
        send: async (envelope) => {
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

    const session = createSession("v2-fixed");
    await runTurn(session, "Grade my essay");
    await Sentry.flush(2000);

    const ops = captured.map((span) => attr(span, "sentry.op")).filter(Boolean);
    expect(ops).toContain("gen_ai.invoke_agent");
    expect(ops).toContain("gen_ai.chat");
    expect(ops).toContain("gen_ai.execute_tool");

    const chat = captured.find((span) => attr(span, "sentry.op") === "gen_ai.chat");
    expect(Number(attr(chat ?? {}, "gen_ai.usage.input_tokens"))).toBeGreaterThan(0);
    expect(attr(chat ?? {}, "gen_ai.conversation.id")).toBe(session.id);

    const tool = captured.find((span) => attr(span, "sentry.op") === "gen_ai.execute_tool");
    expect(attr(tool ?? {}, "gen_ai.conversation.id")).toBe(session.id);
    expect(String(attr(tool ?? {}, "gen_ai.tool.name") ?? "")).not.toBe("");
  });
});
