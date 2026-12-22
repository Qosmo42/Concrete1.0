import 'server-only'
import { APICallError, generateText, NoObjectGeneratedError, Output } from 'ai'
import { getAiConfig } from '@/lib/ai/config'
import { logAi } from '@/lib/ai/diagnostics'
import { AiError, type AiErrorCode } from '@/lib/ai/errors'
import { parseTaskResponse } from '@/lib/ai/parse-task'
import { buildSystemPrompt } from '@/lib/ai/prompt'
import { createProvider, type AiProvider, type Mode } from '@/lib/ai/providers'
import { taskOutputSchema, type Board } from '@/lib/schemas/task'

// Upper bound for all providers together; must stay below the route's maxDuration.
const TOTAL_TIMEOUT_MS = 55_000
// Reasoning tokens count towards this limit, so it must be well above the size of the JSON itself.
const MAX_OUTPUT_TOKENS = 4000
const CONFIGURATION_ERRORS: AiErrorCode[] = ['NOT_CONFIGURED', 'INVALID_CREDENTIALS', 'MODEL_UNAVAILABLE']

type Request = { system: string; prompt: string }

function toAiError(error: unknown, provider: AiProvider, timedOut: boolean): AiError {
  if (error instanceof AiError) return error
  const fail = (code: AiErrorCode, message: string) => new AiError(code, message, { cause: error })
  if (timedOut) return fail('TIMEOUT', 'O modelo não respondeu dentro do prazo.')
  if (!APICallError.isInstance(error)) {
    return error instanceof TypeError ? fail('CONNECTION_ERROR', 'Não foi possível conectar ao provedor.') : fail('PROVIDER_ERROR', 'Falha inesperada na geração.')
  }

  const status = error.statusCode
  if (status === undefined) return fail('CONNECTION_ERROR', 'Não foi possível conectar ao provedor.')
  // Google reports an invalid key as HTTP 400.
  if (status === 401 || status === 403 || (status === 400 && error.responseBody?.includes('API_KEY_INVALID'))) return fail('INVALID_CREDENTIALS', 'Credenciais recusadas.')
  if (status === 402) return fail('INSUFFICIENT_CREDITS', 'Saldo insuficiente.')
  if (status === 429) return fail('RATE_LIMIT', 'Limite de uso atingido.')
  if (status === 408 || status === 504) return fail('TIMEOUT', 'O provedor excedeu o tempo limite.')
  // OpenRouter answers 404 when no endpoint supports the requested parameters.
  if (status === 400 || status === 422 || (status === 404 && provider.supportsTextMode)) return fail('UNSUPPORTED_REQUEST', 'Requisição recusada pelo modelo.')
  if (status === 404) return fail('MODEL_UNAVAILABLE', 'Modelo indisponível.')
  return fail('PROVIDER_ERROR', `O provedor respondeu com HTTP ${status}.`)
}

async function generate(provider: AiProvider, mode: Mode, request: Request, timeoutMs: number) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const startedAt = Date.now()
  let servedModel: string | undefined
  let finishReason: string | undefined
  let failure: AiError | undefined

  try {
    let text: string
    try {
      const result = await generateText({
        model: provider.createModel(mode),
        ...(mode === 'native' && { output: Output.object({ schema: taskOutputSchema }) }),
        ...request,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        // One generation per provider: a failure moves on to the next one.
        maxRetries: 0,
        abortSignal: controller.signal,
      })
      text = result.text
      finishReason = result.finishReason
      servedModel = result.response.modelId
    } catch (error) {
      // The SDK rejects fenced or wrapped JSON; parse its raw text ourselves before giving up.
      if (!NoObjectGeneratedError.isInstance(error)) throw error
      text = error.text ?? ''
      finishReason = error.finishReason
      servedModel = error.response?.modelId
    }
    return parseTaskResponse(text)
  } catch (error) {
    failure = toAiError(error, provider, controller.signal.aborted)
    throw failure
  } finally {
    clearTimeout(timer)
    const cause = failure?.cause
    logAi(failure ? 'warn' : 'info', failure ? 'Tentativa falhou' : 'Tarefa interpretada', {
      provider: provider.name,
      model: provider.model,
      servedModel,
      mode,
      durationMs: Date.now() - startedAt,
      success: !failure,
      finishReason,
      errorCategory: failure?.code,
      error: failure?.message,
      httpStatus: APICallError.isInstance(cause) ? cause.statusCode : undefined,
      validationErrors: failure?.issues.length ? failure.issues : undefined,
    })
  }
}

async function runProvider(provider: AiProvider, request: Request, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs
  try {
    return await generate(provider, 'native', request, timeoutMs)
  } catch (error) {
    const refused = error instanceof AiError && error.code === 'UNSUPPORTED_REQUEST'
    if (!refused || !provider.supportsTextMode) throw error
    return generate(provider, 'text', request, Math.max(1, deadline - Date.now()))
  }
}

/** Tries each configured provider once, in order, until one returns a valid task. */
export async function interpretTask(text: string, boards: Board[]) {
  const config = getAiConfig()
  const request = { system: buildSystemPrompt(boards), prompt: text }
  const deadline = Date.now() + TOTAL_TIMEOUT_MS
  const failures: AiError[] = []

  for (const [index, name] of config.providers.entries()) {
    try {
      const timeoutMs = Math.min(config.timeoutMs, Math.max(1, deadline - Date.now()))
      return await runProvider(createProvider(name, config), request, timeoutMs)
    } catch (error) {
      if (!(error instanceof AiError)) throw error
      failures.push(error)
      const next = config.providers[index + 1]
      if (next) logAi('warn', 'Fallback ativado', { from: name, to: next, reason: error.code })
    }
  }

  logAi('error', 'Nenhum provedor concluiu a interpretação', { providers: config.providers, errors: failures.map((failure) => failure.code) })
  // Report a configuration problem only when nothing else went wrong.
  throw failures.find((failure) => !CONFIGURATION_ERRORS.includes(failure.code)) ?? failures[0]
}
