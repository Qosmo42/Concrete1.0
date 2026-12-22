import 'server-only'

export const providerNames = ['google', 'openrouter'] as const
export type ProviderName = (typeof providerNames)[number]

export type AiConfig = {
  /** Providers in the order they are tried, without repetition. */
  providers: ProviderName[]
  /** Time limit for each provider. */
  timeoutMs: number
  googleModel: string
}

export const FREE_ROUTER = 'openrouter/free'
const DEFAULT_GOOGLE_MODEL = 'gemini-3.5-flash-lite'
const DEFAULT_TIMEOUT_MS = 30_000
const MIN_TIMEOUT_MS = 1_000
// Leaves time for the fallback within the total limit enforced by interpretTask.
const MAX_TIMEOUT_MS = 45_000

let cached: { key: string; config: AiConfig } | undefined

function read(name: string) {
  return (process.env[name] ?? '').trim()
}

function readProvider(name: string, fallback: ProviderName, problems: string[]): ProviderName {
  const value = read(name).toLowerCase()
  if (!value) return fallback
  const provider = providerNames.find((entry) => entry === value)
  if (!provider) problems.push(`${name} deve ser ${providerNames.join(' ou ')}; usando ${fallback}.`)
  return provider ?? fallback
}

function readTimeout(problems: string[]) {
  const value = read('AI_TIMEOUT_MS')
  if (!value) return DEFAULT_TIMEOUT_MS
  const timeout = Number(value)
  if (Number.isInteger(timeout) && timeout >= MIN_TIMEOUT_MS && timeout <= MAX_TIMEOUT_MS) return timeout
  problems.push(`AI_TIMEOUT_MS deve ser um inteiro entre ${MIN_TIMEOUT_MS} e ${MAX_TIMEOUT_MS}; usando ${DEFAULT_TIMEOUT_MS}.`)
  return DEFAULT_TIMEOUT_MS
}

function readFallbackEnabled(problems: string[]) {
  const value = read('AI_FALLBACK_ENABLED').toLowerCase()
  if (value && value !== 'true' && value !== 'false') problems.push('AI_FALLBACK_ENABLED deve ser true ou false; usando true.')
  return value !== 'false'
}

/** Reads the AI environment. Invalid options are logged and replaced by safe defaults. */
export function getAiConfig(): AiConfig {
  const key = ['AI_PRIMARY_PROVIDER', 'AI_FALLBACK_PROVIDER', 'AI_FALLBACK_ENABLED', 'AI_TIMEOUT_MS', 'GOOGLE_GENERATIVE_AI_MODEL', 'OPENROUTER_MODEL'].map(read).join('\u0000')
  if (cached?.key === key) return cached.config

  const problems: string[] = []
  const primary = readProvider('AI_PRIMARY_PROVIDER', 'google', problems)
  const fallback = readProvider('AI_FALLBACK_PROVIDER', 'openrouter', problems)
  const fallbackEnabled = readFallbackEnabled(problems)
  if (fallbackEnabled && primary === fallback) problems.push('AI_PRIMARY_PROVIDER e AI_FALLBACK_PROVIDER são iguais; não haverá fallback.')

  const openRouterModel = read('OPENROUTER_MODEL')
  if (openRouterModel && openRouterModel !== FREE_ROUTER) problems.push(`OPENROUTER_MODEL aceita somente ${FREE_ROUTER}, para evitar custos; o valor configurado foi ignorado.`)

  const config: AiConfig = {
    providers: fallbackEnabled && primary !== fallback ? [primary, fallback] : [primary],
    timeoutMs: readTimeout(problems),
    googleModel: read('GOOGLE_GENERATIVE_AI_MODEL') || DEFAULT_GOOGLE_MODEL,
  }
  if (problems.length) console.warn(`[ai] Configuração de IA com problemas:\n- ${problems.join('\n- ')}`)

  cached = { key, config }
  return config
}
