import { invoke } from '@tauri-apps/api/core'
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { canCreateAnalysis, parseAnalysisJob, restoreAnalysisJob, saveAnalysisJob } from '../domain/analysis'
import { recordingAudioUrl, TRANSCRIPTION_STATUS_LABELS } from '../domain/recording'
import type {
  AudioRecord,
  TranscriptSegment,
  TranscriptionJob,
  TranscriptionStatus,
} from '../domain/recording'
import type { Person, PersonPage } from '../domain/people'

const STATUS_LABELS = TRANSCRIPTION_STATUS_LABELS
const ACTIVE_STATUSES = new Set<TranscriptionStatus>([
  'queued',
  'submitting',
  'running',
  'retrying',
])

type SpeakerSummary = {
  speaker_label: string
  person_id: string | null
  person_display_name: string | null
  segment_count: number
  first_appeared_at_ms: number
  last_appeared_at_ms: number
  version: number
}

type SpeakerListResponse = {
  items: SpeakerSummary[]
}

type MeetingScope = {
  project_id: string | null
  classification: 'L0' | 'L1' | 'L2' | 'L3'
}

function parseMeetingScope(value: unknown): MeetingScope {
  if (!value || typeof value !== 'object') throw new Error('会议范围读取失败')
  const data = value as Record<string, unknown>
  if (!['L0', 'L1', 'L2', 'L3'].includes(String(data.classification))) {
    throw new Error('会议密级无效')
  }
  return {
    project_id: typeof data.project_id === 'string' && data.project_id ? data.project_id : null,
    classification: data.classification as MeetingScope['classification'],
  }
}

function errorDetails(reason: unknown) {
  const raw = reason instanceof Error ? reason.message : String(reason)
  const parts = raw.split('|')
  return {
    code: parts.length >= 4 ? parts[0] : null,
    message: parts.length >= 4 ? parts.slice(3).join('|') : raw,
  }
}

function isStatus(value: unknown): value is TranscriptionStatus {
  return typeof value === 'string' && value in STATUS_LABELS
}

function parseJob(value: unknown, fallback: AudioRecord): TranscriptionJob {
  if (!value || typeof value !== 'object') throw new Error('任务接口返回内容为空')
  const data = value as Record<string, unknown>
  const status = data.transcription_status ?? data.status
  if (!isStatus(status)) throw new Error('任务接口返回了未知状态')
  return {
    job_id: String(data.job_id ?? data.id ?? fallback.job_id ?? ''),
    meeting_id: String(data.meeting_id ?? fallback.meeting_id),
    audio_id: String(data.audio_id ?? fallback.audio_id ?? ''),
    status,
    created_at: String(data.created_at ?? fallback.created_at),
    updated_at: String(data.updated_at ?? fallback.updated_at ?? ''),
    error_code:
      typeof data.error_code === 'string'
        ? data.error_code
        : fallback.transcription_error_code,
    error_message:
      typeof data.error_message === 'string'
        ? data.error_message
        : fallback.transcription_error_message,
  }
}

function parseSegments(value: unknown): {
  fullText: string
  segments: TranscriptSegment[]
} {
  if (!value || typeof value !== 'object') return { fullText: '', segments: [] }
  const data = value as Record<string, unknown>
  const rawSegments = Array.isArray(data.segments)
    ? data.segments
    : Array.isArray(data.items)
      ? data.items
      : []
  const unique = new Map<string, TranscriptSegment>()
  let invalidSegments = 0
  for (const raw of rawSegments) {
    if (!raw || typeof raw !== 'object') {
      invalidSegments += 1
      continue
    }
    const item = raw as Record<string, unknown>
    if (
      typeof item.segment_id !== 'string' ||
      typeof item.meeting_id !== 'string' ||
      typeof item.audio_id !== 'string' ||
      typeof item.job_id !== 'string' ||
      typeof item.sequence !== 'number' ||
      typeof item.start_ms !== 'number' ||
      typeof item.end_ms !== 'number' ||
      typeof item.text !== 'string'
    ) {
      invalidSegments += 1
      continue
    }
    unique.set(item.segment_id, {
      segment_id: item.segment_id,
      meeting_id: item.meeting_id,
      audio_id: item.audio_id,
      job_id: item.job_id,
      sequence: item.sequence,
      start_ms: item.start_ms,
      end_ms: item.end_ms,
      // MiMo may omit diarization. The server exposes the same stable derived
      // anonymous label, without changing the original ASR speaker value.
      speaker:
        typeof item.speaker === 'string' && item.speaker.trim()
          ? item.speaker
          : 'speaker_1',
      text: item.text,
      confidence: typeof item.confidence === 'number' ? item.confidence : null,
      // Older, still-controlled transcript records predate the response hash
      // field. They remain readable; relationship creation computes a fresh
      // SHA-256 from the selected text and the server verifies it again.
      source_content_hash:
        typeof item.source_content_hash === 'string'
          ? item.source_content_hash
          : '',
    })
  }
  if (rawSegments.length > 0 && invalidSegments === rawSegments.length) {
    throw new Error('逐字稿字段缺失或格式错误，请刷新后重试')
  }
  const segments = [...unique.values()].sort((a, b) => a.sequence - b.sequence)
  return {
    fullText:
      typeof data.full_text === 'string'
        ? data.full_text
        : segments.map((segment) => segment.text).join('\n'),
    segments,
  }
}

function formatTime(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  if (!query) return text
  const lower = text.toLocaleLowerCase()
  const needle = query.toLocaleLowerCase()
  const parts: Array<{ text: string; hit: boolean }> = []
  let cursor = 0
  while (cursor < text.length) {
    const index = lower.indexOf(needle, cursor)
    if (index < 0) {
      parts.push({ text: text.slice(cursor), hit: false })
      break
    }
    if (index > cursor) parts.push({ text: text.slice(cursor, index), hit: false })
    parts.push({ text: text.slice(index, index + query.length), hit: true })
    cursor = index + query.length
  }
  return parts.map((part, index) => (
    <Fragment key={`${index}-${part.text}`}>
      {part.hit ? <mark>{part.text}</mark> : part.text}
    </Fragment>
  ))
}

export function TranscriptPage() {
  const { meetingId = '' } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const audioRef = useRef<HTMLAudioElement>(null)
  const segmentRefs = useRef(new Map<string, HTMLElement>())
  const pollStartedAt = useRef(0)
  const networkFailures = useRef(0)
  const [record, setRecord] = useState<AudioRecord | null>(null)
  const [job, setJob] = useState<TranscriptionJob | null>(null)
  const [segments, setSegments] = useState<TranscriptSegment[]>([])
  const [fullText, setFullText] = useState('')
  const [activeSegmentId, setActiveSegmentId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [matchIndex, setMatchIndex] = useState(-1)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [error, setError] = useState<{ code: string | null; message: string } | null>(null)
  const [audioMissing, setAudioMissing] = useState(false)
  const [creatingAnalysis, setCreatingAnalysis] = useState(false)
  const [speakers, setSpeakers] = useState<SpeakerSummary[]>([])
  const [identityOpen, setIdentityOpen] = useState(false)
  const [identityBusy, setIdentityBusy] = useState(false)
  const [people, setPeople] = useState<Person[]>([])
  const [peopleKeyword, setPeopleKeyword] = useState('')
  const [newPersonName, setNewPersonName] = useState('')

  const matches = useMemo(
    () =>
      query.trim()
        ? segments.filter((segment) =>
            segment.text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
          )
        : [],
    [query, segments],
  )

  const loadTranscript = useCallback(async () => {
    const value = await invoke<unknown>('get_meeting_transcript', { meetingId })
    const parsed = parseSegments(value)
    setSegments(parsed.segments)
    setFullText(parsed.fullText)
  }, [meetingId])

  const loadSpeakers = useCallback(async () => {
    const data = await invoke<SpeakerListResponse>('list_meeting_speakers', { meetingId })
    setSpeakers(data.items)
  }, [meetingId])

  const loadMeetingScope = useCallback(async () => {
    return parseMeetingScope(await invoke<unknown>('get_meeting', { meetingId }))
  }, [meetingId])

  const refreshJob = useCallback(async (target: AudioRecord, fetchTranscript = true) => {
    const jobId = target.job_id ?? target.transcription_task_id
    if (!jobId) throw new Error('该音频记录缺少 job_id，无法查询转写状态')
    const value = await invoke<unknown>('get_transcription_job', { jobId })
    const next = parseJob(value, target)
    setJob(next)
    setError(null)
    networkFailures.current = 0
    if (next.status === 'succeeded' && fetchTranscript) await loadTranscript()
    return next
  }, [loadTranscript])

  useEffect(() => {
    let cancelled = false
    async function restore() {
      setLoading(true)
      try {
        const records = await invoke<AudioRecord[]>('list_audio_files')
        const found = records.find((item) => item.meeting_id === meetingId)
        if (!found) throw new Error('本地没有找到该会议的音频记录')
        if (cancelled) return
        setRecord(found)
        const jobId = found.job_id ?? found.transcription_task_id
        if (!jobId) throw new Error('音频已保存，但服务端尚未返回 job_id')
        await refreshJob(found)
      } catch (reason) {
        if (!cancelled) setError(errorDetails(reason))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void restore()
    return () => {
      cancelled = true
    }
  }, [meetingId, refreshJob])

  useEffect(() => { void loadSpeakers().catch(() => undefined) }, [loadSpeakers])

  useEffect(() => {
    if (!record || !job || !ACTIVE_STATUSES.has(job.status)) return
    let cancelled = false
    let timer = 0
    if (!pollStartedAt.current) pollStartedAt.current = Date.now()
    const schedule = () => {
      const elapsed = Date.now() - pollStartedAt.current
      const base = elapsed < 30_000 ? 2_000 : 5_000
      const delay = Math.min(10_000, base * 2 ** networkFailures.current)
      timer = window.setTimeout(poll, delay)
    }
    const poll = async () => {
      try {
        const next = await refreshJob(record)
        if (!cancelled && ACTIVE_STATUSES.has(next.status)) schedule()
      } catch (reason) {
        networkFailures.current = Math.min(networkFailures.current + 1, 3)
        if (!cancelled) {
          setError(errorDetails(reason))
          schedule()
        }
      }
    }
    schedule()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [record, job, refreshJob])

  const seekTo = useCallback((segment: TranscriptSegment) => {
    const audio = audioRef.current
    if (!audio || audioMissing) return
    const target = Math.max(0, segment.start_ms / 1000)
    audio.currentTime = Number.isFinite(audio.duration)
      ? Math.min(target, audio.duration)
      : target
    setActiveSegmentId(segment.segment_id)
    void audio.play().catch(() => undefined)
  }, [audioMissing])

  useEffect(() => {
    const targetId = searchParams.get('segment_id')
    if (!targetId || segments.length === 0) return
    const segment = segments.find((item) => item.segment_id === targetId)
    if (!segment) {
      setError({ code: 'ANALYSIS_SOURCE_INVALID', message: `来源分段 ${targetId} 不存在，无法定位` })
      return
    }
    setActiveSegmentId(segment.segment_id)
    segmentRefs.current.get(segment.segment_id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    seekTo(segment)
  }, [searchParams, seekTo, segments])

  function syncActiveSegment() {
    const milliseconds = (audioRef.current?.currentTime ?? 0) * 1000
    const active = segments.find(
      (segment) => milliseconds >= segment.start_ms && milliseconds < segment.end_ms,
    )
    setActiveSegmentId(active?.segment_id ?? null)
  }
  const selectedSegment = segments.find((segment) => segment.segment_id === activeSegmentId) ?? null
  const selectedSpeaker = useMemo(() => {
    const speakerLabel = selectedSegment?.speaker
    if (!speakerLabel) return null

    const serverSummary = speakers.find((item) => item.speaker_label === speakerLabel)
    if (serverSummary) return serverSummary

    // Older servers can return transcript segments before their speaker-summary
    // endpoint understands the derived anonymous label. Keep the UI available
    // for the selected real segment; confirmation remains server-authoritative.
    const matchingSegments = segments.filter((item) => item.speaker === speakerLabel)
    return {
      speaker_label: speakerLabel,
      person_id: null,
      person_display_name: null,
      segment_count: matchingSegments.length,
      first_appeared_at_ms: Math.min(...matchingSegments.map((item) => item.start_ms)),
      last_appeared_at_ms: Math.max(...matchingSegments.map((item) => item.end_ms)),
      version: 1,
    }
  }, [selectedSegment, segments, speakers])

  async function openIdentity() {
    if (!selectedSpeaker) return
    try {
      const scope = await loadMeetingScope()
      const page = await invoke<PersonPage>('list_people', {
        keyword: peopleKeyword || undefined,
        projectId: scope.project_id ?? undefined,
        classification: scope.classification,
        limit: 20,
      })
      setPeople(page.items)
      setPeopleKeyword('')
      setNewPersonName('')
      setIdentityOpen(true)
    } catch {
      setError({ code: 'PEOPLE_LOAD_FAILED', message: '读取人物列表失败，请重试。' })
    }
  }
  async function searchPeople() {
    try {
      const scope = await loadMeetingScope()
      const page = await invoke<PersonPage>('list_people', {
        keyword: peopleKeyword.trim() || undefined,
        projectId: scope.project_id ?? undefined,
        classification: scope.classification,
        limit: 20,
      })
      setPeople(page.items)
    } catch {
      setError({ code: 'PEOPLE_LOAD_FAILED', message: '读取人物列表失败，请重试。' })
    }
  }

  async function createPersonForIdentity() {
    const displayName = newPersonName.trim()
    if (!displayName || identityBusy) return
    setIdentityBusy(true)
    try {
      const scope = await loadMeetingScope()
      const person = await invoke<Person>('create_person', {
        payload: {
          display_name: displayName,
          project_id: scope.project_id,
          classification: scope.classification,
        },
      })
      // Keep the operation lock while binding. Calling bindIdentity after
      // scheduling `setIdentityBusy(false)` used the current render's stale
      // `true` value, so a freshly created person was never actually bound.
      await bindIdentity(person.id, true)
    } catch {
      setError({ code: 'PERSON_CREATE_FAILED', message: '创建人物失败，请重试。' })
    } finally {
      // Also release the lock when creation itself fails before bindIdentity
      // has a chance to run its own finally block.
      setIdentityBusy(false)
    }
  }

  async function bindIdentity(personId: string | null, continueBusy = false) {
    if (!selectedSpeaker || (identityBusy && !continueBusy)) return
    setIdentityBusy(true)
    try {
      if (personId) {
        const command = selectedSpeaker.person_id
          ? 'rebind_speaker_identity'
          : 'confirm_speaker_identity'
        await invoke(command, {
          meetingId,
          speakerLabel: selectedSpeaker.speaker_label,
          personId,
          expectedVersion: selectedSpeaker.version,
        })
      } else {
        await invoke('unbind_speaker_identity', {
          meetingId,
          speakerLabel: selectedSpeaker.speaker_label,
          expectedVersion: selectedSpeaker.version,
        })
      }
      await loadSpeakers()
      setIdentityOpen(false)
    } catch (reason) {
      const raw = String(reason)
      const conflict = raw.includes('VERSION_CONFLICT') || raw.includes('|409|')
      setError({
        code: conflict ? 'VERSION_CONFLICT' : 'IDENTITY_OPERATION_FAILED',
        message: conflict ? '数据已被更新，请刷新后重试。' : '身份操作失败，请重试。',
      })
    } finally {
      setIdentityBusy(false)
    }
  }

  function jumpMatch(direction: 1 | -1) {
    if (!matches.length) return
    const next = (matchIndex + direction + matches.length) % matches.length
    setMatchIndex(next)
    const segment = matches[next]
    segmentRefs.current.get(segment.segment_id)?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    })
    seekTo(segment)
  }

  async function manualRefresh() {
    if (!record || refreshing) return
    setRefreshing(true)
    try {
      await refreshJob(record)
    } catch (reason) {
      setError(errorDetails(reason))
    } finally {
      setRefreshing(false)
    }
  }

  async function retry() {
    if (!job || job.status !== 'failed' || retrying) return
    if (!window.confirm('重新转写可能产生 ASR 调用费用，确认继续吗？')) return
    setRetrying(true)
    try {
      const value = await invoke<unknown>('retry_transcription_job', {
        jobId: job.job_id,
      })
      const next = parseJob(value, record!)
      pollStartedAt.current = Date.now()
      networkFailures.current = 0
      setJob(next)
      setError(null)
    } catch (reason) {
      setError(errorDetails(reason))
    } finally {
      setRetrying(false)
    }
  }

  async function generateAnalysis() {
    if (!canCreateAnalysis(job?.status, fullText) || creatingAnalysis) return
    const existing = restoreAnalysisJob(meetingId)
    if (existing) {
      navigate(`/meetings/${meetingId}/analysis`)
      return
    }
    if (!window.confirm('生成会议分析将调用真实大模型，确认继续吗？')) return
    setCreatingAnalysis(true)
    try {
      const value = await invoke<unknown>('create_meeting_analysis', { meetingId })
      const next = parseAnalysisJob(value, meetingId)
      saveAnalysisJob(next)
      setError(null)
      navigate(`/meetings/${meetingId}/analysis`)
    } catch (reason) {
      setError(errorDetails(reason))
    } finally {
      setCreatingAnalysis(false)
    }
  }

  if (loading) return <section className="page"><div className="placeholder">正在恢复转写任务…</div></section>

  return (
    <section className="page transcript-page">
      <div className="eyebrow">Transcript</div>
      <h1>会议逐字稿</h1>
      <p className="meeting-id">会议 ID：{meetingId}</p>
      <Link to="/recording">返回录音与上传</Link>

      {error && (
        <div className="error-banner" role="alert">
          {error.code && <strong>{error.code}：</strong>}
          {error.message}
        </div>
      )}

      <div className="transcript-summary">
        <div>
          <span className={`transcription-status status-${job?.status ?? 'unknown'}`}>
            {job ? STATUS_LABELS[job.status] : '任务信息不可用'}
          </span>
          <h2>{record?.filename ?? '本地音频不可用'}</h2>
          {job?.updated_at && <small>更新时间：{new Date(job.updated_at).toLocaleString('zh-CN')}</small>}
        </div>
        <div className="summary-actions">
          <button
            type="button"
            disabled={!canCreateAnalysis(job?.status, fullText) || creatingAnalysis}
            title={!canCreateAnalysis(job?.status, fullText) ? '仅转写成功且逐字稿非空时可生成分析' : undefined}
            onClick={generateAnalysis}
          >
            {creatingAnalysis ? '正在创建分析…' : restoreAnalysisJob(meetingId) ? '查看会议分析' : '生成会议分析'}
          </button>
          <button type="button" disabled={refreshing} onClick={manualRefresh}>
            {refreshing ? '刷新中…' : '刷新'}
          </button>
          {job?.status === 'failed' && (
            <button className="danger-button" type="button" disabled={retrying} onClick={retry}>
              {retrying ? '正在重新提交…' : '重新转写'}
            </button>
          )}
        </div>
      </div>

      {record && !audioMissing ? (
        <audio
          ref={audioRef}
          controls
          preload="metadata"
          src={recordingAudioUrl(record)}
          onTimeUpdate={syncActiveSegment}
          onSeeked={syncActiveSegment}
          onError={() => setAudioMissing(true)}
        />
      ) : (
        <div className="empty-state">本地音频文件不存在，无法播放和定位。</div>
      )}

      {selectedSpeaker && (
        <section className="meeting-detail-section speaker-identity-panel">
          <h2>说话人身份</h2>
          <p>
            {selectedSpeaker.speaker_label} · {selectedSpeaker.segment_count} 段 ·{' '}
            {formatTime(selectedSpeaker.first_appeared_at_ms)} -{' '}
            {formatTime(selectedSpeaker.last_appeared_at_ms)}
          </p>
          {selectedSpeaker.person_display_name ? (
            <p>已确认：{selectedSpeaker.person_display_name}</p>
          ) : (
            <p>尚未确认身份</p>
          )}
          <button type="button" disabled={identityBusy} onClick={() => void openIdentity()}>
            {selectedSpeaker.person_display_name ? '改绑人物' : '确认说话人身份'}
          </button>
          {selectedSpeaker.person_id && (
            <button type="button" disabled={identityBusy} onClick={() => void bindIdentity(null)}>
              解除身份
            </button>
          )}
        </section>
      )}

      {identityOpen && selectedSpeaker && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="确认说话人身份">
          <div className="candidate-editor identity-dialog">
            <h2>确认说话人身份</h2>
            <p>本次确认将应用于当前会议中该说话人的全部分段，不会修改原始 ASR speaker 字段。</p>
            <label>
              搜索已有人员
              <input value={peopleKeyword} onChange={(event) => setPeopleKeyword(event.target.value)} />
            </label>
            <button type="button" disabled={identityBusy} onClick={() => void searchPeople()}>
              搜索
            </button>
            <div className="identity-person-options">
              {people.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  disabled={identityBusy}
                  onClick={() => void bindIdentity(person.id)}
                >
                  {person.display_name}
                </button>
              ))}
              {!people.length && <p className="empty-state">没有匹配的人物。</p>}
            </div>
            <label>
              快速创建人物
              <input value={newPersonName} onChange={(event) => setNewPersonName(event.target.value)} />
            </label>
            <button
              type="button"
              disabled={identityBusy || !newPersonName.trim()}
              onClick={() => void createPersonForIdentity()}
            >
              创建并确认
            </button>
            <button type="button" disabled={identityBusy} onClick={() => setIdentityOpen(false)}>
              取消
            </button>
          </div>
        </div>
      )}

      {job?.status === 'succeeded' && (
        <>
          <section className="full-transcript">
            <h2>完整逐字稿</h2>
            {fullText ? <p><HighlightedText text={fullText} query={query.trim()} /></p> : <div className="empty-state">服务端尚未返回逐字稿内容。</div>}
          </section>

          <div className="transcript-search">
            <input
              aria-label="逐字稿关键词"
              placeholder="搜索中文、英文或数字"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setMatchIndex(-1)
              }}
            />
            <span>{query ? `${matches.length} 条匹配` : '输入关键词搜索'}</span>
            <button type="button" disabled={!matches.length} onClick={() => jumpMatch(-1)}>上一条</button>
            <button type="button" disabled={!matches.length} onClick={() => jumpMatch(1)}>下一条</button>
          </div>

          <div className="transcript-segments">
            {segments.length === 0 ? (
              <div className="empty-state">没有可展示的分段逐字稿。</div>
            ) : segments.map((segment) => (
              <article
                key={segment.segment_id}
                ref={(element) => {
                  if (element) segmentRefs.current.set(segment.segment_id, element)
                  else segmentRefs.current.delete(segment.segment_id)
                }}
                className={`transcript-segment ${activeSegmentId === segment.segment_id ? 'active' : ''}`}
                onClick={() => seekTo(segment)}
              >
                <div className="segment-meta">
                  <span>[{formatTime(segment.start_ms)} - {formatTime(segment.end_ms)}]</span>
                  <strong>{segment.speaker ?? '未知说话人'}</strong>
                  {segment.confidence !== null && <span>置信度 {(segment.confidence * 100).toFixed(1)}%</span>}
                </div>
                <div className="segment-meta">
                  <span>分段 ID：<code>{segment.segment_id}</code></span>
                  <span>
                    来源哈希：
                    <code>{segment.source_content_hash || '旧记录未提供'}</code>
                  </span>
                </div>
                <p><HighlightedText text={segment.text} query={query.trim()} /></p>
              </article>
            ))}
          </div>
        </>
      )}

      {job && ACTIVE_STATUSES.has(job.status) && (
        <div className="empty-state">转写处理中，客户端会自动更新状态，轮询不会创建新的 ASR 请求。</div>
      )}
      {job?.status === 'failed' && (
        <div className="empty-state">
          转写失败：{job.error_code ? `${job.error_code} · ` : ''}{job.error_message ?? '服务端未提供失败原因'}
        </div>
      )}
    </section>
  )
}
