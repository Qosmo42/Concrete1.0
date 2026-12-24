import {
  SUPPORTED_LANGUAGES,
  type ChatApiResult,
  type CodeAnalysisResult,
  type CodeIssue,
  type ConceptTutorResult,
  type DebugAnalysisResult,
  type FixCodeResult,
  type FixMode,
  type IssueSeverity,
  type SupportedLanguage,
} from './types.ts';

export const MAX_CODE_LENGTH = 25000;
export const MAX_TOPIC_LENGTH = 200;
export const MAX_QUESTION_LENGTH = 2000;

export interface ValidationResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

export function isSupportedLanguage(lang: unknown): lang is SupportedLanguage {
  return (
    typeof lang === 'string' &&
    (SUPPORTED_LANGUAGES as readonly string[]).includes(lang)
  );
}

export function validateCodeRequest(body: unknown): ValidationResult<{
  code: string;
  language: SupportedLanguage;
  mode?: FixMode;
}> {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const record = body as Record<string, unknown>;
  const rawCode = record.code;
  const rawLanguage = record.language;
  const rawMode = record.mode;

  if (typeof rawCode !== 'string' || rawCode.trim().length === 0) {
    return {
      ok: false,
      error: 'Please enter or paste some code first before asking FIXORA to analyze it.',
    };
  }

  if (rawCode.length > MAX_CODE_LENGTH) {
    return {
      ok: false,
      error: `That snippet is a bit too long for one bite (${rawCode.length.toLocaleString()} chars). Please keep it under ${MAX_CODE_LENGTH.toLocaleString()} characters.`,
    };
  }

  if (!isSupportedLanguage(rawLanguage)) {
    return {
      ok: false,
      error: `Unsupported language "${String(rawLanguage ?? '')}". Supported languages: ${SUPPORTED_LANGUAGES.join(', ')}.`,
    };
  }

  let mode: FixMode | undefined;
  if (rawMode !== undefined) {
    if (rawMode !== 'beginner' && rawMode !== 'smart') {
      return { ok: false, error: 'Fix mode must be either "beginner" or "smart".' };
    }
    mode = rawMode;
  }

  return {
    ok: true,
    data: {
      code: rawCode,
      language: rawLanguage,
      mode,
    },
  };
}

export function validateConceptRequest(body: unknown): ValidationResult<{
  topic: string;
  language: SupportedLanguage;
  codeContext?: string;
}> {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const record = body as Record<string, unknown>;
  const rawTopic = record.topic;
  const rawLanguage = record.language ?? 'Python';
  const rawContext = record.codeContext;

  if (typeof rawTopic !== 'string' || rawTopic.trim().length === 0) {
    return {
      ok: false,
      error: 'Please enter a programming concept or question (for example: "Loops" or "Recursion").',
    };
  }

  if (rawTopic.trim().length > MAX_TOPIC_LENGTH) {
    return {
      ok: false,
      error: `Concept query must be under ${MAX_TOPIC_LENGTH} characters.`,
    };
  }

  if (!isSupportedLanguage(rawLanguage)) {
    return {
      ok: false,
      error: `Unsupported language "${String(rawLanguage)}". Supported languages: ${SUPPORTED_LANGUAGES.join(', ')}.`,
    };
  }

  const codeContext =
    typeof rawContext === 'string' && rawContext.trim().length > 0
      ? rawContext.slice(0, MAX_CODE_LENGTH)
      : undefined;

  return {
    ok: true,
    data: {
      topic: rawTopic.trim(),
      language: rawLanguage,
      codeContext,
    },
  };
}

export function validateChatRequest(body: unknown): ValidationResult<{
  code: string;
  language: SupportedLanguage;
  question: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
}> {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const record = body as Record<string, unknown>;
  const rawQuestion = record.question;
  const rawLanguage = record.language ?? 'Python';
  const rawCode = typeof record.code === 'string' ? record.code : '';
  const rawMessages = Array.isArray(record.messages) ? record.messages : [];

  if (typeof rawQuestion !== 'string' || rawQuestion.trim().length === 0) {
    return {
      ok: false,
      error: 'Please type a question for your AI coding mentor.',
    };
  }

  if (rawQuestion.trim().length > MAX_QUESTION_LENGTH) {
    return {
      ok: false,
      error: `Question is too long. Please keep it under ${MAX_QUESTION_LENGTH} characters.`,
    };
  }

  if (!isSupportedLanguage(rawLanguage)) {
    return {
      ok: false,
      error: `Unsupported language "${String(rawLanguage)}".`,
    };
  }

  if (rawCode.length > MAX_CODE_LENGTH) {
    return {
      ok: false,
      error: `Code context exceeds ${MAX_CODE_LENGTH.toLocaleString()} characters.`,
    };
  }

  const messages: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const item of rawMessages.slice(-12)) {
    if (
      item &&
      typeof item === 'object' &&
      ((item as Record<string, unknown>).role === 'user' ||
        (item as Record<string, unknown>).role === 'assistant') &&
      typeof (item as Record<string, unknown>).content === 'string'
    ) {
      messages.push({
        role: (item as { role: 'user' | 'assistant' }).role,
        content: ((item as { content: string }).content).slice(0, 4000),
      });
    }
  }

  return {
    ok: true,
    data: {
      code: rawCode,
      language: rawLanguage,
      question: rawQuestion.trim(),
      messages,
    },
  };
}

export function extractJsonString(rawText: string): string {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function parseJsonSafe(rawText: string): Record<string, unknown> | null {
  if (!rawText || typeof rawText !== 'string') {
    return null;
  }
  try {
    const cleaned = extractJsonString(rawText);
    const parsed: unknown = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asPositiveIntOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 1) {
    return Math.round(value);
  }
  return null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function normalizeSeverity(value: unknown, typeValue?: unknown): IssueSeverity {
  if (value === 'Error' || value === 'Warning' || value === 'Unverified') {
    return value;
  }
  const combined = `${typeof value === 'string' ? value : ''} ${
    typeof typeValue === 'string' ? typeValue : ''
  }`.toLowerCase();

  if (
    combined.includes('error') ||
    combined.includes('syntax') ||
    combined.includes('indentation') ||
    combined.includes('undefined') ||
    combined.includes('fatal') ||
    combined.includes('critical') ||
    combined.includes('high')
  ) {
    return 'Error';
  }
  if (
    combined.includes('unverified') ||
    combined.includes('runtime') ||
    combined.includes('possible')
  ) {
    return 'Unverified';
  }
  return 'Warning';
}

function normalizeIssues(raw: unknown): CodeIssue[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      title: asString(item.title, asString(item.type, 'Code Issue')),
      line_number: asPositiveIntOrNull(item.line_number),
      type: asString(item.type, 'Code Quality'),
      severity: normalizeSeverity(item.severity, item.type),
      description: asString(item.description, 'No description provided.'),
      why_it_happens: asString(
        item.why_it_happens,
        asString(item.reason, 'This pattern can cause unexpected behavior when the program runs.')
      ),
      original_code: asString(item.original_code, ''),
      suggested_fix: asString(item.suggested_fix, ''),
      reason: asString(item.reason, 'Updates the expression to follow language rules cleanly.'),
      humor_note: asString(item.humor_note, ''),
    }));
}

export function normalizeAnalysisResult(
  raw: Record<string, unknown>,
  fallbackLanguage: string,
  originalCode: string
): CodeAnalysisResult {
  const lineItems = Array.isArray(raw.line_explanations)
    ? raw.line_explanations
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => ({
          line_number: asPositiveIntOrNull(item.line_number) ?? idx + 1,
          code: asString(item.code, ''),
          explanation: asString(item.explanation, 'Explains this step of the program.'),
          concept: asString(item.concept, 'Statement'),
          analogy: asString(item.analogy, ''),
        }))
    : [];

  return {
    language: asString(raw.language, fallbackLanguage),
    program_overview: asString(
      raw.program_overview,
      'Here is a breakdown of what this program does step by step.'
    ),
    line_explanations: lineItems,
    issues: normalizeIssues(raw.issues),
    corrected_code: asString(raw.corrected_code, originalCode),
    improvements: asStringArray(raw.improvements),
    concepts_used: asStringArray(raw.concepts_used),
    expected_output: asString(
      raw.expected_output,
      'Output depends on runtime input or execution environment.'
    ),
    beginner_summary: asString(
      raw.beginner_summary,
      'Nice work stepping through your code! Keep experimenting and testing small changes.'
    ),
    execution_note: asString(
      raw.execution_note,
      'Static AI review only — FIXORA inspects your code without running an external compiler or runtime.'
    ),
  };
}

export function normalizeDebugResult(
  raw: Record<string, unknown>,
  fallbackLanguage: string
): DebugAnalysisResult {
  const issues = normalizeIssues(raw.issues);
  const isValidSyntax =
    typeof raw.is_valid_syntax === 'boolean'
      ? raw.is_valid_syntax
      : issues.every((issue) => issue.severity !== 'Error');

  return {
    language: asString(raw.language, fallbackLanguage),
    is_valid_syntax: isValidSyntax,
    summary: asString(
      raw.summary,
      issues.length === 0
        ? 'No syntax or obvious logic errors spotted in this snippet.'
        : `Found ${issues.length} item${issues.length === 1 ? '' : 's'} worth reviewing.`
    ),
    issues,
    execution_caveat: asString(
      raw.execution_caveat,
      'Note: FIXORA performs static reasoning on your code rather than executing it in a live compiler or runtime.'
    ),
    beginner_summary: asString(
      raw.beginner_summary,
      issues.length === 0
        ? 'Clean code! No alarms going off here.'
        : 'Every bug is just a clue waiting to be solved.'
    ),
  };
}

export function normalizeFixResult(
  raw: Record<string, unknown>,
  fallbackLanguage: string,
  originalCode: string,
  mode: FixMode
): FixCodeResult {
  const modifications = Array.isArray(raw.modifications)
    ? raw.modifications
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          title: asString(item.title, 'Code Improvement'),
          line_range: asString(item.line_range, 'General'),
          explanation: asString(item.explanation, 'Improves clarity and correctness.'),
        }))
    : [];

  return {
    language: asString(raw.language, fallbackLanguage),
    mode: raw.mode === 'smart' || raw.mode === 'beginner' ? raw.mode : mode,
    original_code: originalCode,
    corrected_code: asString(raw.corrected_code, originalCode),
    modifications,
    summary: asString(
      raw.summary,
      'Updated the code to fix issues and make it easier to read.'
    ),
    logic_preserved_note: asString(
      raw.logic_preserved_note,
      'Preserves your original program intent while improving reliability.'
    ),
  };
}

export function normalizeConceptResult(
  raw: Record<string, unknown>,
  topic: string,
  language: string
): ConceptTutorResult {
  const lineByLine = Array.isArray(raw.line_by_line)
    ? raw.line_by_line
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => ({
          line_number: asPositiveIntOrNull(item.line_number) ?? idx + 1,
          code: asString(item.code, ''),
          explanation: asString(item.explanation, ''),
        }))
    : [];

  const pq =
    raw.practice_question && typeof raw.practice_question === 'object'
      ? (raw.practice_question as Record<string, unknown>)
      : {};

  return {
    topic: asString(raw.topic, topic),
    language: asString(raw.language, language),
    simple_explanation: asString(
      raw.simple_explanation,
      'Here is a straightforward explanation of this concept.'
    ),
    analogy: asString(raw.analogy, ''),
    code_example: asString(raw.code_example, ''),
    line_by_line: lineByLine,
    expected_output: asString(raw.expected_output, ''),
    recap: asString(raw.recap, ''),
    practice_question: {
      question: asString(pq.question, 'Try writing a tiny 3-line snippet using this concept!'),
      hint: asString(pq.hint, 'Start with the smallest possible example and trace each line.'),
      answer: asString(pq.answer, 'Compare your solution against the example above.'),
    },
  };
}

export function normalizeChatResult(raw: Record<string, unknown>): ChatApiResult {
  const relatedLines = Array.isArray(raw.related_lines)
    ? raw.related_lines
        .map((n) => (typeof n === 'number' && Number.isFinite(n) && n >= 1 ? Math.round(n) : null))
        .filter((n): n is number => n !== null)
    : [];

  return {
    reply: asString(raw.reply, 'Let me take another look at that with you.'),
    related_lines: relatedLines,
  };
}
