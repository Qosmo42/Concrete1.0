import 'server-only'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import type { LanguageModel } from 'ai'
import { FREE_ROUTER, type AiConfig, type ProviderName } from '@/lib/ai/config'
import { AiError } from '@/lib/ai/errors'

/** `native` uses the provider's structured output; `text` relies on the prompt alone. */
export type Mode = 'native' | 'text'

export type AiProvider = {
  name: ProviderName
  model: string
  /**
   * Whether a request refused for lacking native structured output can be sent
   * again as plain text. The refusal happens before anything is generated.
   */
  supportsTextMode: boolean
  createModel: (mode: Mode) => LanguageModel
}

function requireKey(name: string) {
  const key = process.env[name]?.trim()
  if (!key) throw new AiError('NOT_CONFIGURED', `${name} não definida.`)
  return key
}

/**
 * Adds the OpenRouter-only parameters the OpenAI provider cannot express, and
 * surfaces upstream errors that OpenRouter reports with an HTTP 200.
 */
function openRouterFetch(mode: Mode): typeof fetch {
  const send = async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.stringify({
      ...JSON.parse(String(init?.body)),
      // Reasoning can use up the whole output budget before any JSON is written.
      reasoning: mode === 'native' ? { enabled: false } : { effort: 'low' },
      provider: {
        // Only route to models that really support structured output.
        ...(mode === 'native' && { require_parameters: true }),
        // OpenRouter refuses the request instead of routing it to a paid endpoint.
        max_price: { prompt: 0, completion: 0 },
      },
    })
    const response = await fetch(input, { ...init, body })
    const text = await response.text()
    let status = response.status
    if (response.ok) {
      try {
        const data = JSON.parse(text)
        const error = data.error ?? data.choices?.[0]?.error
        if (error) status = error.code >= 400 && error.code <= 599 ? Number(error.code) : 502
      } catch { /* The SDK reports malformed bodies. */ }
    }
    const headers = new Headers(response.headers)
    headers.delete('content-encoding')
    headers.delete('content-length')
    return new Response(text, { status, headers })
  }
  return send as typeof fetch
}

export function createProvider(name: ProviderName, config: AiConfig): AiProvider {
  switch (name) {
    case 'google':
      return {
        name,
        model: config.googleModel,
        supportsTextMode: false,
        createModel: () => createGoogleGenerativeAI({ apiKey: requireKey('GOOGLE_GENERATIVE_AI_API_KEY') })(config.googleModel),
      }
    case 'openrouter':
      return {
        name,
        model: FREE_ROUTER,
        supportsTextMode: true,
        // Chat Completions: the provider's default is the Responses API, which is only in beta at OpenRouter.
        createModel: (mode) => createOpenAI({ baseURL: 'https://openrouter.ai/api/v1', apiKey: requireKey('OPENROUTER_API_KEY'), name, fetch: openRouterFetch(mode) }).chat(FREE_ROUTER),
      }
  }
}
