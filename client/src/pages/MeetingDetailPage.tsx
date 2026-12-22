import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  CAPTURE_STATE_LABELS,
  INGEST_STATUS_LABELS,
  SYNC_STATE_LABELS,
  TASK_STATUS_LABELS,
  formatBytes,
  formatDuration,
  parseMeeting,
  parseMeetingStatus,
  type Meeting,
  type MeetingStatus,
} from '../domain/meeting'

function safeError(reason: unknown) {
  const code = String(reason).split('|', 1)[0]
  if (code === 'RESOURCE_NOT_FOUND') return '会议不存在或当前无权访问。'
  if (code === 'NETWORK_ERROR') return '暂时无法连接会议服务，请稍后重试。'
  if (code === 'INVALID_RESPONSE') return '会议服务返回的数据格式无效，请稍后重试。'
  return '读取会议详情失败，请稍后重试。'
}

function formatDateTime(value: string | null) {
  if (!value) return '尚未结束'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '时间不可用' : date.toLocaleString('zh-CN')
}

export function MeetingDetailPage() {
  const { meetingId = '' } = useParams()
  const [meeting, setMeeting] = useState<Meeting | null>(null)
  const [status, setStatus] = useState<MeetingStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [related, setRelated] = useState({ reviews: 0, knowledge: 0, latestFailedTask: '' })
  const requestActive = useRef(false)

  const load = useCallback(async (manual = false) => {
    if (!meetingId || requestActive.current) return
    requestActive.current = true
    if (manual) setRefreshing(true)
    else setLoading(true)
    setError(null)
    try {
      const nextMeeting = parseMeeting(await invoke<unknown>('get_meeting', { meetingId }))
      const nextStatus = parseMeetingStatus(await invoke<unknown>('get_meeting_status', { meetingId }))
      if (nextMeeting.id !== nextStatus.meeting_id) throw new Error('INVALID_RESPONSE')
      setMeeting(nextMeeting)
      setStatus(nextStatus)
      try {
        const [candidateData, knowledgeData, taskData] = await Promise.all([
          invoke<{ items: { review_status: string }[] }>('list_analysis_candidates', { meetingId, reviewStatus: undefined, limit: 100 }),
          invoke<{ items: unknown[] }>('list_knowledge_objects', { meetingId, includeInactive: true, limit: 100 }),
          invoke<{ id: string, status: string }[]>('list_processing_tasks', { meetingId, limit: 100 }),
        ])
        setRelated({ reviews: candidateData.items.filter(item => item.review_status === 'needs_review').length, knowledge: knowledgeData.items.length, latestFailedTask: taskData.find(item => item.status === 'failed')?.id ?? '' })
      } catch {
        // The meeting itself remains usable if an optional navigation count is unavailable.
        setRelated({ reviews: 0, knowledge: 0, latestFailedTask: '' })
      }
    } catch (reason) {
      setError(safeError(reason))
    } finally {
      requestActive.current = false
      setLoading(false)
      setRefreshing(false)
    }
  }, [meetingId])

  useEffect(() => {
    setMeeting(null)
    setStatus(null)
    void load()
  }, [load])

  if (loading && !meeting) return <section className="page"><div className="placeholder">正在读取会议详情…</div></section>

  return (
    <section className="page meeting-detail-page">
      <div className="eyebrow">Meeting detail</div>
      <div className="page-heading-actions"><div><h1>会议详情</h1><p className="meeting-id">会议 ID：{meetingId}</p></div><button type="button" disabled={refreshing} onClick={() => void load(true)}>{refreshing ? '刷新中…' : '刷新状态'}</button></div>
      <Link to="/meetings">返回会议列表</Link>

      {error && <div className="error-banner" role="alert">{error}<button type="button" disabled={loading || refreshing} onClick={() => void load(true)}>重试</button></div>}
      {meeting && status && <>
        <section className="meeting-detail-section">
          <h2>会议元数据</h2>
          <dl className="detail-grid">
            <div className="wide"><dt>会议 ID</dt><dd className="mono">{meeting.id}</dd></div>
            <div><dt>开始时间</dt><dd>{formatDateTime(meeting.started_at)}</dd></div>
            <div><dt>结束时间</dt><dd>{formatDateTime(meeting.ended_at)}</dd></div>
            <div><dt>时区</dt><dd>{meeting.source_timezone}</dd></div>
            <div><dt>密级</dt><dd><span className="classification-badge">{meeting.classification}</span></dd></div>
            <div><dt>录制状态</dt><dd>{CAPTURE_STATE_LABELS[status.capture_state]}</dd></div>
            <div><dt>同步状态</dt><dd>{SYNC_STATE_LABELS[status.sync_state]}</dd></div>
            <div><dt>入库状态</dt><dd>{INGEST_STATUS_LABELS[status.ingest_status]}</dd></div>
            <div><dt>人工审核</dt><dd>{status.requires_review ? '需要人工审核' : '当前无需人工审核'}</dd></div>
          </dl>
        </section>

        <section className="meeting-detail-section"><h2>关联处理</h2><dl className="detail-grid"><div><dt>待审核候选</dt><dd>{related.reviews}</dd></div><div><dt>正式知识</dt><dd>{related.knowledge}</dd></div><div><dt>最新失败任务</dt><dd>{related.latestFailedTask || '无'}</dd></div></dl><nav className="meeting-actions"><Link to={`/reviews?meeting_id=${encodeURIComponent(meeting.id)}`}>进入审核中心</Link><Link to={`/knowledge?meeting_id=${encodeURIComponent(meeting.id)}`}>进入正式知识中心</Link><Link to={`/tasks?meeting_id=${encodeURIComponent(meeting.id)}`}>进入任务中心</Link></nav></section>

        <section className="meeting-detail-section">
          <h2>音频文件</h2>
          {meeting.audio_files.length === 0 ? <div className="empty-state">该会议暂无已上传的音频文件。</div> : <div className="meeting-audio-list">{meeting.audio_files.map((audio) => <article className="meeting-audio" key={audio.id}><strong>{audio.original_filename}</strong><span>大小：{formatBytes(audio.size_bytes)}</span><span>时长：{formatDuration(audio.duration_ms)}</span><span>格式：{audio.content_type}</span></article>)}</div>}
        </section>

        <section className="meeting-detail-section">
          <h2>最新处理任务</h2>
          {status.latest_task ? <dl className="detail-grid"><div><dt>任务类型</dt><dd>{status.latest_task.task_type}</dd></div><div><dt>任务状态</dt><dd>{TASK_STATUS_LABELS[status.latest_task.status]}</dd></div><div><dt>进度</dt><dd>{status.latest_task.progress}%</dd></div><div><dt>任务 ID</dt><dd className="mono">{status.latest_task.task_id}</dd></div></dl> : <div className="empty-state">该会议暂无处理任务。</div>}
        </section>

        <nav className="meeting-actions" aria-label="会议操作">
          <Link to={`/meetings/${encodeURIComponent(meeting.id)}/transcript`}>查看逐字稿</Link>
          <Link to={`/meetings/${encodeURIComponent(meeting.id)}/analysis`}>查看分析结果</Link>
          <Link to={`/meetings/${encodeURIComponent(meeting.id)}/analysis#formal-knowledge`}>查看正式知识</Link>
          <Link to="/qa">进入知识问答</Link>
        </nav>
      </>}
    </section>
  )
}
