export interface QaCitation {
  knowledge_index_id: string
  knowledge_object_id: string
  meeting_id: string
  candidate_id: string
  segment_id: string
  similarity: number
}

export interface QaResult {
  answer: string
  citations: QaCitation[]
  confidence: number
  insufficient_evidence: boolean
  needs_confirmation: boolean
  warnings: string[]
  mode: 'extractive_fallback' | 'model'
  generated_at: string
}


function record(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(message)
  return value as Record<string, unknown>
}

function requiredString(value: unknown, field: string) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`问答响应缺少 ${field}`)
  return value
}

function probability(value: unknown, field: string) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`问答响应 ${field} 无效`)
  }
  return value
}

export function parseQaResult(value: unknown): QaResult {
  const data = record(value, '问答响应为空')
  if (!Array.isArray(data.citations) || !Array.isArray(data.warnings)) throw new Error('问答响应列表字段无效')
  if (data.mode !== 'model' && data.mode !== 'extractive_fallback') throw new Error('问答响应模式无效')
  const citations = data.citations.map((value) => {
    const item = record(value, '引用来源无效')
    return {
      knowledge_index_id: requiredString(item.knowledge_index_id, 'knowledge_index_id'),
      knowledge_object_id: requiredString(item.knowledge_object_id, 'knowledge_object_id'),
      meeting_id: requiredString(item.meeting_id, 'meeting_id'),
      candidate_id: requiredString(item.candidate_id, 'candidate_id'),
      segment_id: requiredString(item.segment_id, 'segment_id'),
      similarity: probability(item.similarity, 'similarity'),
    }
  })
  return {
    answer: typeof data.answer === 'string' ? data.answer : '',
    citations,
    confidence: probability(data.confidence, 'confidence'),
    insufficient_evidence: data.insufficient_evidence === true,
    needs_confirmation: data.needs_confirmation === true,
    warnings: data.warnings.filter((item): item is string => typeof item === 'string'),
    mode: data.mode,
    generated_at: requiredString(data.generated_at, 'generated_at'),
  }
}

export function citationTranscriptPath(citation: QaCitation) {
  return `/meetings/${encodeURIComponent(citation.meeting_id)}/transcript?segment_id=${encodeURIComponent(citation.segment_id)}`
}

export const similarityPercent = (value: number) => `${(value * 100).toFixed(1)}%`
