const SAFE_ID = /^[A-Za-z0-9._:-]{1,80}$/;

const SENSITIVE_SPAN_KEYS = [
  "gen_ai.input.messages",
  "gen_ai.output.messages",
  "gen_ai.system_instructions",
  "http.request.body",
  "http.response.body",
];

const TEXT_KEYS = new Set([
  "claim",
  "rationale",
  "quote",
  "essayText",
  "text",
  "detail",
  "content",
  "reply",
  "message",
  "prompt",
]);

export function wordCount(text: string): number {
  const words = text.trim().match(/[A-Za-z0-9]+(?:'[A-Za-z]+)?/g);
  return words?.length ?? 0;
}

function safeId(value: unknown): string | undefined {
  return typeof value === "string" && SAFE_ID.test(value) ? value : undefined;
}

export function safeToolArguments(args: Record<string, unknown>): Record<string, string | number | boolean> {
  const safe: Record<string, string | number | boolean> = {};
  for (const key of ["rubricId", "criterionId", "submissionId", "submissionA", "submissionB", "revisionHash"] as const) {
    const value = safeId(args[key]);
    if (value) safe[`rubric_room.arg_${key}`] = value;
  }
  if (typeof args.score === "number" && Number.isFinite(args.score)) {
    safe["rubric_room.arg_score"] = args.score;
  }
  if (typeof args.claim === "string") safe["rubric_room.claim_chars"] = args.claim.length;
  if (typeof args.rationale === "string") safe["rubric_room.rationale_chars"] = args.rationale.length;
  return safe;
}

export function safeToolResult(result: Record<string, unknown>): Record<string, string | number | boolean> {
  const safe: Record<string, string | number | boolean> = {
    "rubric_room.tool_ok": result.ok === true,
  };
  if (typeof result.error === "string" && SAFE_ID.test(result.error)) {
    safe["rubric_room.tool_error"] = result.error;
  }
  for (const key of ["rubricId", "criterionId", "submissionId", "submissionB", "revisionHash"] as const) {
    const value = safeId(result[key]);
    if (value) safe[`rubric_room.result_${key}`] = value;
  }
  if (typeof result.score === "number" && Number.isFinite(result.score)) safe["rubric_room.score"] = result.score;
  if (typeof result.total === "number" && Number.isFinite(result.total)) safe["rubric_room.total"] = result.total;
  if (typeof result.delta === "number" && Number.isFinite(result.delta)) safe["rubric_room.delta"] = result.delta;
  if (typeof result.quote === "string") safe["rubric_room.quote_chars"] = result.quote.length;
  return safe;
}

export function scrubToolPayload(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => scrubToolPayload(item));
  if (!value || typeof value !== "object") return value;
  const scrubbed: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string" && (TEXT_KEYS.has(key) || item.length > 120)) {
      scrubbed[`${key}Chars`] = item.length;
      continue;
    }
    scrubbed[key] = scrubToolPayload(item);
  }
  return scrubbed;
}

export function sentryToolJson(value: unknown): string {
  return JSON.stringify(scrubToolPayload(value));
}

export function scrubSpanAttributes(attributes: Record<string, unknown> | undefined): void {
  if (!attributes) return;
  for (const key of SENSITIVE_SPAN_KEYS) {
    delete attributes[key];
  }
  for (const key of ["gen_ai.tool.call.arguments", "gen_ai.tool.call.result"] as const) {
    const current = attributes[key];
    if (typeof current !== "string") continue;
    try {
      attributes[key] = sentryToolJson(JSON.parse(current) as unknown);
    } catch {
      attributes[key] = JSON.stringify({ chars: current.length });
    }
  }
}
