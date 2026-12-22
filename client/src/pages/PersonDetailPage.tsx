import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PersonRelationshipPanel } from '../components/relationships/PersonRelationshipPanel'
import type { Classification, Person } from '../domain/people'

type PersonDetail = Person & {
  meeting_count: number
  segment_count: number
  first_appeared_at: string | null
  last_appeared_at: string | null
}

type Appearance = {
  id: string
  meeting_id: string
  speaker_label: string
  meeting_started_at: string
  sample_segment_id: string
  segment_count: number
}

function mergeAppearances(current: Appearance[], incoming: Appearance[]) {
  return [...new Map([...current, ...incoming].map((item) => [item.id, item])).values()]
}

type AppearancePage = {
  items: Appearance[]
  next_cursor: string | null
}

type PersonUpdatePayload = {
  display_name: string
  organization: string | null
  title: string | null
  notes: string | null
  project_id: string | null
  classification: Classification
  expected_version: number
}

function textOrNull(value: FormDataEntryValue | null) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text || null
}

function isVersionConflict(reason: unknown) {
  return String(reason).includes('VERSION_CONFLICT') || String(reason).includes('|409|')
}

export function PersonDetailPage() {
  const { personId = '' } = useParams()
  const navigate = useNavigate()
  const [person, setPerson] = useState<PersonDetail | null>(null)
  const [appearances, setAppearances] = useState<Appearance[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  const load = useCallback(
    async (more = false) => {
      if (!personId || (more && (!cursor || loadingMore))) return
      if (more) setLoadingMore(true)
      try {
        const [detail, page] = await Promise.all([
          invoke<PersonDetail>('get_person', { personId }),
          invoke<AppearancePage>('list_person_appearances', {
            personId,
            cursor: more ? cursor : undefined,
          }),
        ])
        setPerson(detail)
        setAppearances((current) => (more ? mergeAppearances(current, page.items) : page.items))
        setCursor(page.next_cursor)
        setError('')
      } catch {
        setError('读取人物卡失败，请重试。')
      } finally {
        if (more) setLoadingMore(false)
      }
    },
    [cursor, loadingMore, personId],
  )

  useEffect(() => {
    setAppearances([])
    setCursor(null)
    void load()
  }, [personId])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!person || saving) return
    const data = new FormData(event.currentTarget)
    const name = textOrNull(data.get('display_name'))
    if (!name) {
      setError('人物姓名不能为空。')
      return
    }
    const payload: PersonUpdatePayload = {
      display_name: name,
      organization: textOrNull(data.get('organization')),
      title: textOrNull(data.get('title')),
      notes: textOrNull(data.get('notes')),
      project_id: textOrNull(data.get('project_id')),
      classification: String(data.get('classification')) as Classification,
      expected_version: person.row_version,
    }
    setSaving(true)
    try {
      const updated = await invoke<Person>('update_person', { personId, payload })
      setPerson((current) => (current ? { ...current, ...updated } : current))
      setEditing(false)
      setError('')
    } catch (reason) {
      setError(
        isVersionConflict(reason)
          ? '数据已被更新，请刷新后重试。'
          : '保存人物资料失败，请重试。',
      )
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!person || deleting) return
    const confirmed = window.confirm(
      '确认停用此人物？历史会议绑定和出现记录会保留，不会删除历史记录。',
    )
    if (!confirmed) return
    setDeleting(true)
    try {
      await invoke('delete_person', { personId })
      navigate('/people', { replace: true })
    } catch {
      setError('停用人物失败，请重试。')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="page person-detail-page">
      <Link to="/people">返回人物列表</Link>

      {error && (
        <div className="error-banner" role="alert">
          {error}
          <button type="button" onClick={() => void load()}>
            刷新
          </button>
        </div>
      )}

      {person && (
        <>
          <div className="page-heading-actions">
            <div>
              <h1>{person.display_name}</h1>
              {person.deleted_at && <p className="status-failed">已停用</p>}
            </div>
            <div>
              <button type="button" disabled={deleting} onClick={() => setEditing((value) => !value)}>
                {editing ? '取消编辑' : '编辑资料'}
              </button>
              <button className="danger-button" type="button" disabled={deleting} onClick={() => void remove()}>
                {deleting ? '停用中…' : '停用人物'}
              </button>
            </div>
          </div>

          {editing ? (
            <form id="person-editor" className="candidate-editor" onSubmit={save}>
              <label>
                姓名
                <input name="display_name" defaultValue={person.display_name} required />
              </label>
              <label>
                组织
                <input name="organization" defaultValue={person.organization ?? ''} />
              </label>
              <label>
                职位
                <input name="title" defaultValue={person.title ?? ''} />
              </label>
              <label>
                备注
                <textarea name="notes" defaultValue={person.notes ?? ''} />
              </label>
              <label>
                项目 ID
                <input
                  name="project_id"
                  defaultValue={person.project_id ?? ''}
                  placeholder="填写与关系证据会议一致的项目 ID"
                />
              </label>
              <label>
                密级
                <select name="classification" defaultValue={person.classification}>
                  <option value="L0">L0</option>
                  <option value="L1">L1</option>
                  <option value="L2">L2</option>
                  <option value="L3">L3</option>
                </select>
              </label>
              <button type="submit" disabled={saving}>
                {saving ? '保存中…' : '保存'}
              </button>
            </form>
          ) : (
            <>
              <p>
                {person.organization ?? '未填写组织'} · {person.title ?? '未填写职位'} ·{' '}
                {person.classification}
              </p>
              <p>{person.notes ?? '无备注'}</p>
            </>
          )}

          <dl className="detail-grid">
            <div><dt>所属项目</dt><dd>{person.project_id ?? '未指定'}</dd></div>
            <div><dt>出现会议</dt><dd>{person.meeting_count}</dd></div>
            <div><dt>说话分段</dt><dd>{person.segment_count}</dd></div>
            <div><dt>首次出现</dt><dd>{person.first_appeared_at ?? '无'}</dd></div>
            <div><dt>最近出现</dt><dd>{person.last_appeared_at ?? '无'}</dd></div>
          </dl>

          <PersonRelationshipPanel
            personId={personId}
            projectId={person.project_id}
            classification={person.classification}
            disabled={Boolean(person.deleted_at)}
            onProjectRequired={() => {
              setEditing(true)
              window.requestAnimationFrame(() => {
                document.getElementById('person-editor')?.scrollIntoView({ behavior: 'smooth' })
              })
            }}
          />

          <h2>历史出现记录</h2>
          {appearances.map((item) => (
            <article className="person-appearance-card" key={item.id}>
              <p>
                {item.meeting_started_at} · {item.speaker_label} · {item.segment_count} 段
              </p>
              <Link
                to={`/meetings/${encodeURIComponent(item.meeting_id)}/transcript?segment_id=${encodeURIComponent(item.sample_segment_id)}`}
              >
                定位逐字稿和音频
              </Link>
            </article>
          ))}
          {!appearances.length && <div className="empty-state">暂无可访问的历史出现记录。</div>}
          {cursor && (
            <button type="button" disabled={loadingMore} onClick={() => void load(true)}>
              {loadingMore ? '加载中…' : '加载更多'}
            </button>
          )}
        </>
      )}
    </section>
  )
}
