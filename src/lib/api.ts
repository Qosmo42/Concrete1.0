import type { DrftModelId } from '../types';

export interface ChatApiMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatApiResult {
  ok: boolean;
  reply?: string;
  model?: string;
  error?: string;
}

export async function sendChatToServer(
  messages: ChatApiMessage[],
  model: DrftModelId
): Promise<ChatApiResult> {
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: messages.slice(-20),
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      reply?: string;
      model?: string;
      error?: string;
    };

    if (!res.ok || !data.reply) {
      return {
        ok: false,
        error: data.error || 'Server busy, try again in a minute.',
      };
    }

    return {
      ok: true,
      reply: data.reply,
      model: data.model,
    };
  } catch {
    return {
      ok: false,
      error: 'Could not reach server. Check your internet connection and try again.',
    };
  }
}
