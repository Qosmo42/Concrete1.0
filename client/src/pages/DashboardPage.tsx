import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorNotice } from '../components/PageFeedback'
import { StatusCardGrid } from '../components/StatusCardGrid'
import { DigitalAvatarLauncher } from '../components/DigitalAvatarLauncher'
import type { StatusCard } from '../components/StatusCardGrid'

type DashboardReminder = {
  key: string
  count: number
  target: string
}

type RecentMeeting = {
  id: string
  started_at: string
}

type DashboardData = {
  recording_status: string
  recent_meetings: RecentMeeting[]
  pending_reviews: number
  formal_knowledge_count: number
  pending_index: number
  index_failed: number
  transcription_failed: number
  analysis_failed: number
  failed_tasks: number
  has_active_tasks: boolean
  reminders: DashboardReminder[]
}

function dashboardCards(data: DashboardData | null): StatusCard[] {
  if (!data) return []
  return [
    { id: 'pending-review', label: '待确认', count: data.pending_reviews, target: '/reviews?review_status=needs_review' },
    { id: 'pending-index', label: '待索引', count: data.pending_index, target: '/knowledge?index_status=queued' },
    { id: 'index-failed', label: '索引失败', count: data.index_failed, target: '/knowledge?index_status=failed' },
    { id: 'transcription-failed', label: '转写失败', count: data.transcription_failed, target: '/tasks?task_type=transcribe&status=failed' },
    { id: 'analysis-failed', label: '分析失败', count: data.analysis_failed, target: '/tasks?task_type=compile_meeting&status=failed' },
    { id: 'recent-meetings', label: '最近会议', count: data.recent_meetings.length, target: '/meetings' },
  ]
}

function ReminderList({ reminders }: { reminders: DashboardReminder[] }) {
  if (!reminders.length) return <EmptyState>当前没有需要你处理的提醒。</EmptyState>
  return (
    <ul className="dashboard-reminders">
      {reminders.map((item) => (
        <li key={item.key}>
          <Link to={item.target}>{item.key}：{item.count}</Link>
        </li>
      ))}
    </ul>
  )
}

function RecentMeetingList({ meetings }: { meetings: RecentMeeting[] }) {
  if (!meetings.length) return <EmptyState>暂无最近会议。</EmptyState>
  return (
    <div className="dashboard-meetings">
      {meetings.map((meeting) => (
        <Link
          className="dashboard-meeting"
          key={meeting.id}
          to={`/meetings/${encodeURIComponent(meeting.id)}`}
        >
          {meeting.started_at}
        </Link>
      ))}
    </div>
  )
}

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const next = await invoke<DashboardData>('get_dashboard')
      setData(next)
      setError('')
    } catch {
      setError('无法读取工作台，请稍后重试。')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!data?.has_active_tasks) return undefined
    const timer = window.setInterval(() => void load(), 5_000)
    return () => window.clearInterval(timer)
  }, [data?.has_active_tasks, load])

  const cards = useMemo(() => dashboardCards(data), [data])

  return (
    <section className="page dashboard-page">
      <div className="eyebrow">Dashboard</div>
      <h1>首页工作台</h1>

      <div className="page-heading-actions">
        <p>当前录制状态：{data?.recording_status ?? '读取中'}</p>
        <div className="action-links">
          <Link to="/recording">开始录音</Link>
          <Link to="/qa">知识问答</Link>
        </div>
      </div>

      {error && <ErrorNotice message={error} onRetry={() => void load()} />}

      <StatusCardGrid cards={cards} />

      <DigitalAvatarLauncher />

      <p className="dashboard-totals">
        正式知识：{data?.formal_knowledge_count ?? 0} · 失败任务：{data?.failed_tasks ?? 0}
      </p>

      <h2>需要处理</h2>
      <ReminderList reminders={data?.reminders ?? []} />

      <h2>最近会议</h2>
      <RecentMeetingList meetings={data?.recent_meetings ?? []} />
    </section>
  )
}
