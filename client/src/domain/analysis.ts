export type AnalysisStatus = 'queued' | 'running' | 'retrying' | 'succeeded' | 'failed'

export const ANALYSIS_STATUS_LABELS: Record<AnalysisStatus, string> = {
  queued: '等待分析',
  running: '正在分析',
  retrying: '分析重试中',
  succeeded: '分析完成',
  failed: '分析失败',
}

export interface AnalysisJob {
  job_id: string
  meeting_id: string
  status: AnalysisStatus
  created_at: string
  updated_at: string
  error_code: string | null
  error_message: string | null
}

export interface AnalysisItem {
  item_id: string
  title: string
  content: string
  owner: string | null
  due_at: string | null
  confidence: number | null
  source_segment_ids: string[]
  review_status: 'pending' | 'confirmed' | 'rejected'
  reviewed_at: string | null
  version: number
}

export interface CandidateChanges {
  title: string
  content: string
  owner: string | null
  due_at: string | null
}

export interface MeetingAnalysis {
  meeting_id: string
  job_id: string
  title: string
  overall_summary: string
  key_points: AnalysisItem[]
  decisions: AnalysisItem[]
  action_items: AnalysisItem[]
}

const statuses = new Set<AnalysisStatus>(['queued', 'running', 'retrying', 'succeeded', 'failed'])

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null
}

function nullableString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value : null
}

export function canCreateAnalysis(transcriptionStatus: string | undefined, fullText: string) {
  return transcriptionStatus === 'succeeded' && fullText.trim().length > 0
}

export function parseAnalysisJob(value: unknown, meetingId = ''): AnalysisJob {
  const data = object(value)
  if (!data) throw new Error('分析任务接口返回内容为空')
  const status = data.analysis_status ?? data.status
  if (typeof status !== 'string' || !statuses.has(status as AnalysisStatus)) {
    throw new Error('分析任务接口返回了未知状态')
  }
  const jobId = data.analysis_job_id ?? data.job_id ?? data.id
  if (typeof jobId !== 'string' || !jobId) throw new Error('分析任务缺少 job_id')
  return {
    job_id: jobId,
    meeting_id: String(data.meeting_id ?? meetingId),
    status: status as AnalysisStatus,
    created_at: String(data.created_at ?? ''),
    updated_at: String(data.updated_at ?? ''),
    error_code: nullableString(data.error_code) ?? nullableString(object(data.error)?.code),
    error_message: nullableString(data.error_message) ?? nullableString(object(data.error)?.message),
  }
}

function parseSources(value: unknown) {
  if (!Array.isArray(value)) return []
  return [...new Set(value.flatMap((source) => {
    if (typeof source === 'string') return source ? [source] : []
    const data = object(source)
    const id = data?.segment_id ?? data?.id
    return typeof id === 'string' && id ? [id] : []
  }))]
}

function parseItems(value: unknown, prefix: string): AnalysisItem[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry, index) => {
    const data = object(entry)
    if (!data) return []
    const content = data.content ?? data.text ?? data.description
    const title = data.title
    if (typeof content !== 'string' || !content.trim()) return []
    const rawStatus = data.review_status ?? data.status ?? 'pending'
    const reviewStatus = rawStatus === 'confirmed' || rawStatus === 'approved'
      ? 'confirmed'
      : rawStatus === 'rejected' ? 'rejected' : 'pending'
    const confidence = typeof data.confidence === 'number' && Number.isFinite(data.confidence)
      ? Math.max(0, Math.min(1, data.confidence))
      : null
    return [{
      item_id: String(data.item_id ?? data.id ?? `${prefix}-${index}`),
      title: typeof title === 'string' ? title : '',
      content,
      owner: nullableString(data.owner) ?? nullableString(data.assignee),
      due_at: nullableString(data.due_at) ?? nullableString(data.due_date) ?? nullableString(data.deadline),
      confidence,
      source_segment_ids: parseSources(data.source_segment_ids ?? data.sources ?? data.source_segments),
      review_status: reviewStatus,
      reviewed_at: nullableString(data.reviewed_at),
      version: typeof data.version === 'number' && Number.isInteger(data.version) && data.version > 0
        ? data.version
        : typeof data.row_version === 'number' ? data.row_version : 1,
    }]
  })
}

export function isCandidateEditable(item: AnalysisItem) {
  return item.review_status === 'pending'
}

export function candidateMutation(item: AnalysisItem, changes: CandidateChanges) {
  return {
    version: item.version,
    title: changes.title,
    content: changes.content,
    owner: changes.owner,
    due_at: changes.due_at,
  }
}

export function parseMeetingAnalysis(value: unknown, fallbackMeetingId = ''): MeetingAnalysis {
  const outer = object(value)
  const data = object(outer?.result) ?? object(outer?.analysis) ?? outer
  if (!data) throw new Error('会议分析结果为空')
  const overallSummary = data.overall_summary ?? data.summary
  if (typeof overallSummary !== 'string') throw new Error('会议分析缺少整体摘要')
  return {
    meeting_id: String(data.meeting_id ?? fallbackMeetingId),
    job_id: String(data.analysis_job_id ?? data.job_id ?? ''),
    title: String(data.title ?? data.summary_title ?? '会议分析'),
    overall_summary: overallSummary,
    key_points: parseItems(data.key_points ?? data.highlights, 'point'),
    decisions: parseItems(data.decision_candidates ?? data.decisions, 'decision'),
    action_items: parseItems(data.action_item_candidates ?? data.action_items ?? data.todos, 'action'),
  }
}

const storageKey = (meetingId: string) => `knowledge.analysis.${meetingId}`

export function saveAnalysisJob(job: AnalysisJob) {
  localStorage.setItem(storageKey(job.meeting_id), JSON.stringify(job))
}

export function restoreAnalysisJob(meetingId: string): AnalysisJob | null {
  const raw = localStorage.getItem(storageKey(meetingId))
  if (!raw) return null
  try {
    return parseAnalysisJob(JSON.parse(raw), meetingId)
  } catch {
    localStorage.removeItem(storageKey(meetingId))
    return null
  }
}
