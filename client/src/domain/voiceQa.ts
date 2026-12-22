import type { QaCitation } from './qa'

export type VoiceQaTurnStatus =
  | 'recorded'
  | 'transcribing'
  | 'searching'
  | 'answering'
  | 'synthesizing'
  | 'succeeded'
  | 'failed'
  | 'cancelled'

export type VoiceQaDisplayStatus = VoiceQaTurnStatus | 'microphone_ready' | 'recording'

export type VoiceQaTurn = {
  id: string
  session_id: string
  sequence: number
  status: VoiceQaTurnStatus
  question_audio_sha256: string
  question_duration_ms: number
  asr_provider: string | null
  asr_model: string | null
  qa_mode: string | null
  citation_count: number
  citations: QaCitation[]
  answer_audio_sha256: string | null
  answer_duration_ms: number | null
  answer_content_type: string | null
  tts_provider: string | null
  tts_model: string | null
  tts_voice: string | null
  error_code: string | null
  retryable: boolean
  created_at: string
  completed_at: string | null
}

export type VoiceQaSession = {
  id: string
  project_id: string | null
  meeting_id: string | null
  status: 'active' | 'ended'
  recent_turns: VoiceQaTurn[]
}

export type VoiceRecordingStatus = {
  recording: boolean
  duration_ms: number
  volume: number
  max_duration_seconds: number
}

export type VoiceRecordingResult = {
  session_id: string
  turn_id: string
  sha256: string
  duration_ms: number
  has_voice: boolean
}

export type VoiceQaRecovery = {
  sessionId: string
  turnIds: string[]
}

const RECOVERY_KEY = 'knowledge.voice-qa.recovery.v1'

const lifecycleLabels: Record<VoiceQaDisplayStatus, string> = {
  microphone_ready: '麦克风已就绪',
  recording: '正在录音',
  recorded: '等待处理',
  transcribing: '正在识别语音',
  searching: '正在检索正式知识',
  answering: '正在生成回答',
  synthesizing: '正在合成回答语音',
  succeeded: '已完成',
  failed: '处理失败',
  cancelled: '已取消',
}

export function voiceLifecycleLabel(status: VoiceQaDisplayStatus): string {
  return lifecycleLabels[status]
}

export function isVoiceTurnTerminal(status: VoiceQaTurnStatus): boolean {
  return status === 'succeeded' || status === 'failed' || status === 'cancelled'
}

export function voicePollDelay(attempt: number): number {
  return Math.min(10_000, 1_000 * 2 ** Math.max(0, Math.min(attempt, 3)))
}

function asRecord(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(message)
  return value as Record<string, unknown>
}

function requiredId(value: unknown, field: string): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(value)) {
    throw new Error(`语音问答响应缺少有效 ${field}`)
  }
  return value
}

function requiredSha256(value: unknown, field: string): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    throw new Error(`语音问答响应缺少有效 ${field}`)
  }
  return value.toLowerCase()
}

function nullableText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function finiteInteger(value: unknown, field: string, minimum = 0): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum) {
    throw new Error(`语音问答响应 ${field} 无效`)
  }
  return value
}

function parseCitation(value: unknown): QaCitation {
  const item = asRecord(value, '语音问答引用无效')
  const similarity = item.similarity
  if (typeof similarity !== 'number' || !Number.isFinite(similarity) || similarity < 0 || similarity > 1) {
    throw new Error('语音问答引用相似度无效')
  }
  return {
    knowledge_index_id: requiredId(item.knowledge_index_id, 'knowledge_index_id'),
    knowledge_object_id: requiredId(item.knowledge_object_id, 'knowledge_object_id'),
    meeting_id: requiredId(item.meeting_id, 'meeting_id'),
    candidate_id: requiredId(item.candidate_id, 'candidate_id'),
    segment_id: requiredId(item.segment_id, 'segment_id'),
    similarity,
  }
}

export function parseVoiceQaTurn(value: unknown): VoiceQaTurn {
  const item = asRecord(value, '语音问答轮次响应为空')
  const status = item.status
  if (typeof status !== 'string' || !Object.hasOwn(lifecycleLabels, status) || status === 'microphone_ready' || status === 'recording') {
    throw new Error('语音问答轮次状态无效')
  }
  return {
    id: requiredId(item.id, 'id'),
    session_id: requiredId(item.session_id, 'session_id'),
    sequence: finiteInteger(item.sequence, 'sequence', 1),
    status: status as VoiceQaTurnStatus,
    question_audio_sha256: requiredSha256(item.question_audio_sha256, 'question_audio_sha256'),
    question_duration_ms: finiteInteger(item.question_duration_ms, 'question_duration_ms', 1),
    asr_provider: nullableText(item.asr_provider),
    asr_model: nullableText(item.asr_model),
    qa_mode: nullableText(item.qa_mode),
    citation_count: finiteInteger(item.citation_count, 'citation_count'),
    citations: Array.isArray(item.citations) ? item.citations.map(parseCitation) : [],
    answer_audio_sha256: item.answer_audio_sha256 === null ? null : requiredSha256(item.answer_audio_sha256, 'answer_audio_sha256'),
    answer_duration_ms: item.answer_duration_ms === null ? null : finiteInteger(item.answer_duration_ms, 'answer_duration_ms'),
    answer_content_type: nullableText(item.answer_content_type),
    tts_provider: nullableText(item.tts_provider),
    tts_model: nullableText(item.tts_model),
    tts_voice: nullableText(item.tts_voice),
    error_code: nullableText(item.error_code),
    retryable: item.retryable === true,
    created_at: typeof item.created_at === 'string' ? item.created_at : '',
    completed_at: nullableText(item.completed_at),
  }
}

export function parseVoiceQaSession(value: unknown): VoiceQaSession {
  const item = asRecord(value, '语音问答会话响应为空')
  if (item.status !== 'active' && item.status !== 'ended') throw new Error('语音问答会话状态无效')
  return {
    id: requiredId(item.id, 'id'),
    project_id: nullableText(item.project_id),
    meeting_id: nullableText(item.meeting_id),
    status: item.status,
    recent_turns: Array.isArray(item.recent_turns) ? item.recent_turns.map(parseVoiceQaTurn) : [],
  }
}

function parseTurnMutation(value: unknown, field: string): VoiceQaTurn {
  return parseVoiceQaTurn(asRecord(value, '语音问答操作响应无效')[field])
}

export function parseVoiceQaTurnMutation(value: unknown): VoiceQaTurn {
  return parseTurnMutation(value, 'turn')
}

export function parseVoiceQaSessionMutation(value: unknown): VoiceQaSession {
  return parseVoiceQaSession(asRecord(value, '语音问答操作响应无效').session)
}

export function mergeVoiceTurns(current: VoiceQaTurn[], updated: VoiceQaTurn): VoiceQaTurn[] {
  const byId = new Map(current.map((turn) => [turn.id, turn]))
  byId.set(updated.id, updated)
  return [...byId.values()]
    .sort((left, right) => left.sequence - right.sequence)
    .slice(-5)
}

export function saveVoiceQaRecovery(recovery: VoiceQaRecovery): void {
  globalThis.localStorage?.setItem(RECOVERY_KEY, JSON.stringify({
    sessionId: recovery.sessionId,
    turnIds: recovery.turnIds.slice(-5),
  }))
}

export function restoreVoiceQaRecovery(): VoiceQaRecovery | null {
  try {
    const raw = globalThis.localStorage?.getItem(RECOVERY_KEY)
    if (!raw) return null
    const item = asRecord(JSON.parse(raw), '语音问答恢复数据无效')
    const sessionId = requiredId(item.sessionId, 'sessionId')
    if (!Array.isArray(item.turnIds)) return null
    return {
      sessionId,
      turnIds: item.turnIds.filter((turnId): turnId is string => {
        try {
          requiredId(turnId, 'turnId')
          return true
        } catch {
          return false
        }
      }).slice(-5),
    }
  } catch {
    return null
  }
}

export function clearVoiceQaRecovery(): void {
  globalThis.localStorage?.removeItem(RECOVERY_KEY)
}

export function safeVoiceQaError(reason: unknown): string {
  const raw = reason instanceof Error ? reason.message : String(reason)
  const parts = raw.split('|')
  if (parts.length >= 4) return parts.slice(3).join('|')
  if (raw.includes('VERSION_CONFLICT')) return '数据已被更新，请刷新后重试。'
  return '语音问答操作未完成，请重试。'
}
