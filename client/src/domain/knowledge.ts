export type KnowledgeObjectType = 'key_point' | 'decision' | 'action_item'
export type KnowledgeIndexStatus = 'pending' | 'queued' | 'indexing' | 'indexed' | 'failed'
export type Classification = 'L0' | 'L1' | 'L2' | 'L3'
export const KNOWLEDGE_INDEX_LABELS: Record<KnowledgeIndexStatus, string> = {
  pending: '未入库', queued: '等待索引', indexing: '索引中', indexed: '索引成功', failed: '索引失败',
}

export interface SourceLocator {
  meeting_id: string | null
  candidate_id: string | null
  segment_id: string | null
  start_ms?: number | null
  end_ms?: number | null
  page?: number | null
  char_start?: number | null
  char_end?: number | null
  section?: string | null
}

export interface KnowledgeObject {
  id: string
  vault_id: string
  meeting_id: string
  analysis_id: string
  source_candidate_id: string
  object_type: KnowledgeObjectType
  project_id: string | null
  classification: Classification
  title: string
  content: string
  owner: string | null
  due_at: string | null
  source_segment_ids: string[]
  source_candidate_version: number
  version: number
  index_status: KnowledgeIndexStatus
  index_task_id: string | null
  embedding_model: string | null
  index_error_code: string | null
  indexed_at: string | null
  is_active: boolean
  source_locator: SourceLocator
  created_at: string
  updated_at: string
  idempotent_replay: boolean
}

const objectTypes = new Set<KnowledgeObjectType>(['key_point', 'decision', 'action_item'])
const indexStatuses = new Set<KnowledgeIndexStatus>(['pending', 'queued', 'indexing', 'indexed', 'failed'])
const classifications = new Set<Classification>(['L0', 'L1', 'L2', 'L3'])
const locatorKeys = new Set([
  'meeting_id', 'candidate_id', 'segment_id', 'start_ms', 'end_ms',
  'page', 'char_start', 'char_end', 'section',
])

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('正式知识对象接口返回了非对象数据')
  }
  return value as Record<string, unknown>
}

function requiredString(value: unknown, field: string) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`正式知识对象缺少 ${field}`)
  return value
}

function optionalString(value: unknown, field: string) {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') throw new Error(`正式知识对象 ${field} 类型无效`)
  return value
}

function positiveInteger(value: unknown, field: string) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new Error(`正式知识对象 ${field} 必须是正整数`)
  }
  return value
}

export function parseSourceLocator(value: unknown): SourceLocator {
  const data = record(value)
  const unknown = Object.keys(data).filter((key) => !locatorKeys.has(key))
  if (unknown.length) throw new Error(`来源定位包含未知字段：${unknown.join(',')}`)
  const optionalNumber = (field: string) => {
    const item = data[field]
    if (item === undefined || item === null) return null
    if (typeof item !== 'number' || !Number.isInteger(item) || item < 0) {
      throw new Error(`来源定位 ${field} 类型无效`)
    }
    return item
  }
  return {
    meeting_id: optionalString(data.meeting_id, 'source_locator.meeting_id'),
    candidate_id: optionalString(data.candidate_id, 'source_locator.candidate_id'),
    segment_id: optionalString(data.segment_id, 'source_locator.segment_id'),
    start_ms: optionalNumber('start_ms'),
    end_ms: optionalNumber('end_ms'),
    page: optionalNumber('page'),
    char_start: optionalNumber('char_start'),
    char_end: optionalNumber('char_end'),
    section: optionalString(data.section, 'source_locator.section'),
  }
}

export function parseKnowledgeObject(value: unknown): KnowledgeObject {
  const data = record(value)
  if (!objectTypes.has(data.object_type as KnowledgeObjectType)) throw new Error('正式知识对象类别无效')
  if (!indexStatuses.has(data.index_status as KnowledgeIndexStatus)) throw new Error('正式知识对象索引状态无效')
  if (!classifications.has(data.classification as Classification)) throw new Error('正式知识对象分级无效')
  if (typeof data.is_active !== 'boolean') throw new Error('Knowledge object is_active must be a boolean')
  if (!Array.isArray(data.source_segment_ids) || data.source_segment_ids.some((id) => typeof id !== 'string' || !id)) {
    throw new Error('正式知识对象来源分段无效')
  }
  const locator = parseSourceLocator(data.source_locator)
  if (!locator.meeting_id || !locator.candidate_id || !locator.segment_id) {
    throw new Error('正式知识对象来源定位缺少 meeting_id/candidate_id/segment_id')
  }
  return {
    id: requiredString(data.id, 'id'),
    vault_id: requiredString(data.vault_id, 'vault_id'),
    meeting_id: requiredString(data.meeting_id, 'meeting_id'),
    analysis_id: requiredString(data.analysis_id, 'analysis_id'),
    source_candidate_id: requiredString(data.source_candidate_id, 'source_candidate_id'),
    object_type: data.object_type as KnowledgeObjectType,
    project_id: optionalString(data.project_id, 'project_id'),
    classification: data.classification as Classification,
    title: requiredString(data.title, 'title'),
    content: requiredString(data.content, 'content'),
    owner: optionalString(data.owner, 'owner'),
    due_at: optionalString(data.due_at, 'due_at'),
    source_segment_ids: [...data.source_segment_ids] as string[],
    source_candidate_version: positiveInteger(data.source_candidate_version, 'source_candidate_version'),
    version: positiveInteger(data.version, 'version'),
    index_status: data.index_status as KnowledgeIndexStatus,
    index_task_id: optionalString(data.index_task_id, 'index_task_id'),
    embedding_model: optionalString(data.embedding_model, 'embedding_model'),
    index_error_code: optionalString(data.index_error_code, 'index_error_code'),
    indexed_at: optionalString(data.indexed_at, 'indexed_at'),
    is_active: data.is_active,
    source_locator: locator,
    created_at: requiredString(data.created_at, 'created_at'),
    updated_at: requiredString(data.updated_at, 'updated_at'),
    idempotent_replay: data.idempotent_replay === true,
  }
}

export function parseKnowledgeObjectList(value: unknown) {
  if (!Array.isArray(value)) throw new Error('正式知识对象列表接口返回了非数组数据')
  return value.map(parseKnowledgeObject)
}

export function mergeKnowledgeObjects(current: KnowledgeObject[], incoming: KnowledgeObject[]) {
  const objects = new Map(current.map((item) => [item.id, item]))
  for (const item of incoming) objects.set(item.id, item)
  return [...objects.values()]
}

export const canPublishCandidate = (reviewStatus: string, published: boolean) =>
  reviewStatus === 'confirmed' && !published

export const canRetryKnowledgeIndex = (item: KnowledgeObject) => item.index_status === 'failed'

export function groupKnowledgeObjects(items: KnowledgeObject[]) {
  return {
    key_point: items.filter((item) => item.object_type === 'key_point'),
    decision: items.filter((item) => item.object_type === 'decision'),
    action_item: items.filter((item) => item.object_type === 'action_item'),
  }
}

export type KnowledgeCollectionStatus = 'loading' | 'ready' | 'error'

export interface KnowledgeCollectionDisplay {
  count: number
  summary: string
  showEmptyState: boolean
}

export function knowledgeCollectionDisplay(
  status: KnowledgeCollectionStatus,
  items: KnowledgeObject[],
): KnowledgeCollectionDisplay {
  const count = items.length
  if (count > 0) {
    return {
      count,
      summary: `已有 ${count} 条正式知识`,
      showEmptyState: false,
    }
  }
  if (status === 'ready') {
    return {
      count: 0,
      summary: '当前还没有正式知识',
      showEmptyState: true,
    }
  }
  return {
    count: 0,
    summary: status === 'loading' ? '正在读取正式知识…' : '正式知识暂时无法读取',
    showEmptyState: false,
  }
}

export interface KnowledgeSearchHit {
  score: number
  knowledge_object: KnowledgeObject
}

export function parseKnowledgeSearch(value: unknown): KnowledgeSearchHit[] {
  const data = record(value)
  if (!Array.isArray(data.hits)) throw new Error('检索结果缺少 hits')
  return data.hits.map((item) => {
    const hit = record(item)
    if (typeof hit.score !== 'number' || !hit.knowledge_object) throw new Error('检索结果字段无效')
    return { score: hit.score, knowledge_object: parseKnowledgeObject(hit.knowledge_object) }
  })
}
