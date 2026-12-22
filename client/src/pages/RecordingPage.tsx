import { invoke } from '@tauri-apps/api/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  type AudioDevice,
  type AudioRecord,
  type CaptureStatus,
  RECORDING_STATUS_LABELS,
  recordingAudioUrl,
  TRANSCRIPTION_STATUS_LABELS,
  type StartRecordingResult,
  type TranscriptionStatus,
} from '../domain/recording'

const ACTIVE_TRANSCRIPTION_STATUSES = new Set<TranscriptionStatus>([
  'queued',
  'submitting',
  'running',
  'retrying',
])

function errorText(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return message.split('|').at(-1) || message
}

function formatDuration(seconds: number) {
  const value = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`
}

function formatCreatedAt(value: string) {
  if (!value) return '未知时间'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN')
}

function uploadStatusLabel(record: AudioRecord) {
  if (record.error_code === 'MEETING_SYNC_PENDING') return '等待同步'
  return {
    pending: '等待上传',
    uploading: '上传中',
    succeeded: '上传成功',
    failed: '上传失败',
  }[record.upload_status]
}

export function RecordingPage() {
  const [status, setStatus] = useState<CaptureStatus>('idle')
  const [session, setSession] = useState<StartRecordingResult | null>(null)
  const [record, setRecord] = useState<AudioRecord | null>(null)
  const [history, setHistory] = useState<AudioRecord[]>([])
  const [devices, setDevices] = useState<AudioDevice[]>([])
  const [selectedDeviceId, setSelectedDeviceId] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const [busy, setBusy] = useState(false)
  const [deviceBusy, setDeviceBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const pollGeneration = useRef(0)

  async function refreshHistory() {
    const records = await invoke<AudioRecord[]>('list_audio_files')
    setHistory(records)
    if (records[0]) setRecord(records[0])
  }

  async function refreshDevices() {
    setDeviceBusy(true)
    try {
      const result = await invoke<AudioDevice[]>('list_audio_devices')
      setDevices(result)
      const defaultDevice = result.find((device) => device.is_default) ?? result[0]
      setSelectedDeviceId((current) =>
        result.some((device) => device.id === current) ? current : defaultDevice?.id ?? '',
      )
      if (result.length === 0) setError('未检测到麦克风，请连接设备并检查 Windows 麦克风权限。')
    } catch (reason) {
      setDevices([])
      setError(errorText(reason))
    } finally {
      setDeviceBusy(false)
    }
  }

  useEffect(() => {
    Promise.all([
      refreshDevices(),
      refreshHistory().catch(() =>
        invoke<AudioRecord | null>('latest_upload').then((latest) => {
          if (latest) setRecord(latest)
        }),
      ),
    ]).catch(() => undefined)
  }, [])

  useEffect(() => {
    const generation = ++pollGeneration.current
    const timers = new Map<string, number>()
    const startedAt = new Map<string, number>()
    const failures = new Map<string, number>()

    for (const item of history) {
      const jobId = item.job_id ?? item.transcription_task_id
      if (!jobId || !ACTIVE_TRANSCRIPTION_STATUSES.has(item.transcription_status)) continue
      startedAt.set(jobId, Date.now())

      const poll = async () => {
        if (pollGeneration.current !== generation) return
        try {
          const value = await invoke<Record<string, unknown>>('get_transcription_job', { jobId })
          const rawStatus = value.transcription_status ?? value.status
          const status = typeof rawStatus === 'string'
            ? rawStatus as TranscriptionStatus
            : item.transcription_status
          failures.set(jobId, 0)
          setHistory((current) => {
            let changed = false
            const next = current.map((record) => {
              if ((record.job_id ?? record.transcription_task_id) !== jobId) return record
              const updatedAt = typeof value.updated_at === 'string'
                ? value.updated_at
                : record.updated_at
              if (record.transcription_status === status && record.updated_at === updatedAt) {
                return record
              }
              changed = true
              return { ...record, transcription_status: status, updated_at: updatedAt }
            })
            return changed ? next : current
          })
          if (!ACTIVE_TRANSCRIPTION_STATUSES.has(status)) return
        } catch {
          failures.set(jobId, Math.min((failures.get(jobId) ?? 0) + 1, 3))
        }
        const elapsed = Date.now() - (startedAt.get(jobId) ?? Date.now())
        const base = elapsed < 30_000 ? 2_000 : 5_000
        const delay = Math.min(10_000, base * 2 ** (failures.get(jobId) ?? 0))
        timers.set(jobId, window.setTimeout(poll, delay))
      }
      timers.set(jobId, window.setTimeout(poll, 2_000))
    }

    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer)
    }
  }, [history])

  useEffect(() => {
    if (status !== 'recording') return
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [status])

  const uploadLabel = useMemo(() => {
    if (!record) return '暂无上传记录'
    const labels = {
      pending: record.error_code === 'MEETING_SYNC_PENDING' ? '本地已保存 · 等待同步' : '等待上传',
      uploading: '上传中',
      succeeded: record.idempotent_replay ? '幂等重放成功' : '上传成功',
      failed: record.error_code === 'MEETING_SYNC_PENDING' ? '本地已保存 · 等待同步' : '上传失败',
    }
    return labels[record.upload_status]
  }, [record])

  async function start() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await invoke<StartRecordingResult>('start_recording', {
        deviceId: selectedDeviceId || null,
      })
      setSession(result)
      setElapsed(0)
      setStatus('recording')
      if (result.warning) setError(result.warning)
    } catch (reason) {
      setStatus('failed')
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }

  async function pause() {
    if (busy) return
    setBusy(true)
    try {
      await invoke('pause_recording')
      setStatus('paused')
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }

  async function resume() {
    if (busy) return
    setBusy(true)
    try {
      await invoke('resume_recording')
      setStatus('recording')
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }

  function applyUploadResult(result: AudioRecord) {
    setRecord(result)
    setStatus(result.upload_status === 'succeeded' ? 'processing' : 'ready')
    if (result.error_message) setError(result.error_message)
  }

  async function uploadPersistedRecord() {
    setStatus('uploading')
    setRecord((current) => current && { ...current, upload_status: 'uploading' })
    const uploaded = await invoke<AudioRecord>('retry_upload')
    applyUploadResult(uploaded)
    await refreshHistory()
  }

  async function stop() {
    if (busy) return
    setBusy(true)
    setError(null)
    setStatus('sealed')
    try {
      const result = await invoke<AudioRecord>('stop_recording')
      setRecord(result)
      await refreshHistory()
      if (result.upload_status === 'pending' && result.remote_created) {
        await uploadPersistedRecord()
      } else {
        applyUploadResult(result)
      }
    } catch (reason) {
      setStatus('failed')
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }

  async function retry() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await uploadPersistedRecord()
    } catch (reason) {
      setStatus('failed')
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }

  const isCapturing = status === 'recording' || status === 'paused'

  return (
    <section className="page recording-page">
      <div className="eyebrow">Capture &amp; upload</div>
      <h1>会议录音</h1>
      <p>选择 Windows 麦克风后录音，Tauri 会直接生成 WAV，完成校验并上传到知识库服务。</p>

      <div className="device-picker">
        <label htmlFor="audio-device">音频输入设备</label>
        <div>
          <select
            id="audio-device"
            value={selectedDeviceId}
            disabled={deviceBusy || busy || isCapturing}
            onChange={(event) => setSelectedDeviceId(event.target.value)}
          >
            {devices.length === 0 && <option value="">没有可用麦克风</option>}
            {devices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name}{device.is_default ? '（系统默认）' : ''}
              </option>
            ))}
          </select>
          <button type="button" disabled={deviceBusy || busy || isCapturing} onClick={refreshDevices}>
            {deviceBusy ? '检测中…' : '刷新设备'}
          </button>
        </div>
      </div>

      <div className="recorder-panel">
        <div className={`recording-indicator ${status}`}>
          <span className="recording-dot" />
          {RECORDING_STATUS_LABELS[status]}
        </div>
        <div className="recording-time">{formatDuration(elapsed)}</div>
        <div className="recording-actions">
          {!isCapturing && (
            <button
              className="primary-button"
              type="button"
              disabled={busy || devices.length === 0}
              onClick={start}
            >
              {busy ? '处理中…' : '开始录音'}
            </button>
          )}
          {status === 'recording' && (
            <button type="button" disabled={busy} onClick={pause}>暂停</button>
          )}
          {status === 'paused' && (
            <button type="button" disabled={busy} onClick={resume}>继续</button>
          )}
          {isCapturing && (
            <button className="danger-button" type="button" disabled={busy} onClick={stop}>
              结束并上传
            </button>
          )}
        </div>
      </div>

      {error && <div className="error-banner" role="alert">{error}</div>}

      {session && (
        <dl className="detail-grid">
          <div><dt>会议 ID</dt><dd>{session.meeting_id}</dd></div>
          <div><dt>记录模式</dt><dd>{session.offline ? '离线本地记录' : '服务端会议已创建'}</dd></div>
          <div><dt>采样参数</dt><dd>{session.sample_rate} Hz / {session.channels} 声道</dd></div>
          <div className="wide"><dt>本地 WAV</dt><dd>{session.local_path}</dd></div>
        </dl>
      )}

      <div className={`upload-card upload-${record?.upload_status ?? 'empty'}`}>
        <div>
          <div className="eyebrow">Latest upload</div>
          <h2>{uploadLabel}</h2>
        </div>
        {(record?.upload_status === 'failed' || record?.upload_status === 'pending') && record.retryable && (
          <button type="button" disabled={busy} onClick={retry}>使用原幂等键重试</button>
        )}
        {record && (
          <dl className="detail-grid upload-details">
            <div><dt>文件</dt><dd>{record.filename}</dd></div>
            <div><dt>大小 / 时长</dt><dd>{formatBytes(record.size_bytes)} / {record.duration_seconds.toFixed(1)} 秒</dd></div>
            <div className="wide"><dt>SHA-256</dt><dd className="mono">{record.sha256}</dd></div>
            <div className="wide"><dt>幂等键</dt><dd className="mono">{record.idempotency_key}</dd></div>
            {record.audio_id && <div><dt>Audio ID</dt><dd>{record.audio_id}</dd></div>}
            {record.transcription_task_id && <div><dt>转写任务</dt><dd>{record.transcription_task_id}</dd></div>}
            <div><dt>上传状态</dt><dd>{uploadStatusLabel(record)}</dd></div>
            <div><dt>转写状态</dt><dd>{TRANSCRIPTION_STATUS_LABELS[record.transcription_status]}</dd></div>
            {record.transcription_status === 'failed' && (
              <div className="wide"><dt>转写失败原因</dt><dd>
                {record.transcription_error_code && `[${record.transcription_error_code}] `}
                {record.transcription_error_message || '服务端未返回失败原因'}
              </dd></div>
            )}
          </dl>
        )}
      </div>

      <section className="history-section">
        <div className="eyebrow">Local audio files</div>
        <h2>历史录音</h2>
        {history.length === 0 ? (
          <div className="placeholder">暂无本地录音。录音结束后会自动保存到这里。</div>
        ) : (
          <div className="audio-history">
            {history.map((item) => (
              <article className="audio-item" key={item.idempotency_key}>
                <div>
                  <strong>{item.filename}</strong>
                  <span>{formatCreatedAt(item.created_at)} · {formatDuration(item.duration_seconds)} · {formatBytes(item.size_bytes)}</span>
                  <span>
                    {item.sample_rate} Hz / {item.channels || 1} 声道
                  </span>
                  <span>
                    上传：{uploadStatusLabel(item)} · 转写：{TRANSCRIPTION_STATUS_LABELS[item.transcription_status]}
                  </span>
                  {item.transcription_status === 'failed' && (
                    <span className="error-text">
                      {item.transcription_error_code && `[${item.transcription_error_code}] `}
                      {item.transcription_error_message || '服务端未返回失败原因'}
                    </span>
                  )}
                </div>
                <audio controls preload="metadata" src={recordingAudioUrl(item)}>
                  当前系统不支持 WAV 播放。
                </audio>
                {(item.job_id || item.transcription_task_id) && (
                  <Link className="transcript-link" to={`/meetings/${item.meeting_id}/transcript`}>
                    查看逐字稿
                  </Link>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  )
}
