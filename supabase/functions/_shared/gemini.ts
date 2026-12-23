import { GoogleGenAI } from 'npm:@google/genai@^2.4.0';
import { HttpError } from './auth.ts';

export const EMBEDDING_MODEL = 'gemini-embedding-2';
export const CHAT_MODEL = 'gemini-helium';

export function getEmbeddingDimensions(): number {
  const raw = Number(Deno.env.get('EMBEDDING_DIMENSIONS'));
  return Number.isFinite(raw) && raw >= 256 && raw <= 2000 ? Math.floor(raw) : 1536;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new HttpError(
      'AI service is not configured. Add GEMINI_API_KEY to your Supabase Edge Function secrets.',
      503
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function mapError(err: unknown): HttpError {
  if (err instanceof HttpError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return new HttpError(
      'The AI service has temporarily reached its rate limit. Please wait a moment and try again.',
      429
    );
  }
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return new HttpError(
      'The configured Gemini API key could not be verified. Please check Edge Function secrets.',
      503
    );
  }
  if (msg.includes('AbortError') || msg.includes('timed out')) {
    return new HttpError('The AI request timed out. Please try again.', 504);
  }
  return new HttpError('Unable to reach the AI assistant right now. Please try again shortly.', 502);
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable = msg.includes('429') || msg.includes('503') || msg.includes('500');
      if (!retryable || attempt === maxAttempts - 1) throw err;
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = getGeminiClient();
  const dimensions = getEmbeddingDimensions();
  const batchSize = 16;
  const vectors: number[][] = [];

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    try {
      const response = await withRetry(() =>
        ai.models.embedContent({
          model: EMBEDDING_MODEL,
          contents: batch,
          config: { outputDimensionality: dimensions },
        })
      );
      const list = response.embeddings ?? [];
      if (list.length !== batch.length) {
        throw new Error('Embedding response count mismatch');
      }
      for (const item of list) {
        if (!item?.values || item.values.length !== dimensions) {
          throw new Error(`Expected ${dimensions}-dim embedding vector`);
        }
        vectors.push(item.values);
      }
    } catch (err) {
      throw mapError(err);
    }
  }

  return vectors;
}

export async function callGeminiInteraction(params: {
  prompt: string;
  systemInstruction: string;
  timeoutMs?: number;
}): Promise<string> {
  const ai = getGeminiClient();
  const timeoutMs = params.timeoutMs ?? 45000;

  try {
    const result = await withRetry(async () => {
      const call = ai.interactions.create({
        model: CHAT_MODEL,
        input: params.prompt,
        system_instruction: params.systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Request timed out')), timeoutMs)
      );
      return await Promise.race([call, timeout]);
    });

    const text = result.output_text?.trim();
    if (!text) {
      throw new HttpError('Empty response returned by AI assistant.', 502);
    }
    return text;
  } catch (err) {
    throw mapError(err);
  }
}
