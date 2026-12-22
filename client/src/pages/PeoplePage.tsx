import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { mergeById } from '../domain/people'
import type { Classification, Person, PersonPage } from '../domain/people'

type CreatePersonPayload = {
  display_name: string
  project_id: string | null
  classification: Classification
}

function queryFrom(params: URLSearchParams, cursor?: string | null) {
  return {
    cursor: cursor ?? undefined,
    keyword: params.get('keyword') ?? undefined,
    organization: params.get('organization') ?? undefined,
    projectId: params.get('project_id') ?? undefined,
    classification: params.get('classification') ?? undefined,
    limit: 20,
  }
}

function PersonListCard({ person }: { person: Person }) {
  return (
    <article className="person-card">
      <h2>{person.display_name}</h2>
      <p>
        {person.organization ?? '未填写组织'} · {person.title ?? '未填写职位'} ·{' '}
        {person.classification}
      </p>
      <Link to={`/people/${encodeURIComponent(person.id)}`}>查看人物卡</Link>
    </article>
  )
}

export function PeoplePage() {
  const [params, setParams] = useSearchParams()
  const [items, setItems] = useState<Person[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [createName, setCreateName] = useState('')
  const [createProjectId, setCreateProjectId] = useState('')
  const [createClassification, setCreateClassification] = useState<Classification>('L1')

  const load = useCallback(
    async (more = false) => {
      if (more && (!cursor || loadingMore)) return
      if (more) setLoadingMore(true)
      try {
        const page = await invoke<PersonPage>('list_people', queryFrom(params, more ? cursor : null))
        setItems((current) => (more ? mergeById(current, page.items) : page.items))
        setCursor(page.next_cursor)
        setError('')
      } catch {
        setError('读取人物列表失败，请重试。')
      } finally {
        if (more) setLoadingMore(false)
      }
    },
    [cursor, loadingMore, params],
  )

  useEffect(() => {
    setItems([])
    setCursor(null)
    void load()
  }, [params])

  async function create(event: FormEvent) {
    event.preventDefault()
    if (!createName.trim() || creating) return
    setCreating(true)
    try {
      const payload: CreatePersonPayload = {
        display_name: createName.trim(),
        project_id: createProjectId.trim() || null,
        classification: createClassification,
      }
      await invoke('create_person', { payload })
      setCreateName('')
      setCreateProjectId('')
      await load()
    } catch {
      setError('创建人物失败，请重试。')
    } finally {
      setCreating(false)
    }
  }

  function setFilter(name: string, value: string) {
    const next = new URLSearchParams(params)
    if (value.trim()) next.set(name, value.trim())
    else next.delete(name)
    setParams(next)
  }

  return (
    <section className="page people-page">
      <div className="page-heading-actions">
        <div>
          <h1>人物</h1>
          <p>人物资料和出现记录均由服务端按当前权限返回。</p>
        </div>
      </div>

      <div className="list-filters">
        <label>
          姓名搜索
          <input
            value={params.get('keyword') ?? ''}
            onChange={(event) => setFilter('keyword', event.target.value)}
          />
        </label>
        <label>
          组织
          <input
            value={params.get('organization') ?? ''}
            onChange={(event) => setFilter('organization', event.target.value)}
          />
        </label>
        <label>
          项目 ID
          <input
            value={params.get('project_id') ?? ''}
            onChange={(event) => setFilter('project_id', event.target.value)}
          />
        </label>
        <label>
          密级
          <select
            value={params.get('classification') ?? ''}
            onChange={(event) => setFilter('classification', event.target.value)}
          >
            <option value="">全部</option>
            <option value="L0">L0</option>
            <option value="L1">L1</option>
            <option value="L2">L2</option>
            <option value="L3">L3</option>
          </select>
        </label>
      </div>

      <form className="inline-create" onSubmit={create}>
        <label>
          新人物姓名
          <input value={createName} onChange={(event) => setCreateName(event.target.value)} />
        </label>
        <label>
          项目 ID
          <input
            value={createProjectId}
            onChange={(event) => setCreateProjectId(event.target.value)}
            placeholder="创建关系时必填"
          />
        </label>
        <label>
          密级
          <select
            value={createClassification}
            onChange={(event) => setCreateClassification(event.target.value as Classification)}
          >
            <option value="L0">L0</option>
            <option value="L1">L1</option>
            <option value="L2">L2</option>
            <option value="L3">L3</option>
          </select>
        </label>
        <button type="submit" disabled={creating || !createName.trim()}>
          {creating ? '创建中…' : '创建人物'}
        </button>
      </form>

      {error && (
        <div className="error-banner" role="alert">
          {error}
          <button type="button" onClick={() => void load()}>
            重试
          </button>
        </div>
      )}

      <div className="people-list">
        {items.map((person) => <PersonListCard key={person.id} person={person} />)}
      </div>

      {!items.length && !error && <div className="empty-state">没有匹配的人物。</div>}

      {cursor && (
        <button
          className="load-more"
          type="button"
          disabled={loadingMore}
          onClick={() => void load(true)}
        >
          {loadingMore ? '加载中…' : '加载更多'}
        </button>
      )}
    </section>
  )
}
