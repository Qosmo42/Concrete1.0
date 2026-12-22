import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'bun:test'
import { NextRequest } from 'next/server'
import { POST as createCard } from '@/app/api/trello/cards/route'
import { POST as interpret } from '@/app/api/ai/interpret/route'
import { getAuthConfig } from '@/lib/auth/config'
import { createSessionToken, SESSION_COOKIE } from '@/lib/auth/session'

// The network is fully stubbed: no test reaches Google, OpenRouter or Trello.
const ORIGIN = 'http://localhost:3000'
const TASK_TEXT = 'Corrigir a busca do site, texto-confidencial'
const env: Record<string, string> = {
  AI_PRIMARY_PROVIDER: 'google', AI_FALLBACK_PROVIDER: 'openrouter', AI_FALLBACK_ENABLED: 'true', AI_TIMEOUT_MS: '1000',
  GOOGLE_GENERATIVE_AI_API_KEY: 'google-test-key', GOOGLE_GENERATIVE_AI_MODEL: 'gemini-3.5-flash-lite',
  OPENROUTER_API_KEY: 'openrouter-test-key', OPENROUTER_MODEL: 'openrouter/free',
  TRELLO_API_KEY: 'trello-test-key', TRELLO_API_TOKEN: 'trello-test-token', TRELLO_WORKSPACE_ID: 'workspace',
  ADMIN_1_EMAIL: 'a@example.test', ADMIN_1_PASSWORD_HASH: `$2b$12$${'a'.repeat(53)}`,
  ADMIN_2_EMAIL: 'b@example.test', ADMIN_2_PASSWORD_HASH: `$2b$12$${'b'.repeat(53)}`,
  AI_BOARD_HINTS: 'Produto: dica-de-teste.',
  SESSION_SECRET: 'test-session-secret-with-32-characters',
}
const validTask = {
  title: 'Corrigir a busca', description: 'A busca trava no celular.', boardName: 'Produto', listName: 'A fazer', type: 'Bug',
  priority: 'Urgent', labels: ['Erro', 'Inexistente'], checklist: ['Reproduzir'], dueDate: '2027-01-15',
}

type AiCall = { provider: 'google' | 'openrouter'; url: string; body: Record<string, any> }
type Reply = () => Response | Promise<Response>

const original = { env: { ...process.env }, fetch: globalThis.fetch, info: console.info, warn: console.warn, error: console.error }
let calls: AiCall[]
let trelloWrites: string[]
let logs: string[]
let trelloStatus: number
let replies: { google: Reply[]; openrouter: Reply[] }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const gemini = (value: unknown): Reply => () => json({
  candidates: [{ content: { role: 'model', parts: [{ text: typeof value === 'string' ? value : JSON.stringify(value) }] }, finishReason: 'STOP' }],
  usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
})
const openRouter = (value: unknown): Reply => () => json({
  id: 'gen', created: 1, model: 'some/model:free',
  choices: [{ index: 0, message: { role: 'assistant', content: typeof value === 'string' ? value : JSON.stringify(value) }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
})
const failure = (status: number, message = 'detalhe-interno'): Reply => () => json({ error: { code: status, message, status: 'ERROR' } }, status)

beforeEach(() => {
  Object.assign(process.env, env)
  calls = []; trelloWrites = []; logs = []; trelloStatus = 200
  replies = { google: [], openrouter: [] }
  for (const level of ['info', 'warn', 'error'] as const) console[level] = (...args: unknown[]) => { logs.push(args.join(' ')) }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input)
    if (url.hostname === 'api.trello.com') {
      if (trelloStatus !== 200) return json({}, trelloStatus)
      if (init?.method === 'POST') { trelloWrites.push(url.pathname); return json({ id: 'card-1', url: 'https://trello.com/c/1' }) }
      if (url.pathname.endsWith('/boards')) return json([{ id: 'board-1', name: 'Produto', url: 'https://trello.com/b/1', closed: false }])
      if (url.pathname.endsWith('/lists')) return json([{ id: 'list-1', name: 'A fazer', closed: false }])
      return json([{ id: 'label-1', name: 'Erro', color: 'red' }])
    }
    const provider = url.hostname === 'openrouter.ai' ? 'openrouter' : url.hostname === 'generativelanguage.googleapis.com' ? 'google' : undefined
    assert.ok(provider, `unexpected request to ${url.hostname}`)
    calls.push({ provider, url: url.href, body: JSON.parse(String(init?.body)) })
    const reply = replies[provider].shift()
    assert.ok(reply, `unexpected extra call to ${provider}`)
    if (reply === hang) return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)))
    return reply()
  }) as typeof fetch
})

afterEach(() => {
  for (const name of Object.keys(env)) {
    if (original.env[name] === undefined) delete process.env[name]
    else process.env[name] = original.env[name]
  }
  globalThis.fetch = original.fetch
  console.info = original.info; console.warn = original.warn; console.error = original.error
})

const hang: Reply = () => { throw new Error('handled by the fetch stub') }
const networkError: Reply = () => { throw new TypeError('fetch failed') }

async function request(path: string, body: unknown, { authenticated = true, headers = {} as Record<string, string> } = {}) {
  const config = getAuthConfig()
  assert.ok(config)
  const cookie = authenticated ? { Cookie: `${SESSION_COOKIE}=${await createSessionToken(config.admins[0], config)}` } : undefined
  return new NextRequest(`${ORIGIN}${path}`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...cookie, ...headers }, body: JSON.stringify(body) })
}

async function run(text = TASK_TEXT, options?: Parameters<typeof request>[2]) {
  const response = await interpret(await request('/api/ai/interpret', { text }, options))
  return { status: response.status, body: await response.json() }
}

const providers = () => calls.map((call) => call.provider)

test('Gemini gera uma tarefa válida sem acionar o OpenRouter', async () => {
  replies.google = [gemini(validTask)]
  const { status, body } = await run()
  assert.equal(status, 200)
  // Trello IDs come from Trello, and labels missing from the board are dropped.
  assert.deepEqual(body, { task: { ...validTask, boardId: 'board-1', listId: 'list-1', labels: ['Erro'] } })
  assert.deepEqual(providers(), ['google'])
  assert.match(calls[0].url, /models\/gemini-3\.5-flash-lite:generateContent/)
  assert.equal(calls[0].body.generationConfig.responseMimeType, 'application/json')
  assert.ok(calls[0].body.generationConfig.responseSchema ?? calls[0].body.generationConfig.responseJsonSchema)
})

test('aceita JSON do Gemini dentro de bloco Markdown', async () => {
  replies.google = [gemini(`Segue:\n\`\`\`json\n${JSON.stringify(validTask)}\n\`\`\``)]
  assert.equal((await run()).status, 200)
  assert.deepEqual(providers(), ['google'])
})

const fallbackCases: [string, Reply, string][] = [
  ['JSON malformado', gemini('{"title": "incompleto'), 'INVALID_RESPONSE'],
  ['dados que violam o Zod', gemini({ ...validTask, priority: 'Altíssima', dueDate: '15/01/2027' }), 'INVALID_RESPONSE'],
  ['resposta vazia', gemini(''), 'INVALID_RESPONSE'],
  ['cota esgotada', failure(429), 'RATE_LIMIT'],
  ['timeout', hang, 'TIMEOUT'],
  ['indisponibilidade', failure(503), 'PROVIDER_ERROR'],
  ['erro de rede', networkError, 'CONNECTION_ERROR'],
  ['chave inválida (HTTP 400)', () => json({ error: { code: 400, message: 'API key not valid.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } }, 400), 'INVALID_CREDENTIALS'],
  ['modelo inexistente', failure(404), 'MODEL_UNAVAILABLE'],
]
for (const [name, reply, category] of fallbackCases) {
  test(`fallback para o OpenRouter: ${name}`, async () => {
    replies.google = [reply]
    replies.openrouter = [openRouter(validTask)]
    const { status, body } = await run()
    assert.equal(status, 200)
    assert.equal(body.task.boardId, 'board-1')
    assert.deepEqual(providers(), ['google', 'openrouter'])
    assert.ok(logs.some((line) => line.includes('Fallback ativado') && line.includes(`"reason":"${category}"`)), logs.join('\n'))
  })
}

test('chave do Gemini ausente aciona o fallback sem chamar o Google', async () => {
  process.env.GOOGLE_GENERATIVE_AI_API_KEY = ''
  replies.openrouter = [openRouter(validTask)]
  assert.equal((await run()).status, 200)
  assert.deepEqual(providers(), ['openrouter'])
})

test('os dois provedores recebem o mesmo prompt e o OpenRouter nunca usa rota paga', async () => {
  process.env.OPENROUTER_MODEL = 'openai/gpt-5'
  replies.google = [failure(500)]
  replies.openrouter = [openRouter(validTask)]
  await run()
  const [google, router] = calls.map((call) => call.body)
  assert.equal(google.systemInstruction.parts[0].text, router.messages[0].content)
  assert.equal(google.contents[0].parts[0].text, router.messages[1].content)
  assert.match(router.messages[0].content, /Produto: dica-de-teste\./)
  assert.equal(router.model, 'openrouter/free')
  assert.deepEqual(router.provider, { require_parameters: true, max_price: { prompt: 0, completion: 0 } })
})

test('OpenRouter sem structured output nativo usa extração de JSON', async () => {
  replies.google = [failure(429)]
  replies.openrouter = [failure(404, 'No endpoints found'), openRouter(`\`\`\`json\n${JSON.stringify(validTask)}\n\`\`\``)]
  assert.equal((await run()).status, 200)
  assert.equal(calls[2].body.response_format, undefined)
  assert.deepEqual(calls[2].body.provider, { max_price: { prompt: 0, completion: 0 } })
})

test('erro do OpenRouter informado com HTTP 200 é reconhecido', async () => {
  replies.google = [failure(503)]
  replies.openrouter = [() => json({ error: { code: 429, message: 'detalhe-interno' } })]
  assert.equal((await run()).status, 502)
  assert.ok(logs.some((line) => line.includes('"errors":["PROVIDER_ERROR","RATE_LIMIT"]')))
})

test('os dois provedores falham: uma chamada para cada e erro sem detalhes internos', async () => {
  replies.google = [failure(429)]
  replies.openrouter = [openRouter({ title: 'incompleta' })]
  const { status, body } = await run()
  assert.equal(status, 429)
  assert.deepEqual(Object.keys(body), ['error'])
  assert.match(body.error, /continue manualmente/)
  assert.doesNotMatch(body.error, /detalhe-interno|gemini|google|openrouter/i)
  assert.deepEqual(providers(), ['google', 'openrouter'])
})

test('timeout nos dois provedores tem duração limitada', async () => {
  replies.google = [hang]; replies.openrouter = [hang]
  const startedAt = Date.now()
  assert.equal((await run()).status, 504)
  assert.ok(Date.now() - startedAt < 3000)
})

test('fallback desativado não chama o OpenRouter', async () => {
  process.env.AI_FALLBACK_ENABLED = 'false'
  replies.google = [failure(429)]
  assert.equal((await run()).status, 429)
  assert.deepEqual(providers(), ['google'])
})

test('a ordem dos provedores é configurável', async () => {
  process.env.AI_PRIMARY_PROVIDER = 'openrouter'; process.env.AI_FALLBACK_PROVIDER = 'google'
  replies.openrouter = [failure(429)]; replies.google = [gemini(validTask)]
  assert.equal((await run()).status, 200)
  assert.deepEqual(providers(), ['openrouter', 'google'])
})

test('entrada inválida, falta de sessão e erro do Trello não chamam a IA', async () => {
  assert.equal((await run('   ')).status, 400)
  assert.equal((await run('x'.repeat(5001))).status, 400)
  assert.equal((await run(TASK_TEXT, { authenticated: false })).status, 401)
  trelloStatus = 429
  assert.equal((await run()).status, 502)
  assert.deepEqual(calls, [])
})

test('os logs trazem os metadados, mas nunca segredos ou conteúdo', async () => {
  replies.google = [gemini({ ...validTask, description: 'conteudo-gerado', type: 'valor-gerado' })]
  replies.openrouter = [failure(401, `chave ${env.OPENROUTER_API_KEY} detalhe-interno`)]
  await run()
  const output = logs.join('\n')
  for (const expected of ['"provider":"google"', '"model":"gemini-3.5-flash-lite"', '"durationMs":', '"success":false', '"errorCategory":"INVALID_CREDENTIALS"', '"validationErrors":["type:']) assert.ok(output.includes(expected), `${expected}\n${output}`)
  for (const forbidden of [env.GOOGLE_GENERATIVE_AI_API_KEY, env.OPENROUTER_API_KEY, 'texto-confidencial', 'conteudo-gerado', 'valor-gerado', 'detalhe-interno']) assert.ok(!output.includes(forbidden), forbidden)
})

test('a criação manual do card funciona sem nenhuma IA', async () => {
  const draft = { title: 'Tarefa manual', description: '', boardId: 'board-1', listId: 'list-1', type: 'Administrative', priority: 'Medium', labelIds: [], checklist: [], dueDate: null }
  const response = await createCard(await request('/api/trello/cards', draft, { headers: { 'Idempotency-Key': crypto.randomUUID() } }))
  assert.equal(response.status, 200)
  assert.deepEqual(trelloWrites, ['/1/cards'])
  assert.deepEqual(calls, [])
})
