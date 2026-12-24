import type {
  ChatApiResult,
  CodeAnalysisResult,
  ConceptTutorResult,
  DebugAnalysisResult,
  FixCodeResult,
  FixMode,
  SupportedLanguage,
} from '../shared/types.ts';

async function postJson<T>(url: string, payload: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const contentType = response.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : { error: await response.text() };

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed with status ${response.status}`;
    throw new Error(message);
  }

  return data as T;
}

export function requestExplainCode(
  code: string,
  language: SupportedLanguage
): Promise<CodeAnalysisResult> {
  return postJson<CodeAnalysisResult>('/api/explain', { code, language });
}

export function requestDebugCode(
  code: string,
  language: SupportedLanguage
): Promise<DebugAnalysisResult> {
  return postJson<DebugAnalysisResult>('/api/debug', { code, language });
}

export function requestFixCode(
  code: string,
  language: SupportedLanguage,
  mode: FixMode
): Promise<FixCodeResult> {
  return postJson<FixCodeResult>('/api/fix', { code, language, mode });
}

export function requestConceptExplanation(
  topic: string,
  language: SupportedLanguage,
  codeContext?: string
): Promise<ConceptTutorResult> {
  return postJson<ConceptTutorResult>('/api/concept', {
    topic,
    language,
    codeContext,
  });
}

export function requestMentorChat(
  code: string,
  language: SupportedLanguage,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  question: string
): Promise<ChatApiResult> {
  return postJson<ChatApiResult>('/api/chat', {
    code,
    language,
    messages,
    question,
  });
}
