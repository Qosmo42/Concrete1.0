import { controlledResourceUrl } from './controlledResource'

export const RECORDING_STATUSES = [
  'recording',
  'paused',
  'sealed',
  'uploading',
  'processing',
  'ready',
  'failed',
] as const

export type RecordingStatus = (typeof RECORDING_STATUSES)[number]
export type CaptureStatus = 'idle' | RecordingStatus
export type UploadStatus = 'pending' | 'uploading' | 'succeeded' | 'failed'
export type TranscriptionStatus =
  | 'queued'
  | 'submitting'
  | 'running'
  | 'retrying'
  | 'succeeded'
  | 'failed'

export const TRANSCRIPTION_STATUS_LABELS: Record<TranscriptionStatus, string> = {
  queued: '等待转写',
  submitting: '正在提交语音识别',
  running: '正在识别',
  retrying: '转写重试中',
  succeeded: '转写完成',
  failed: '转写失败',
}

export const RECORDING_STATUS_LABELS: Record<CaptureStatus, string> = {
  idle: '等待录音',
  recording: '录音中',
  paused: '已暂停',
  sealed: '已封存',
  uploading: '上传中',
  processing: '处理中',
  ready: '已就绪',
  failed: '失败',
}

export interface StartRecordingResult {
  meeting_id: string
  local_path: string
  started_at: string
  sample_rate: number
  channels: number
  offline: boolean
  warning: string | null
}

export interface AudioDevice {
  id: string
  name: string
  is_default: boolean
}

export interface AudioRecord {
  meeting_id: string
  remote_created: boolean
  local_path: string
  filename: string
  created_at: string
  capture_device_id: string
  ended_at: string
  sealed: boolean
  size_bytes: number
  duration_seconds: number
  sample_rate: number
  channels: number
  sha256: string
  idempotency_key: string
  upload_status: UploadStatus
  error_code: string | null
  error_message: string | null
  retryable: boolean
  audio_id: string | null
  transcription_task_id: string | null
  job_id: string | null
  transcription_status: TranscriptionStatus
  transcription_error_code: string | null
  transcription_error_message: string | null
  updated_at: string
  idempotent_replay: boolean
}

/**
 * 会议音频只通过 Rust 受控协议按幂等键读取，前端不会将本地绝对路径交给 WebView。
 */
export function recordingAudioUrl(record: Pick<AudioRecord, 'idempotency_key'>) {
  return controlledResourceUrl(record.idempotency_key, 'recording-audio')
}

export interface TranscriptSegment {
  segment_id: string
  meeting_id: string
  audio_id: string
  job_id: string
  sequence: number
  start_ms: number
  end_ms: number
  speaker: string | null
  text: string
  confidence: number | null
  source_content_hash: string
}

export interface TranscriptionJob {
  job_id: string
  meeting_id: string
  audio_id: string
  status: TranscriptionStatus
  created_at: string
  updated_at: string
  error_code: string | null
  error_message: string | null
}
