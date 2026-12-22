/**
 * dsh-compaction-tuning — host half.
 *
 * Per-session control over context compaction, configured from a settings page:
 *
 *   - the automatic threshold, as a fraction of the routed model's context
 *     window (the harness default is 0.8, and it only honours a provider/model
 *     policy, so there is no per-session entry point);
 *   - the summary instruction handed to the model, replacing the shipped
 *     constant for that one session;
 *   - an on/off switch for automatic pressure compaction;
 *   - a "compact now" action that runs the same path as `/compact` on demand.
 *
 * Two harness seams carry the session identity, so nothing here touches the
 * installation:
 *
 *   `ctx.tokenMeter.measure(session, requestHeader)` — the automatic pressure
 *   path is the only caller that passes a header, and it decides with
 *   `measurement.totalTokens < thresholdTokens`. Reporting a scaled total makes
 *   that same comparison fire earlier. Headerless calls (manual compaction,
 *   overflow recovery, the ACP usage report) are returned untouched.
 *
 *   `llm/stream` (waterfall) — a compaction summary request is
 *   `purpose: 'compaction'` with `sessionId` set, and its final user message is
 *   the instruction. Replacing that one message keeps the replayed conversation
 *   prefix, and therefore the provider's KV cache, intact.
 *
 * Settings live in `$DSH_HOME/compaction-tuning.json`, read once at activation
 * and written on every change, so no request pays a disk read.
 *
 * Routes, all under BASE:
 *   GET  BASE/state     -> settings, baseline, session list, live pressure
 *   POST BASE/session   -> { sessionId, auto?, thresholdRatio?, instruction? }
 *   POST BASE/reset     -> { sessionId } or { all: true }
 *   POST BASE/compact   -> { sessionId } runs compactNow on an idle agent
 */
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const BASE = '/api/compaction-tuning'
const STATE_VERSION = 1

/** Marks the patched meter method so teardown can tell whether the seam is still ours. */
const SEAM = Symbol.for('dsh-compaction-tuning.seam')

/** The harness default (`compaction-basic` thresholdRatio). */
const DEFAULT_BASELINE_RATIO = 0.8

/** Shipped summary instruction, mirrored so the page can show what it replaces. */
const DEFAULT_INSTRUCTION = [
  'You are performing a CONTEXT CHECKPOINT COMPACTION. Create a handoff summary for another LLM that will resume the task.',
  '',
  'Include:',
  '- Current progress and key decisions made',
  '- Important context, constraints, or user preferences',
  '- What remains to be done (clear next steps)',
  '- Any critical data, examples, or references needed to continue',
  '',
  'Be concise, structured, and focused on helping the next LLM seamlessly continue the work.',
  '',
  '- Output only the checkpoint text: do not call any tool.',
  '- If the conversation contains an earlier <compacted-summary> block, preserve facts that are still true and merge newer information into this summary instead of copying it forward.',
  '',
].join('\n')

/** Framing the harness applies to a landed checkpoint; mirrored for the gentle path. */
const SUMMARY_OPEN = '<compacted-summary>'
const SUMMARY_CLOSE = '</compacted-summary>'
const CHECKPOINT_PREAMBLE = 'This is an automatically generated checkpoint condensing an earlier span of the conversation to free up context. Treat the captured context as established background and build on it without restating it. Continue the task directly from the messages that follow, without acknowledging this checkpoint.'

/** Request-time cleaning: only tool results and assistant reasoning are touched. */
const CLEAN_THRESHOLD_CHARS = 8192
const CLEAN_HEAD_CHARS = 4096
const CLEAN_TAIL_CHARS = 1024
const CLEAN_MARKER = '\n\n[... tool result middle cleaned for context ...]\n\n'

/** Threshold bounds the page may set. */
const MIN_RATIO = 0.05
const MAX_RATIO = 0.95

/** How many sessions the page lists at most. */
const SESSION_LIMIT = 300

/** Longest custom instruction accepted, in characters. */
const INSTRUCTION_LIMIT = 20_000

function dshHome() {
  return process.env.DSH_HOME || join(homedir(), '.dsh')
}

function statePath() {
  return join(dshHome(), 'compaction-tuning.json')
}

/**
 * Coerce one stored entry into the shape the seams read.
 *
 * `undefined` and `null` mean "not set" and are dropped, so an entry holding
 * only defaults normalizes away instead of claiming a customization.
 */
function normalizeEntry(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const entry = {}
  // `auto: true` is the harness default, so it is not worth storing; only the
  // explicit opt-out survives.
  if (raw.auto === false) entry.auto = false
  if (typeof raw.thresholdRatio === 'number' && Number.isFinite(raw.thresholdRatio)) {
    const ratio = Math.min(MAX_RATIO, Math.max(MIN_RATIO, raw.thresholdRatio))
    entry.thresholdRatio = Math.round(ratio * 1000) / 1000
  }
  if (raw.clean === true) entry.clean = true
  if (typeof raw.instruction === 'string') {
    const text = raw.instruction.trim()
    if (text.length > 0) entry.instruction = text.slice(0, INSTRUCTION_LIMIT)
  }
  return Object.keys(entry).length > 0 ? entry : undefined
}

/**
 * Merge one posted patch over the stored entry.
 *
 * An explicit `null` (or an empty `instruction`) clears that field rather than
 * being ignored, which is what lets the page return one setting to the system
 * default without discarding the others.
 */
function mergeEntry(previous, patch) {
  const next = { ...previous }
  if ('auto' in patch) {
    if (patch.auto === true) delete next.auto
    else if (patch.auto === false) next.auto = false
  }
  if ('thresholdRatio' in patch) {
    if (patch.thresholdRatio === null) delete next.thresholdRatio
    else if (typeof patch.thresholdRatio === 'number') next.thresholdRatio = patch.thresholdRatio
  }
  if ('clean' in patch) {
    if (patch.clean === true) next.clean = true
    else delete next.clean
  }
  if ('instruction' in patch) {
    if (patch.instruction === null) delete next.instruction
    else if (typeof patch.instruction === 'string') next.instruction = patch.instruction
  }
  return normalizeEntry(next)
}

function loadState() {
  const state = { version: STATE_VERSION, baselineRatio: DEFAULT_BASELINE_RATIO, sessions: {} }
  let stored
  try {
    stored = JSON.parse(readFileSync(statePath(), 'utf8'))
  } catch {
    return state
  }
  if (stored === null || typeof stored !== 'object') return state
  if (typeof stored.baselineRatio === 'number' && stored.baselineRatio > 0 && stored.baselineRatio <= 1) {
    state.baselineRatio = stored.baselineRatio
  }
  const sessions = stored.sessions
  if (sessions !== null && typeof sessions === 'object' && !Array.isArray(sessions)) {
    for (const [sessionId, raw] of Object.entries(sessions)) {
      if (typeof sessionId !== 'string' || sessionId.length === 0) continue
      const entry = normalizeEntry(raw)
      if (entry !== undefined) state.sessions[sessionId] = entry
    }
  }
  return state
}

/** Write the whole file atomically; returns the failure instead of throwing. */
function saveState(state) {
  const file = statePath()
  try {
    mkdirSync(dirname(file), { recursive: true })
    const tmp = `${file}.${process.pid}.tmp`
    writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
    renameSync(tmp, file)
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error))
  }
  return undefined
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

async function readBody(req, limit = 128 * 1024) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new Error('request body too large')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('request body must be a JSON object')
  }
  return parsed
}

function textOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Resolve the compaction engine that actually serves one agent.
 *
 * With per-session presets the engine is mounted inside an isolated subtree,
 * so neither `agent.ctx.get('compaction')` nor the root lookup is guaranteed
 * to see it. The Cordis reflect store holds every implementation, isolated or
 * not; prefer the one whose context is an ancestor of the agent's context.
 */
export function findCompaction(ctx, agent) {
  const usable = (value) => value !== undefined && value !== null
    && typeof value.summarize === 'function'
  const direct = agent?.ctx?.get?.('compaction') ?? ctx.get?.('compaction')
  if (usable(direct)) return direct

  const store = ctx.reflect?.store
  if (store === undefined) return undefined
  const impls = []
  for (const key of Object.getOwnPropertySymbols(store)) {
    const impl = store[key]
    if (impl?.name === 'compaction' && usable(impl.value)) impls.push(impl)
  }
  if (impls.length === 0) return undefined
  let cursor = agent?.ctx
  while (cursor !== undefined && cursor !== null) {
    const match = impls.find(impl => impl.ctx === cursor)
    if (match !== undefined) return match.value
    cursor = Object.getPrototypeOf(cursor)
  }
  return impls[0].value
}

/** Tool-pairing balance at every surface cut, in the harness's own fold order. */
function cutBalances(session, nodes) {
  const cuts = [true]
  let inProgress = 0
  for (const seq of nodes) {
    const event = session.eventAt(seq)
    if (event === undefined) throw new Error(`surface seq ${seq} has no session event`)
    if (event.type === 'assistant/message') {
      const content = event.data?.message?.content ?? []
      inProgress += content.filter(block => block?.type === 'tool-call').length
    } else if (event.type === 'tool/result') {
      inProgress -= 1
    }
    if (inProgress < 0) throw new Error(`tool/result at surface seq ${seq} has no matching tool-call`)
    cuts.push(inProgress === 0)
  }
  return cuts
}

/**
 * Trim one tool result's text blocks by Unicode code point, preserving block
 * order and every non-text block. Returns null when nothing needs trimming.
 */
function cleanToolContent(blocks) {
  if (!Array.isArray(blocks)) return null
  let total = 0
  for (const block of blocks) {
    if (block?.type === 'text' && typeof block.text === 'string') total += Array.from(block.text).length
  }
  if (total <= CLEAN_THRESHOLD_CHARS) return null

  const emitted = CLEAN_HEAD_CHARS + Array.from(CLEAN_MARKER).length + CLEAN_TAIL_CHARS
  if (emitted >= total) return null
  let consumed = 0
  let markerInserted = false
  let changed = false
  const next = []
  for (const block of blocks) {
    if (block?.type !== 'text' || typeof block.text !== 'string') {
      next.push(block)
      continue
    }
    const points = Array.from(block.text)
    const start = consumed
    const end = start + points.length
    const headEnd = Math.min(points.length, Math.max(0, CLEAN_HEAD_CHARS - start))
    const tailStart = Math.min(points.length, Math.max(0, total - CLEAN_TAIL_CHARS - start))
    const intersects = start < total - CLEAN_TAIL_CHARS && end > CLEAN_HEAD_CHARS
    const marker = intersects && !markerInserted ? CLEAN_MARKER : ''
    if (marker.length > 0) markerInserted = true
    const text = points.slice(0, headEnd).join('') + marker + points.slice(tailStart).join('')
    if (text !== block.text) changed = true
    if (text.length > 0) next.push({ ...block, text })
    consumed = end
  }
  return changed && markerInserted ? next : null
}

/**
 * Clean the model-facing request without touching the durable session.
 *
 * Assistant reasoning is internal scratch space and tool results are usually
 * the largest blocks in a coding transcript; both are safe to omit from a
 * request because the session keeps the originals. User and system messages
 * are never modified, and so-called auxiliary requests (summarization, title
 * generation, and similar `purpose` calls) are left alone.
 */
export function cleanRequestMessages(messages) {
  if (!Array.isArray(messages)) return messages
  let changed = false
  const next = messages.map((message) => {
    if (message === null || typeof message !== 'object' || !Array.isArray(message.content)) return message
    if (message.role === 'assistant') {
      const content = message.content.filter(block => block?.type !== 'reasoning')
      if (content.length === message.content.length) return message
      changed = true
      return { ...message, content }
    }
    if (message.role === 'tool') {
      const content = cleanToolContent(message.content)
      if (content === null) return message
      changed = true
      return { ...message, content }
    }
    return message
  })
  return changed ? next : messages
}

/**
 * Reprice surface nodes at their cleaned cost without changing the request
 * total. The harness uses `totalTokens` to decide WHEN to compact and node
 * `tokens` to decide HOW MUCH recent history to keep; changing only the latter
 * leaves the trigger at its original position while the same retain budget
 * covers more messages.
 */
function cleanedNodePrices(session, measurement, meter, cache) {
  if (!Array.isArray(measurement?.nodes) || typeof session?.eventAt !== 'function') return measurement
  const generation = session.surface?.replaceGeneration
  let state = cache.get(session)
  if (state === undefined || state.generation !== generation) {
    state = { generation, ratios: new Map() }
    cache.set(session, state)
  }
  let changed = false
  const nodes = measurement.nodes.map((node) => {
    let ratio = state.ratios.get(node?.seq)
    if (ratio === undefined) {
      ratio = 1
      const event = session.eventAt(node?.seq)
      const message = event === undefined ? undefined : session.deriveEventMessage?.(event)
      if (message !== undefined && message !== null && Array.isArray(message.content)) {
        const cleaned = cleanRequestMessages([message])
        if (cleaned[0] !== message && typeof meter.estimateMessage === 'function') {
          const before = Number(meter.estimateMessage(message)) || 0
          const after = Number(meter.estimateMessage(cleaned[0])) || 0
          if (before > 0) ratio = Math.max(0.1, Math.min(1, after / before))
        }
      }
      state.ratios.set(node?.seq, ratio)
    }
    if (ratio === 1) return node
    changed = true
    return { ...node, tokens: Math.max(0, Math.round((node.tokens ?? 0) * ratio)) }
  })
  return changed ? { ...measurement, nodes } : measurement
}

/**
 * Compress once with the automatic policy, but from the idle phase.
 *
 * The harness's `compactNow` deliberately passes `retainTokens: 0` and skips
 * the tool-result pruner, which is a much stronger reduction than its
 * automatic pressure path. `compactRegion` has the automatic strength but
 * refuses to run without an open turn. This transaction keeps the automatic
 * selection rules (prune first, retain the priced recent tail, balanced cuts,
 * protected system head) while using the idle-session bracket (`turn: null`,
 * selected-span stability) that `compactNow` uses.
 */
async function gentleCompact(ctx, agent, compaction, signal) {
  const session = agent.session
  const meter = ctx.tokenMeter

  return agent.runMaintenance(async (agentSignal) => {
    const operation = AbortSignal.any([agentSignal, signal])
    operation.throwIfAborted()

    const pruner = agent.ctx?.get?.('toolResultPruner') ?? ctx.get('toolResultPruner')
    if (typeof pruner?.pruneSession === 'function') pruner.pruneSession(session)

    const measurement = meter.measure(session)
    const nodes = [...session.surface.nodes]
    const priced = measurement?.nodes ?? []
    if (nodes.length === 0) return null
    if (priced.length !== nodes.length || priced.some((node, i) => node?.seq !== nodes[i])) {
      throw new Error('the token meter surface does not match the current session surface')
    }

    // Resolve the engine's own retention policy for this routed model instead
    // of hard-coding 16%, so profile overrides are honoured.
    const config = compaction.config ?? {}
    const header = session.requestHeader()
    const target = header?.config ?? agent.options ?? {}
    const override = (Array.isArray(config.modelPolicies) ? config.modelPolicies : [])
      .find(policy => policy?.provider === target.provider && policy?.model === target.model)
    const ratio = override?.retainRatio ?? config.retainRatio ?? 0.16
    let info
    try {
      info = await ctx.llm.resolveModelInfo(target.provider, target.model, operation)
    } catch {
      // Capacity is optional here; the current total is a sufficient base.
    }
    const window = info?.context?.contextWindow
    const reserved = header?.config?.maxTokens ?? info?.defaultMaxTokens ?? 0
    const explicit = override?.retainTokens ?? config.retainTokens
    const retainTokens = explicit !== undefined
      ? explicit
      : Number.isFinite(window)
        ? Math.floor((window - reserved) * ratio)
        : Math.floor(measurement.totalTokens * ratio)

    const firstIdx = session.eventAt(nodes[0])?.type === 'system/message' ? 1 : 0
    let accumulated = 0
    let keepFrom = nodes.length
    for (let i = nodes.length - 1; i >= 0; i -= 1) {
      accumulated += priced[i]?.tokens ?? 0
      keepFrom = i
      if (accumulated >= retainTokens) break
    }
    if (keepFrom <= firstIdx) return null
    const cuts = cutBalances(session, nodes)
    while (keepFrom > firstIdx && !cuts[keepFrom]) keepFrom -= 1
    if (keepFrom <= firstIdx) return null

    const start = nodes[firstIdx]
    const end = nodes[keepFrom - 1]
    const shadowedSeqs = nodes.slice(firstIdx, keepFrom)
    const shadowedTokens = shadowedSeqs.reduce((total, seq, i) => total + (priced[firstIdx + i]?.heuristicTokens ?? 0), 0)
    const shadowedRouteTokens = shadowedSeqs.reduce((total, seq, i) => total + (priced[firstIdx + i]?.tokens ?? 0), 0)

    const head = session.eventAt(nodes[0])
    const system = head?.type === 'system/message' ? session.deriveEventMessage(head) : null
    const replayed = shadowedSeqs
      .map(seq => session.deriveEventMessage(session.eventAt(seq)))
      .filter(message => message !== null && message !== undefined)
    const input = {
      ...(header?.tools === undefined ? {} : { tools: header.tools }),
      messages: system === null ? replayed : [system, ...replayed],
    }

    const compactionId = randomUUID()
    const lifecycle = { compactionId, turn: null }
    const startEvent = session.append('compaction/start', lifecycle)
    let failure
    try {
      operation.throwIfAborted()
      const summaryResult = await compaction.summarize(input, agent, operation)
      const summary = Array.isArray(summaryResult?.summary) ? summaryResult.summary : []
      if (!summary.some(block => typeof block?.text === 'string' && block.text.trim().length > 0)) {
        throw new Error('summarization produced no text summary content')
      }
      const framed = [
        { type: 'text', text: `${CHECKPOINT_PREAMBLE}\n\n${SUMMARY_OPEN}` },
        ...summary,
        { type: 'text', text: SUMMARY_CLOSE },
      ]
      const checkpoint = {
        id: randomUUID(),
        role: 'user',
        content: framed,
        source: Object.freeze({ kind: 'compact-checkpoint', compactionId }),
      }
      if (meter.estimateMessage(checkpoint) >= shadowedRouteTokens) {
        throw new Error('the summary is not smaller than the selected span')
      }
      const current = session.surface.nodes
      if (current.length < keepFrom
        || current.slice(firstIdx, keepFrom).some((seq, i) => seq !== shadowedSeqs[i])) {
        throw new Error('the selected span changed while summarizing')
      }
      const summaryEvent = session.append('compaction/summary', {
        compactionId,
        summary,
        shadowedRange: { start, end },
        shadowedSeqs: [...shadowedSeqs],
        shadowedTokenCount: shadowedTokens,
        ...(summaryResult.provider === undefined ? {} : { provider: summaryResult.provider }),
        ...(summaryResult.model === undefined ? {} : { model: summaryResult.model }),
        ...(summaryResult.maxTokens === undefined ? {} : { maxTokens: summaryResult.maxTokens }),
        ...(summaryResult.usage === undefined ? {} : { usage: summaryResult.usage }),
        ...(summaryResult.llmStreamCall === true
          ? { llmStreamCall: true, rawOutput: summaryResult.rawOutput ?? [] }
          : {}),
      })
      session.append('user/message', checkpoint, {
        surfaceOp: { op: 'replace', startSeq: start, endSeq: end },
        sourceEventSeqs: [startEvent.seq, summaryEvent.seq, ...shadowedSeqs],
      })
      session.append('compaction/end', lifecycle)
      return {
        compacted: true,
        shadowedNodes: shadowedSeqs.length,
        shadowedTokens,
      }
    } catch (error) {
      failure = error
      try {
        session.append('compaction/end', { ...lifecycle, error: textOf(error) })
      } catch {
        // The log refused the close marker; the unmatched start stays visible.
      }
      operation.throwIfAborted()
      throw failure
    }
  })
}

export const inject = ['tokenMeter', 'llm', 'agents']

export function apply(ctx) {
  const state = loadState()
  /** Per-node cleaned/original price ratios, invalidated on surface rewrite. */
  const cleanPriceCache = new WeakMap()

  /** The entry that applies to one session, or undefined for stock behaviour. */
  const entryOf = (sessionId) => {
    if (typeof sessionId !== 'string' || sessionId.length === 0) return undefined
    return state.sessions[sessionId]
  }

  /**
   * Reported-total multiplier that moves the trigger to the configured ratio.
   *
   * The harness fires when `totalTokens >= thresholdTokens`, where
   * `thresholdTokens = min(W × 0.8, W − O − B)`. Reporting
   * `total × (0.8 / ratio)` makes that same comparison fire at `ratio × W`:
   * below 0.8 the multiplier inflates the total and compaction starts earlier,
   * above 0.8 it shrinks the total and compaction starts later. `auto: false`
   * reports zero, which no threshold can reach.
   */
  const multiplierOf = (entry) => {
    if (entry === undefined) return 1
    if (entry.auto === false) return 0
    const ratio = entry.thresholdRatio
    if (typeof ratio !== 'number' || ratio <= 0) return 1
    const baseline = state.baselineRatio > 0 ? state.baselineRatio : DEFAULT_BASELINE_RATIO
    const multiplier = baseline / ratio
    return multiplier === 1 ? 1 : multiplier
  }

  // ── automatic threshold ───────────────────────────────────────────────────
  // Only a call that names the request envelope belongs to the automatic
  // pressure path; every other caller reads the untouched measurement.
  ctx.effect(() => {
    const meter = ctx.tokenMeter
    const original = meter.measure
    if (typeof original !== 'function') {
      ctx.logger.warn('compaction-tuning: tokenMeter.measure is unavailable; thresholds stay at the harness default')
      return () => {}
    }
    const patched = function measure(session, requestHeader) {
      const measurement = original.call(this, session, requestHeader)
      const entry = entryOf(session?.id)
      if (entry === undefined) return measurement
      let result = measurement
      // Reprice only the retention prices; `totalTokens` stays at its raw
      // value so compaction still fires at the original threshold.
      if (entry.clean === true) result = cleanedNodePrices(session, result, meter, cleanPriceCache)
      if (requestHeader === undefined) return result
      const multiplier = multiplierOf(entry)
      if (multiplier === 1) return result
      return {
        ...result,
        totalTokens: Math.max(0, Math.round(result.totalTokens * multiplier)),
      }
    }
    // A service value reaches callers through a tracing proxy, so the property
    // read back is never this exact function. Mark it instead: the marker
    // survives the proxy and tells teardown whether the seam is still ours.
    patched[SEAM] = true
    meter.measure = patched
    ctx.logger.info('compaction-tuning: automatic threshold seam installed')
    return () => {
      try {
        if (meter.measure?.[SEAM] === true) delete meter.measure
      } catch {
        // The owning fiber unloaded first; nothing left to restore.
      }
    }
  }, 'compaction-tuning: threshold seam')

  // ── summary instruction ───────────────────────────────────────────────────
  ctx.effect(() => ctx.on('llm/stream', (options, next) => {
    try {
      if (options !== null && typeof options === 'object'
        && options.purpose === 'compaction' && !Object.isFrozen(options)) {
        const text = entryOf(options.sessionId)?.instruction
        const messages = options.messages
        const last = Array.isArray(messages) ? messages.length - 1 : -1
        if (typeof text === 'string' && text.length > 0 && last >= 0) {
          // The summarizer appends the instruction as the final user message of
          // an unfrozen array, so replacing that element leaves the replayed
          // prefix — and the provider's warm cache — untouched.
          const replaced = messages.slice()
          replaced[last] = { role: 'user', content: [{ type: 'text', text }] }
          options.messages = replaced
        }
      }
    } catch (error) {
      ctx.logger.warn(`compaction-tuning: could not apply the custom instruction: ${textOf(error)}`)
    }
    return next()
  }), 'compaction-tuning: instruction seam')

  // ── request-time context cleaning ─────────────────────────────────────────
  // A separate listener from the instruction seam: ordinary conversation
  // requests carry no `purpose`, while every auxiliary call does.
  ctx.effect(() => ctx.on('llm/stream', (options, next) => {
    try {
      if (options !== null && typeof options === 'object'
        && options.purpose === undefined
        && Array.isArray(options.messages)) {
        const entry = entryOf(options.sessionId)
        if (entry?.clean === true) {
          const original = options.messages
          const cleaned = cleanRequestMessages(original)
          if (cleaned !== original) options.messages = cleaned
        }
      }
    } catch (error) {
      ctx.logger.warn(`compaction-tuning: could not clean the request: ${textOf(error)}`)
    }
    return next()
  }), 'compaction-tuning: cleaning seam')

  // ── session list for the settings page ────────────────────────────────────
  const listSessions = async (signal) => {
    const query = ctx.get('sessionQuery')
    if (query === undefined || typeof query.listSessions !== 'function') {
      return { sessions: [], listError: 'the session query service is unavailable' }
    }

    let records
    try {
      records = await query.listSessions(signal)
    } catch (error) {
      return { sessions: [], listError: textOf(error) }
    }

    // Only subagent children are hidden. A branch session is also a child: a
    // seeded fork carries `parentSession` + `isSeeded` with no `origin`, while
    // side and rewind children carry `origin: 'side' | 'rewind'`. All three are
    // real sessions the user tunes, so filtering on parentSession alone drops
    // exactly the sessions people are most likely to configure separately.
    const recent = records
      .filter((record) => {
        const header = record?.header
        if (header === undefined) return false
        if (header.origin === 'subagent') return false
        if ((header.delegationDepth ?? 0) > 0) return false
        return true
      })
      .sort((left, right) => (right.header.createdAt ?? 0) - (left.header.createdAt ?? 0))

    // The page shows the most recent sessions, but an override must stay
    // reachable: any configured session outside that window is appended so the
    // user can always clear it.
    const page = recent.slice(0, SESSION_LIMIT)
    const shown = new Set(page.map((record) => record.header.id))
    for (const record of recent) {
      if (shown.has(record.header.id)) continue
      if (state.sessions[record.header.id] === undefined) continue
      page.push(record)
      shown.add(record.header.id)
    }
    const listed = page

    const titles = new Map()
    if (typeof query.readTitleSnapshots === 'function' && listed.length > 0) {
      try {
        const snapshots = await query.readTitleSnapshots(listed.map((record) => record.header.id), signal)
        for (const item of snapshots) {
          if (item.status === 'fulfilled') titles.set(item.sessionId, item.value?.title?.title ?? '')
        }
      } catch {
        // Titles are decoration; the list still renders without them.
      }
    }

    const sessions = ctx.get('sessions')
    const meter = ctx.tokenMeter
    return {
      sessions: listed.map((record) => {
        const id = record.header.id
        const live = record.live === true
        const view = {
          id,
          title: titles.get(id) ?? '',
          cwd: record.header.cwd ?? '',
          createdAt: record.header.createdAt ?? 0,
          live,
          settings: state.sessions[id] ?? null,
          // A child that is not a subagent is a branch: 'fork' for a seeded
          // copy, 'side'/'rewind' for the explicitly marked variants.
          ...(record.header.parentSession === undefined ? {} : {
            branch: record.header.origin ?? 'fork',
          }),
        }
        if (live && typeof sessions?.get === 'function') {
          const session = sessions.get(id)
          if (session !== undefined) {
            try {
              const measurement = meter.measure(session)
              const pressure = meter.contextPressure(session)
              view.usage = {
                totalTokens: measurement.totalTokens,
                contextWindow: pressure.contextWindow ?? null,
              }
            } catch {
              // A session mid-restore can refuse measurement; the row still lists.
            }
          }
        }
        return view
      }),
    }
  }

  // ── settings page API ─────────────────────────────────────────────────────
  ctx.inject(['webServer'], (scoped) => {
    const server = scoped.webServer
    if (server === undefined || typeof server.register !== 'function') {
      ctx.logger.warn('compaction-tuning: no webServer service; the settings page cannot load')
      return
    }

    const stateRoute = async (req, res) => {
      if (req.method !== 'GET') {
        res.writeHead(405, { Allow: 'GET' })
        res.end()
        return
      }
      const { sessions, listError } = await listSessions(AbortSignal.timeout(15_000))
      sendJson(res, 200, {
        ok: true,
        baselineRatio: state.baselineRatio,
        defaultInstruction: DEFAULT_INSTRUCTION,
        limits: { minRatio: MIN_RATIO, maxRatio: MAX_RATIO, instructionLimit: INSTRUCTION_LIMIT },
        sessions,
        ...(listError === undefined ? {} : { listError }),
      })
    }

    const sessionRoute = async (req, res) => {
      if (req.method !== 'POST') {
        res.writeHead(405, { Allow: 'POST' })
        res.end()
        return
      }
      const body = await readBody(req)
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId : ''
      if (sessionId.length === 0) {
        sendJson(res, 400, { ok: false, error: 'sessionId is required' })
        return
      }
      const previous = state.sessions[sessionId] ?? {}
      const next = mergeEntry(previous, body)
      if (next === undefined) delete state.sessions[sessionId]
      else state.sessions[sessionId] = next
      const failure = saveState(state)
      if (failure !== undefined) {
        sendJson(res, 500, { ok: false, error: `could not save settings: ${failure.message}` })
        return
      }
      sendJson(res, 200, { ok: true, sessionId, settings: state.sessions[sessionId] ?? null })
    }

    const resetRoute = async (req, res) => {
      if (req.method !== 'POST') {
        res.writeHead(405, { Allow: 'POST' })
        res.end()
        return
      }
      const body = await readBody(req)
      if (body.all === true) state.sessions = {}
      else if (typeof body.sessionId === 'string' && body.sessionId.length > 0) delete state.sessions[body.sessionId]
      else {
        sendJson(res, 400, { ok: false, error: 'sessionId or all is required' })
        return
      }
      const failure = saveState(state)
      if (failure !== undefined) {
        sendJson(res, 500, { ok: false, error: `could not save settings: ${failure.message}` })
        return
      }
      sendJson(res, 200, { ok: true, sessions: state.sessions })
    }

    const compactRoute = async (req, res) => {
      if (req.method !== 'POST') {
        res.writeHead(405, { Allow: 'POST' })
        res.end()
        return
      }
      const body = await readBody(req)
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId : ''
      if (sessionId.length === 0) {
        sendJson(res, 400, { ok: false, error: 'sessionId is required' })
        return
      }
      const agent = typeof ctx.agents?.get === 'function' ? ctx.agents.get(sessionId) : undefined
      if (agent === undefined) {
        sendJson(res, 409, {
          ok: false,
          code: 'not-live',
          error: 'This session is not open in this process, so it has no agent to compact.',
        })
        return
      }
      const compaction = findCompaction(ctx, agent)
      if (compaction === undefined) {
        sendJson(res, 503, {
          ok: false,
          code: 'unavailable',
          error: 'No compaction service is mounted. Check that compaction-basic is enabled for this session’s preset.',
        })
        return
      }
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(new Error('compaction timed out')), 180_000)
      if (typeof timer.unref === 'function') timer.unref()
      try {
        // Deliberately not `compactNow`: that path keeps no recent tail and
        // skips pruning. Use the automatic policy's strength instead.
        const result = await gentleCompact(ctx, agent, compaction, controller.signal)
        if (result === null) {
          sendJson(res, 200, { ok: true, compacted: false, reason: 'Nothing safe is left to compact.' })
          return
        }
        sendJson(res, 200, { ok: true, compacted: true, ...result })
      } catch (error) {
        const code = error !== null && typeof error === 'object' && 'code' in error ? String(error.code) : 'error'
        sendJson(res, 200, { ok: false, code, error: textOf(error) })
      } finally {
        clearTimeout(timer)
      }
    }

    const handler = async (req, res) => {
      let url
      try {
        url = new URL(req.url ?? '/', 'http://dsh.invalid')
      } catch {
        res.writeHead(400)
        res.end()
        return
      }
      const path = url.pathname.slice(BASE.length) || '/'
      try {
        if (path === '/state') await stateRoute(req, res)
        else if (path === '/session') await sessionRoute(req, res)
        else if (path === '/reset') await resetRoute(req, res)
        else if (path === '/compact') await compactRoute(req, res)
        else sendJson(res, 404, { ok: false, error: `unknown path ${path}` })
      } catch (error) {
        if (!res.headersSent) sendJson(res, 500, { ok: false, error: textOf(error) })
        else res.end()
      }
    }

    scoped.effect(() => server.register({ kind: 'prefix', path: BASE, handler }), 'compaction-tuning: routes')
    ctx.logger.info(`compaction-tuning: settings API mounted at ${BASE}`)
  })

  ctx.logger.info(`compaction-tuning: ${Object.keys(state.sessions).length} session override(s) loaded`)
}
