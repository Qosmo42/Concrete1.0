export type CaptureState = 'idle' | 'recording' | 'paused' | 'sealed'
export type SyncState = 'pending' | 'uploading' | 'frozen' | 'sync_failed'
export type IngestStatus = 'captured' | 'queued' | 'compiled' | 'needs_review' | 'archived'
export type TaskStatus = 'queued' | 'submitting' | 'running' | 'retrying' | 'succeeded' | 'failed' | 'cancelled'

export const CAPTURE_STATE_LABELS: Record<CaptureState, string> = {
  idle: '等待录制', recording: '录制中', paused: '录制已暂停', sealed: '录制已封存',
}

export const SYNC_STATE_LABELS: Record<SyncState, string> = {
  pending: '等待同步', uploading: '同步中', frozen: '已同步', sync_failed: '同步失败',
}

export const INGEST_STATUS_LABELS: Record<IngestStatus, string> = {
  captured: '已采集', queued: '等待入库', compiled: '已入库', needs_review: '需要人工审核', archived: '已归档',
}

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  queued: '等待处理', submitting: '正在提交', running: '处理中', retrying: '重试中',
  succeeded: '处理完成', failed: '处理失败', cancelled: '已取消',
}

export interface LatestMeetingTask {
  task_id: string
  task_type: string
  status: TaskStatus
  progress: number
}

export interface MeetingAudio {
  id: string
  meeting_id: string
  original_filename: string
  content_type: string
  size_bytes: number
  duration_ms: number | null
  sha256: string
  created_at: string
}

export interface MeetingListFilters {
  capture_state: CaptureState | null
  sync_state: SyncState | null
  ingest_status: IngestStatus | null
}

export interface MeetingListItem {
  id: string
  project_id: string | null
  started_at: string
  ended_at: string | null
  source_timezone: string
  classification: 'L0' | 'L1' | 'L2' | 'L3'
  capture_state: CaptureState
  sync_state: SyncState
  ingest_status: IngestStatus
  audio_count: number
  latest_task: LatestMeetingTask | null
  requires_review: boolean
  updated_at: string
}

export interface Meeting extends Omit<MeetingListItem, 'audio_count' | 'latest_task' | 'requires_review'> {
  vault_id: string
  source_type: string
  capture_device_id: string
  client_version: string
  participant_refs: unknown[]
  audio_files: MeetingAudio[]
  row_version: number
  created_at: string
}

export interface MeetingStatus {
  meeting_id: string
  capture_state: CaptureState
  sync_state: SyncState
  ingest_status: IngestStatus
  display_status: string
  latest_task: LatestMeetingTask | null
  requires_review: boolean
  row_version: number
  updated_at: string
}

export interface MeetingListResult {
  items: MeetingListItem[]
  next_cursor: string | null
}

const captureStates = new Set<CaptureState>(['idle', 'recording', 'paused', 'sealed'])
const syncStates = new Set<SyncState>(['pending', 'uploading', 'frozen', 'sync_failed'])
const ingestStatuses = new Set<IngestStatus>(['captured', 'queued', 'compiled', 'needs_review', 'archived'])
const taskStatuses = new Set<TaskStatus>(['queued', 'submitting', 'running', 'retrying', 'succeeded', 'failed', 'cancelled'])
const classifications = new Set(['L0', 'L1', 'L2', 'L3'])

function record(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(message)
  return value as Record<string, unknown>
}

function requiredString(value: unknown, field: string) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`会议响应缺少 ${field}`)
  return value
}

function nullableString(value: unknown, field: string) {
  if (value === null || value === undefined) return null
  return requiredString(value, field)
}

function nonNegativeInteger(value: unknown, field: string) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`会议响应 ${field} 必须是非负整数`)
  }
  return value
}

function status<T extends string>(value: unknown, allowed: Set<T>, field: string): T {
  if (typeof value !== 'string' || !allowed.has(value as T)) throw new Error(`会议响应 ${field} 无效`)
  return value as T
}

function parseLatestTask(value: unknown): LatestMeetingTask | null {
  if (value === null || value === undefined) return null
  const data = record(value, '最新处理任务格式无效')
  return {
    task_id: requiredString(data.task_id, 'latest_task.task_id'),
    task_type: requiredString(data.task_type, 'latest_task.task_type'),
    status: status(data.status, taskStatuses, 'latest_task.status'),
    progress: nonNegativeInteger(data.progress, 'latest_task.progress'),
  }
}

function parseMeetingCore(value: unknown): MeetingListItem {
  const data = record(value, '会议响应不是对象')
  const id = requiredString(data.id, 'id')
  const classification = requiredString(data.classification, 'classification')
  if (!classifications.has(classification)) throw new Error('会议响应 classification 无效')
  return {
    id,
    project_id: nullableString(data.project_id, 'project_id'),
    started_at: requiredString(data.started_at, 'started_at'),
    ended_at: nullableString(data.ended_at, 'ended_at'),
    source_timezone: requiredString(data.source_timezone, 'source_timezone'),
    classification: classification as MeetingListItem['classification'],
    capture_state: status(data.capture_state, captureStates, 'capture_state'),
    sync_state: status(data.sync_state, syncStates, 'sync_state'),
    ingest_status: status(data.ingest_status, ingestStatuses, 'ingest_status'),
    audio_count: nonNegativeInteger(data.audio_count ?? 0, 'audio_count'),
    latest_task: parseLatestTask(data.latest_task),
    requires_review: data.requires_review === true,
    updated_at: requiredString(data.updated_at, 'updated_at'),
  }
}

function parseAudio(value: unknown): MeetingAudio {
  const data = record(value, '音频文件格式无效')
  const duration = data.duration_ms
  return {
    id: requiredString(data.id, 'audio_files.id'),
    meeting_id: requiredString(data.meeting_id, 'audio_files.meeting_id'),
    original_filename: requiredString(data.original_filename, 'audio_files.original_filename'),
    content_type: requiredString(data.content_type, 'audio_files.content_type'),
    size_bytes: nonNegativeInteger(data.size_bytes, 'audio_files.size_bytes'),
    duration_ms: duration === null ? null : nonNegativeInteger(duration, 'audio_files.duration_ms'),
    sha256: requiredString(data.sha256, 'audio_files.sha256'),
    created_at: requiredString(data.created_at, 'audio_files.created_at'),
  }
}

export function parseMeetingList(value: unknown): MeetingListResult {
  const data = record(value, '会议列表响应不是对象')
  if (!Array.isArray(data.items)) throw new Error('会议列表响应缺少 items')
  const nextCursor = data.next_cursor
  if (nextCursor !== null && nextCursor !== undefined && (typeof nextCursor !== 'string' || !nextCursor)) {
    throw new Error('会议列表响应 next_cursor 无效')
  }
  return {
    items: data.items.map(parseMeetingCore),
    next_cursor: nextCursor ?? null,
  }
}

export function parseMeeting(value: unknown): Meeting {
  const data = record(value, '会议详情响应不是对象')
  if (!Array.isArray(data.audio_files) || !Array.isArray(data.participant_refs)) {
    throw new Error('会议详情响应缺少音频或参与者字段')
  }
  const core = parseMeetingCore({ ...data, audio_count: 0, latest_task: null, requires_review: false })
  return {
    ...core,
    vault_id: requiredString(data.vault_id, 'vault_id'),
    source_type: requiredString(data.source_type, 'source_type'),
    capture_device_id: requiredString(data.capture_device_id, 'capture_device_id'),
    client_version: requiredString(data.client_version, 'client_version'),
    participant_refs: data.participant_refs,
    audio_files: data.audio_files.map(parseAudio),
    row_version: nonNegativeInteger(data.row_version, 'row_version'),
    created_at: requiredString(data.created_at, 'created_at'),
  }
}

export function parseMeetingStatus(value: unknown): MeetingStatus {
  const data = record(value, '会议状态响应不是对象')
  return {
    meeting_id: requiredString(data.meeting_id, 'meeting_id'),
    capture_state: status(data.capture_state, captureStates, 'capture_state'),
    sync_state: status(data.sync_state, syncStates, 'sync_state'),
    ingest_status: status(data.ingest_status, ingestStatuses, 'ingest_status'),
    display_status: requiredString(data.display_status, 'display_status'),
    latest_task: parseLatestTask(data.latest_task),
    requires_review: data.requires_review === true,
    row_version: nonNegativeInteger(data.row_version, 'row_version'),
    updated_at: requiredString(data.updated_at, 'updated_at'),
  }
}

export function mergeMeetings(current: MeetingListItem[], incoming: MeetingListItem[]) {
  const meetings = new Map(current.map((item) => [item.id, item]))
  for (const item of incoming) meetings.set(item.id, item)
  return [...meetings.values()]
}

export function formatBytes(value: number) {
  if (value < 1024) return `${value} B`
  if (value < 1024 ** 2) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / 1024 ** 2).toFixed(1)} MB`
}

export function formatDuration(durationMs: number | null) {
  if (durationMs === null) return '未提供'
  const seconds = Math.floor(durationMs / 1000)
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}
