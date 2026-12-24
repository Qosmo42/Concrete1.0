import type { McpToolInfo } from './types.js';

/**
 * Calibrated cl100k/o200k-aligned token estimator for JSON schemas and English prose.
 * Avoids shipping a multi-megabyte WASM tokenizer while staying closely aligned with
 * real BPE token counts on MCP tool definitions.
 */
export function estimateTokens(text: string): number {
  if (!text) {
    return 0;
  }

  let tokens = 0;
  // Split into word-like chunks, numbers, punctuation runs, and whitespace
  const matches = text.match(/[A-Za-z]+|[0-9]+|[^\sA-Za-z0-9]+|\s+/g);
  if (!matches) {
    return Math.ceil(text.length / 4);
  }

  for (const part of matches) {
    if (/^\s+$/.test(part)) {
      // Spaces are usually merged with the next word; only long indentation/newlines add tokens
      if (part.includes('\n')) {
        const newlines = (part.match(/\n/g) ?? []).length;
        tokens += newlines * 0.5;
      } else if (part.length >= 4) {
        tokens += Math.floor(part.length / 4);
      }
      continue;
    }

    if (/^[A-Za-z]+$/.test(part)) {
      // Handle camelCase subwords slightly separately
      const subwords = part.match(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])/g) ?? [part];
      for (const word of subwords) {
        if (word.length <= 5) {
          tokens += 1;
        } else {
          tokens += Math.ceil(word.length / 4.2);
        }
      }
      continue;
    }

    if (/^[0-9]+$/.test(part)) {
      tokens += Math.ceil(part.length / 3);
      continue;
    }

    // JSON punctuation runs like `":{"`, `",`, `}]` typically compress to ~0.65 tokens per char
    tokens += Math.max(1, Math.ceil(part.length * 0.65));
  }

  return Math.max(1, Math.round(tokens));
}

/** Fixed JSON/function-calling wrapper overhead per tool declaration in LLM prompts. */
const TOOL_FRAMING_OVERHEAD_TOKENS = 18;

export function measureToolTokens(raw: {
  name: string;
  description?: string;
  inputSchema?: unknown;
}): McpToolInfo {
  const description = typeof raw.description === 'string' ? raw.description : '';
  const schemaJson =
    raw.inputSchema !== undefined ? JSON.stringify(raw.inputSchema) : '{}';
  const nameTokens = estimateTokens(raw.name);
  const descriptionTokens = estimateTokens(description);
  const schemaTokens = estimateTokens(schemaJson);
  const tokens =
    TOOL_FRAMING_OVERHEAD_TOKENS + nameTokens + descriptionTokens + schemaTokens;

  return {
    name: raw.name,
    description,
    inputSchema: raw.inputSchema,
    tokens,
    descriptionTokens,
    schemaTokens,
    schemaBytes: Buffer.byteLength(schemaJson, 'utf8'),
  };
}

/** Conservative baseline estimate when live introspection has not been run. */
export function estimateStaticServerTokens(server: {
  name: string;
  args: string[];
  transport: string;
}): number {
  const lower = `${server.name} ${server.args.join(' ')}`.toLowerCase();
  if (/github/.test(lower)) return 14000;
  if (/playwright|puppeteer|chrome-devtools|browser/.test(lower)) return 7500;
  if (/roblox/.test(lower)) return 9500;
  if (/slack|notion|linear|jira|atlassian/.test(lower)) return 6000;
  if (/postgres|mysql|sqlite|supabase|database/.test(lower)) return 3200;
  if (/filesystem|git|memory|context7|fetch/.test(lower)) return 1800;
  return 2200;
}

export function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) {
    return `${(tokens / 1_000_000).toFixed(2)}M`;
  }
  if (tokens >= 10_000) {
    return `${(tokens / 1_000).toFixed(1)}k`;
  }
  if (tokens >= 1_000) {
    return `${(tokens / 1_000).toFixed(2)}k`;
  }
  return String(tokens);
}
