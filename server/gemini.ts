import { GoogleGenAI } from '@google/genai';
import {
  normalizeAnalysisResult,
  normalizeChatResult,
  normalizeConceptResult,
  normalizeDebugResult,
  normalizeFixResult,
  parseJsonSafe,
} from '../src/shared/validation.ts';
import type {
  ChatApiResult,
  CodeAnalysisResult,
  ConceptTutorResult,
  DebugAnalysisResult,
  FixCodeResult,
  FixMode,
  SupportedLanguage,
} from '../src/shared/types.ts';
import {
  buildChatInput,
  buildConceptPrompt,
  buildDebugPrompt,
  buildExplainPrompt,
  buildFixPrompt,
  CODEBUDDY_PERSONA,
} from './prompts.ts';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

let cachedClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiServiceError(
      'Gemini API key is not configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.',
      503
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        timeout: 30000,
      },
    });
  }
  return cachedClient;
}

export class GeminiServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 500) {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
  }
}

const ISSUE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    line_number: { type: 'integer' },
    type: { type: 'string' },
    severity: { type: 'string' },
    description: { type: 'string' },
    why_it_happens: { type: 'string' },
    original_code: { type: 'string' },
    suggested_fix: { type: 'string' },
    reason: { type: 'string' },
    humor_note: { type: 'string' },
  },
  required: [
    'title',
    'type',
    'severity',
    'description',
    'why_it_happens',
    'original_code',
    'suggested_fix',
    'reason',
    'humor_note',
  ],
};

const EXPLAIN_SCHEMA = {
  type: 'object',
  properties: {
    language: { type: 'string' },
    program_overview: { type: 'string' },
    line_explanations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          line_number: { type: 'integer' },
          code: { type: 'string' },
          explanation: { type: 'string' },
          concept: { type: 'string' },
          analogy: { type: 'string' },
        },
        required: ['line_number', 'code', 'explanation', 'concept', 'analogy'],
      },
    },
    issues: {
      type: 'array',
      items: ISSUE_SCHEMA,
    },
    corrected_code: { type: 'string' },
    improvements: { type: 'array', items: { type: 'string' } },
    concepts_used: { type: 'array', items: { type: 'string' } },
    expected_output: { type: 'string' },
    beginner_summary: { type: 'string' },
    execution_note: { type: 'string' },
  },
  required: [
    'language',
    'program_overview',
    'line_explanations',
    'issues',
    'corrected_code',
    'improvements',
    'concepts_used',
    'expected_output',
    'beginner_summary',
  ],
};

const DEBUG_SCHEMA = {
  type: 'object',
  properties: {
    language: { type: 'string' },
    is_valid_syntax: { type: 'boolean' },
    summary: { type: 'string' },
    issues: { type: 'array', items: ISSUE_SCHEMA },
    execution_caveat: { type: 'string' },
    beginner_summary: { type: 'string' },
  },
  required: [
    'language',
    'is_valid_syntax',
    'summary',
    'issues',
    'execution_caveat',
    'beginner_summary',
  ],
};

const FIX_SCHEMA = {
  type: 'object',
  properties: {
    language: { type: 'string' },
    mode: { type: 'string' },
    corrected_code: { type: 'string' },
    modifications: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          line_range: { type: 'string' },
          explanation: { type: 'string' },
        },
        required: ['title', 'line_range', 'explanation'],
      },
    },
    summary: { type: 'string' },
    logic_preserved_note: { type: 'string' },
  },
  required: [
    'language',
    'mode',
    'corrected_code',
    'modifications',
    'summary',
    'logic_preserved_note',
  ],
};

const CONCEPT_SCHEMA = {
  type: 'object',
  properties: {
    topic: { type: 'string' },
    language: { type: 'string' },
    simple_explanation: { type: 'string' },
    analogy: { type: 'string' },
    code_example: { type: 'string' },
    line_by_line: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          line_number: { type: 'integer' },
          code: { type: 'string' },
          explanation: { type: 'string' },
        },
        required: ['line_number', 'code', 'explanation'],
      },
    },
    expected_output: { type: 'string' },
    recap: { type: 'string' },
    practice_question: {
      type: 'object',
      properties: {
        question: { type: 'string' },
        hint: { type: 'string' },
        answer: { type: 'string' },
      },
      required: ['question', 'hint', 'answer'],
    },
  },
  required: [
    'topic',
    'language',
    'simple_explanation',
    'analogy',
    'code_example',
    'line_by_line',
    'expected_output',
    'recap',
    'practice_question',
  ],
};

const CHAT_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    related_lines: {
      type: 'array',
      items: { type: 'integer' },
    },
  },
  required: ['reply', 'related_lines'],
};

function mapUpstreamError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) {
    return err;
  }
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return new GeminiServiceError(
      'Gemini API key could not be authenticated. Please check GEMINI_API_KEY in Settings > Secrets.',
      403
    );
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('rate limit')) {
    return new GeminiServiceError(
      'CodeBuddy is getting lots of questions right now (rate limit reached). Please wait a few seconds and try again.',
      429
    );
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return new GeminiServiceError(
      'The configured Gemini model could not be reached. Please try again shortly.',
      502
    );
  }
  return new GeminiServiceError(
    `CodeBuddy ran into a temporary AI service issue: ${message}`,
    502
  );
}

async function callGeminiJson(
  prompt: string,
  schema: Record<string, unknown>,
  systemInstruction = CODEBUDDY_PERSONA
): Promise<Record<string, unknown>> {
  const ai = getAiClient();
  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input:
          attempt === 1
            ? prompt
            : `${prompt}\n\nIMPORTANT: Return ONLY a single valid JSON object conforming to the schema, with no extra markdown or commentary.`,
        system_instruction: systemInstruction,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        store: false,
      });

      const rawText = interaction.output_text ?? '';
      const parsed = parseJsonSafe(rawText);
      if (parsed) {
        return parsed;
      }
      lastError = new Error('Model returned non-JSON or incomplete JSON response.');
    } catch (err) {
      lastError = err;
      const mapped = mapUpstreamError(err);
      // Do not retry auth errors; briefly back off on transient errors
      if (mapped.statusCode === 403 || mapped.statusCode === 503) {
        throw mapped;
      }
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
      }
    }
  }

  throw mapUpstreamError(lastError);
}

export async function explainCodeWithGemini(
  code: string,
  language: SupportedLanguage
): Promise<CodeAnalysisResult> {
  const raw = await callGeminiJson(buildExplainPrompt(code, language), EXPLAIN_SCHEMA);
  return normalizeAnalysisResult(raw, language, code);
}

export async function debugCodeWithGemini(
  code: string,
  language: SupportedLanguage
): Promise<DebugAnalysisResult> {
  const raw = await callGeminiJson(buildDebugPrompt(code, language), DEBUG_SCHEMA);
  return normalizeDebugResult(raw, language);
}

export async function fixCodeWithGemini(
  code: string,
  language: SupportedLanguage,
  mode: FixMode
): Promise<FixCodeResult> {
  const raw = await callGeminiJson(buildFixPrompt(code, language, mode), FIX_SCHEMA);
  return normalizeFixResult(raw, language, code, mode);
}

export async function explainConceptWithGemini(
  topic: string,
  language: SupportedLanguage,
  codeContext?: string
): Promise<ConceptTutorResult> {
  const raw = await callGeminiJson(
    buildConceptPrompt(topic, language, codeContext),
    CONCEPT_SCHEMA
  );
  return normalizeConceptResult(raw, topic, language);
}

export async function chatWithMentorGemini(
  code: string,
  language: SupportedLanguage,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  question: string
): Promise<ChatApiResult> {
  const raw = await callGeminiJson(
    buildChatInput(code, language, messages, question),
    CHAT_SCHEMA
  );
  return normalizeChatResult(raw);
}
