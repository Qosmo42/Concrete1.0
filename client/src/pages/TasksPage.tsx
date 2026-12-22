import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

type Task = {
  id: string
  task_type: string
  meeting_id: string | null
  status: string
  progress: number
  attempt_count: number
  created_at: string
  finished_at: string | null
  error_code: string | null
  error_summary: string | null
  can_retry: boolean
  can_cancel: boolean
}

type TaskPage = { items: Task[]; next_cursor: string | null }
const terminalStates = new Set(['succeeded', 'failed', 'cancelled'])

function mergeTasks(current: Task[], incoming: Task[]) {
  return [...new Map([...current, ...incoming].map((task) => [task.id, task])).values()]
}

export function TasksPage() {
  const [params, setParams] = useSearchParams()
  const [items, setItems] = useState<Task[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const loading = useRef(false)

  const load = useCallback(async (more = false) => {
    if (loading.current || (more && !cursor)) return
    loading.current = true
    try {
      const page = await invoke<TaskPage>('list_processing_tasks', {
        cursor: more ? cursor : undefined,
        meetingId: params.get('meeting_id') ?? undefined,
        taskType: params.get('task_type') ?? undefined,
        status: params.get('status') ?? undefined,
        limit: 25,
      })
      setItems((current) => more ? mergeTasks(current, page.items) : page.items)
      setCursor(page.next_cursor)
      setError('')
    } catch {
      setError('读取任务失败，请重试。')
    } finally {
      loading.current = false
    }
  }, [cursor, params])

  useEffect(() => {
    setItems([])
    setCursor(null)
    void load()
  }, [params])

  useEffect(() => {
    if (!items.some((item) => !terminalStates.has(item.status))) return
    const timer = window.setInterval(() => void load(), 5_000)
    return () => window.clearInterval(timer)
  }, [items, load])

  async function action(task: Task, command: 'retry_processing_task' | 'cancel_processing_task') {
    if (busyId) return
    setBusyId(task.id)
    try {
      await invoke(command, { taskId: task.id })
      await load()
    } catch {
      setError('操作未完成，请刷新后重试。')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="page tasks-page">
      <div className="page-heading-actions">
        <div><h1>任务中心</h1><p>显示服务端真实任务状态，运行中任务会自动刷新。</p></div>
        <button type="button" onClick={() => void load()}>刷新</button>
      </div>
      <div className="list-filters">
        <label>任务类型<select value={params.get('task_type') ?? ''} onChange={(event) => { const next = new URLSearchParams(params); event.target.value ? next.set('task_type', event.target.value) : next.delete('task_type'); setParams(next) }}><option value="">全部</option><option value="transcribe">转写</option><option value="compile_meeting">分析</option><option value="embed">索引</option></select></label>
        <label>状态<select value={params.get('status') ?? ''} onChange={(event) => { const next = new URLSearchParams(params); event.target.value ? next.set('status', event.target.value) : next.delete('status'); setParams(next) }}><option value="">全部</option><option value="queued">排队</option><option value="running">运行中</option><option value="failed">失败</option><option value="succeeded">成功</option></select></label>
      </div>
      {error && <div className="error-banner" role="alert">{error}<button onClick={() => void load()}>重试</button></div>}
      <div className="task-list">
        {items.map((task) => (
          <article className="task-card" key={task.id}>
            <header><strong>{task.task_type}</strong><span>{task.status} · {task.progress}%</span></header>
            <p>尝试次数：{task.attempt_count} · 创建：{task.created_at} · 完成：{task.finished_at ?? '未完成'}</p>
            {task.error_code && <p className="safe-error">错误：{task.error_code} · {task.error_summary ?? '任务失败'}</p>}
            <footer>
              {task.meeting_id && <Link to={`/meetings/${encodeURIComponent(task.meeting_id)}`}>所属会议</Link>}
              {task.can_retry && <button disabled={busyId === task.id} onClick={() => void action(task, 'retry_processing_task')}>重新执行</button>}
              {task.can_cancel && <button disabled={busyId === task.id} onClick={() => void action(task, 'cancel_processing_task')}>取消</button>}
            </footer>
          </article>
        ))}
      </div>
      {!items.length && !error && <div className="empty-state">当前筛选下没有任务。</div>}
      {cursor && <button className="load-more" type="button" onClick={() => void load(true)}>加载更多</button>}
    </section>
  )
}
