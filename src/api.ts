export type Message = {
  role: 'user' | 'assistant'
  content: string
  id: string
  createdAt: number
  usedDataConnector?: boolean
}

export type Health = {
  status: string
  gemini_configured: boolean
  magnitude_configured: boolean
}

export type ResponseLanguage = 'auto' | 'en' | 'te'
export type ReplyMode = 'auto' | 'fast' | 'detailed'

export async function getHealth(): Promise<Health> {
  const response = await fetch('/api/health')
  if (!response.ok) throw new Error('API unavailable')
  return response.json() as Promise<Health>
}

export async function testDataConnection(): Promise<void> {
  const response = await fetch('/api/data/connection/test', { method: 'POST' })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: string } | null
    throw new Error(body?.detail ?? `Connection test failed (${response.status})`)
  }
}

export async function sendChat(
  messages: Message[],
  responseLanguage: ResponseLanguage = 'auto',
  replyMode: ReplyMode = 'auto',
): Promise<{ reply: string; used_data_connector: boolean }> {
  const recentMessages = messages.slice(-40)
  const lastMessageIndex = recentMessages.length - 1
  const instructions = [
    responseLanguage === 'en' ? 'Respond in English.' : responseLanguage === 'te' ? 'Respond in Telugu.' : '',
    replyMode === 'fast' ? 'Be concise and answer directly.' : '',
    replyMode === 'detailed' ? 'Give a detailed, well-organized explanation.' : '',
  ].filter(Boolean).join(' ')
  let response: Response
  try {
    response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: recentMessages.map(({ role, content }, index) => ({
          role,
          content: index === lastMessageIndex && instructions
            ? `${instructions}\n\n${content}`
            : content,
        })),
      }),
    })
  } catch {
    throw new Error('I can’t reach the chat service right now. Check your connection and try again.')
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: string } | null
    if (response.status === 503 && body?.detail?.toLowerCase().includes('not configured')) {
      throw new Error('The chat service is not configured yet. Please contact your college support team.')
    }
    if (response.status === 429 || response.status >= 500) {
      throw new Error('Sorry, I couldn’t get an answer right now. Please try again in a moment.')
    }
    throw new Error(body?.detail ?? `Request failed (${response.status})`)
  }

  return response.json() as Promise<{ reply: string; used_data_connector: boolean }>
}
