/** JSON helpers: pretty printing, safe parsing and token highlighting. */

export type JsonTokenType = "key" | "string" | "number" | "boolean" | "null" | "punct" | "plain";

export interface JsonToken {
  text: string;
  type: JsonTokenType;
}

const TOKEN_PATTERN =
  /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*")(\s*:)?|\b(true|false)\b|\b(null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([{}[\],:])|(\s+)|([^\s{}[\],:"]+)/g;

/** Split pretty-printed JSON into typed tokens for syntax colouring. */
export function tokenizeJson(text: string): JsonToken[] {
  const tokens: JsonToken[] = [];
  TOKEN_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_PATTERN.exec(text)) !== null) {
    if (match[1] !== undefined) {
      if (match[2] !== undefined) {
        tokens.push({ text: match[1], type: "key" });
        tokens.push({ text: match[2], type: "punct" });
      } else {
        tokens.push({ text: match[1], type: "string" });
      }
    } else if (match[3] !== undefined) {
      tokens.push({ text: match[3], type: "boolean" });
    } else if (match[4] !== undefined) {
      tokens.push({ text: match[4], type: "null" });
    } else if (match[5] !== undefined) {
      tokens.push({ text: match[5], type: "number" });
    } else if (match[6] !== undefined) {
      tokens.push({ text: match[6], type: "punct" });
    } else {
      tokens.push({ text: match[0], type: "plain" });
    }
  }
  return tokens;
}

export function prettyJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? "";
  } catch {
    return String(value);
  }
}

/** Pretty-print text when it is JSON, otherwise return it unchanged. */
export function formatMaybeJson(text: string): string {
  const trimmed = (text || "").trim();
  if (!trimmed || (trimmed[0] !== "{" && trimmed[0] !== "[")) return text || "";
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return text;
  }
}

export function safeJsonParse(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Invalid JSON" };
  }
}

export const TOKEN_CLASS: Record<JsonTokenType, string> = {
  key: "tok-key",
  string: "tok-string",
  number: "tok-number",
  boolean: "tok-boolean",
  null: "tok-null",
  punct: "tok-punct",
  plain: "",
};

export function formatDiffValue(value: unknown): string {
  if (value === undefined) return "—";
  if (value === null) return "null";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
