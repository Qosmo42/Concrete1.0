export type AiErrorCode =
  | 'NOT_CONFIGURED'
  | 'INVALID_CREDENTIALS'
  | 'INSUFFICIENT_CREDITS'
  | 'RATE_LIMIT'
  | 'TIMEOUT'
  | 'MODEL_UNAVAILABLE'
  | 'UNSUPPORTED_REQUEST'
  | 'PROVIDER_ERROR'
  | 'CONNECTION_ERROR'
  | 'INVALID_RESPONSE'

export class AiError extends Error {
  readonly code: AiErrorCode
  /** Validation problems: field paths and rules, never the generated values. */
  readonly issues: string[]

  constructor(code: AiErrorCode, message: string, options: { issues?: string[]; cause?: unknown } = {}) {
    super(message, { cause: options.cause })
    this.name = 'AiError'
    this.code = code
    this.issues = options.issues ?? []
  }
}

export const aiErrorResponses: Record<AiErrorCode, { status: number; message: string }> = {
  NOT_CONFIGURED: { status: 503, message: 'A inteligência artificial ainda não foi configurada.' },
  INVALID_CREDENTIALS: { status: 503, message: 'As credenciais da IA são inválidas ou não têm permissão. Revise a configuração do servidor.' },
  INSUFFICIENT_CREDITS: { status: 502, message: 'A IA não está disponível para esta conta no momento. Continue manualmente.' },
  RATE_LIMIT: { status: 429, message: 'O limite de uso da IA foi atingido. Tente novamente mais tarde ou continue manualmente.' },
  TIMEOUT: { status: 504, message: 'A IA demorou demais para responder. Tente novamente ou continue manualmente.' },
  MODEL_UNAVAILABLE: { status: 503, message: 'A IA está indisponível no momento. Tente novamente mais tarde ou continue manualmente.' },
  UNSUPPORTED_REQUEST: { status: 502, message: 'A IA recusou a solicitação. Tente novamente ou continue manualmente.' },
  PROVIDER_ERROR: { status: 502, message: 'A IA falhou ao processar a solicitação. Tente novamente ou continue manualmente.' },
  CONNECTION_ERROR: { status: 502, message: 'Não foi possível conectar à IA. Verifique a conexão do servidor e tente novamente.' },
  INVALID_RESPONSE: { status: 502, message: 'A IA retornou uma resposta inválida. Tente gerar novamente ou continue manualmente.' },
}
