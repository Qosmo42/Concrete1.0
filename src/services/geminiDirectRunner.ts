import type { AgentType, DeliverableStyle, JiraIssueContext } from '../shared/types';

export interface GeminiDirectRunInput {
  apiKey: string;
  issue: JiraIssueContext;
  agent: AgentType;
  backingModel: string;
  deliverableStyle: DeliverableStyle;
  instructions: string;
  fetchImpl?: typeof fetch;
}

export interface GeminiDirectRunResult {
  deliverable: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  backingModel: string;
  costBasis: 'estimated';
}

export type GeminiDirectRunner = (input: GeminiDirectRunInput) => Promise<GeminiDirectRunResult>;

/**
 * Maps any SlopWatcher backing model selection to a live Gemini API model ID.
 * Always returns both the API model ID and the honest canonical backingModel string.
 */
export function resolveGeminiModel(requestedModel: string): {
  apiModelId: string;
  backingModel: string;
} {
  const normalized = (requestedModel ?? '').trim();
  if (
    normalized === 'gemini/gemini-3.5-flash' ||
    normalized === 'gemini-3.5-flash' ||
    normalized === 'gemini/gemini-2.5-pro' ||
    normalized === 'gemini-2.5-pro'
  ) {
    return { apiModelId: 'gemini-3.5-flash', backingModel: 'gemini/gemini-3.5-flash' };
  }
  return { apiModelId: 'gemini-3.5-flash-lite', backingModel: 'gemini/gemini-3.5-flash-lite' };
}

function styleLabel(style: DeliverableStyle): string {
  if (style === 'diff') return 'concise proposed code diff / patch';
  if (style === 'review') return 'technical review with risks and recommendations';
  return 'step-by-step implementation plan with acceptance checks';
}

function buildPrompt(input: GeminiDirectRunInput): string {
  const commentsText =
    input.issue.comments.length > 0
      ? input.issue.comments
          .slice(-5)
          .map((c) => `- ${c.author}: ${c.body}`)
          .join('\n')
      : 'None';

  return [
    `You are acting as the ${input.agent === 'claude' ? 'Claude' : 'Codex'} engineering agent inside Jira (SlopWatcher).`,
    `Deliverable requested: ${styleLabel(input.deliverableStyle)}.`,
    '',
    `Jira Issue: ${input.issue.issueKey} — ${input.issue.summary}`,
    `Project: ${input.issue.projectKey}`,
    `Description:\n${input.issue.description || 'No description provided.'}`,
    `Recent Comments:\n${commentsText}`,
    input.instructions ? `Operator Instructions:\n${input.instructions}` : '',
    '',
    'Respond in clean Markdown with headings (## / ###), concise bullets or numbered steps, and fenced code blocks where appropriate.',
  ]
    .filter(Boolean)
    .join('\n');
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    cachedContentTokenCount?: number;
  };
  error?: {
    message?: string;
    status?: string;
  };
}

/**
 * Calls Google Gemini REST API directly from Forge backend when Forge Remote is unreachable.
 * Never logs or returns the API key. Records honest Backing Model and real token counts
 * with `costBasis: 'estimated'` (computed later from the active Pricing Snapshot).
 */
export async function runGeminiDirect(
  input: GeminiDirectRunInput
): Promise<GeminiDirectRunResult> {
  const { apiModelId, backingModel } = resolveGeminiModel(input.backingModel);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${apiModelId}:generateContent`;
  const fetchFn = input.fetchImpl ?? fetch;

  const response = await fetchFn(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': input.apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: buildPrompt(input) }],
        },
      ],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 2048,
      },
    }),
  });

  const text = await response.text();
  if (!response.ok) {
    let errorDetail = `HTTP ${response.status}`;
    try {
      const parsed = JSON.parse(text) as GeminiGenerateContentResponse;
      if (parsed.error?.message) {
        errorDetail = `${errorDetail}: ${parsed.error.message.slice(0, 320)}`;
      }
    } catch {
      // Keep status only to avoid leaking unexpected upstream bodies.
    }
    throw new Error(`Direct Gemini execution failed (${errorDetail}).`);
  }

  const data = JSON.parse(text) as GeminiGenerateContentResponse;
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const deliverable = parts
    .map((p) => p.text ?? '')
    .join('\n')
    .trim();

  if (!deliverable) {
    throw new Error('Direct Gemini returned an empty deliverable.');
  }

  const usage = data.usageMetadata ?? {};
  return {
    deliverable,
    inputTokens: Math.max(0, Number(usage.promptTokenCount ?? 0)),
    outputTokens: Math.max(0, Number(usage.candidatesTokenCount ?? 0)),
    cachedTokens: Math.max(0, Number(usage.cachedContentTokenCount ?? 0)),
    backingModel,
    costBasis: 'estimated',
  };
}
