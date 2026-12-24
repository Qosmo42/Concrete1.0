import * as Sentry from "@sentry/node";
import { newId } from "./hash.js";
import type { TraceSpan } from "./types.js";

export interface SpanHandle {
  id: string;
  setAttribute(key: string, value: string | number | boolean): void;
  setStatus(status: "ok" | "error"): void;
  end(): void;
}

export class TraceLog {
  readonly spans: TraceSpan[] = [];
  private readonly open = new Map<string, TraceSpan>();

  start(op: string, name: string, parentId: string | undefined, attributes: Record<string, string | number | boolean>): SpanHandle {
    const span: TraceSpan = {
      id: newId("sp"),
      parentId,
      op,
      name,
      status: "ok",
      startedAt: performance.now(),
      endedAt: 0,
      durationMs: 0,
      attributes: { ...attributes },
    };
    this.open.set(span.id, span);
    return {
      id: span.id,
      setAttribute: (key, value) => {
        span.attributes[key] = value;
      },
      setStatus: (status) => {
        span.status = status;
      },
      end: () => {
        if (!this.open.has(span.id)) return;
        span.endedAt = performance.now();
        span.durationMs = Math.round((span.endedAt - span.startedAt) * 10) / 10;
        this.open.delete(span.id);
        this.spans.push(span);
      },
    };
  }
}

export function bindConversation(conversationId: string, engine: string): void {
  Sentry.setConversationId(conversationId);
  Sentry.setUser({ id: conversationId, username: "rubric-room-student" });
  Sentry.setTag("rubric_room.engine", engine);
}

export async function flushTraces(): Promise<void> {
  await Sentry.flush(2000);
}

export { Sentry };
