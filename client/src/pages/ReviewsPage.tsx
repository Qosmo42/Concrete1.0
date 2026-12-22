import { invoke } from '@tauri-apps/api/core'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

type Candidate = { id: string; meeting_id: string; category: string; title: string; content: string; owner: string | null; due_at: string | null; review_status: string; version: number; source_segment_ids: string[] }
type CandidatePage = { items: Candidate[]; next_cursor: string | null }
type Draft = Pick<Candidate, 'title' | 'content' | 'owner' | 'due_at'>

function mergeCandidates(current: Candidate[], incoming: Candidate[]) {
  return [...new Map([...current, ...incoming].map((item) => [item.id, item])).values()]
}

export function ReviewsPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [items, setItems] = useState<Candidate[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Candidate | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const meetingId = params.get('meeting_id') ?? undefined

  async function load(more = false) {
    try {
      const page = await invoke<CandidatePage>('list_analysis_candidates', {
        cursor: more ? cursor : undefined,
        meetingId,
        reviewStatus: params.get('review_status') ?? 'needs_review',
        category: params.get('category') ?? undefined,
        limit: 20,
      })
      setItems((current) => more ? mergeCandidates(current, page.items) : page.items)
      setCursor(page.next_cursor)
      setError('')
    } catch {
      setError('读取审核候选失败，请重试。')
    }
  }

  useEffect(() => { setItems([]); setCursor(null); void load() }, [params])

  async function review(item: Candidate, action: 'confirm' | 'reject') {
    try {
      await invoke('review_analysis_candidate', { candidateId: item.id, action, version: item.version })
      await load()
    } catch (reason) {
      setError(String(reason).includes('409') ? '数据已被更新，请刷新后重试' : '操作未完成，请重试。')
    }
  }

  async function saveEdit() {
    if (!editing || !draft) return
    try {
      const updated = await invoke<Candidate>('update_analysis_candidate', {
        candidateId: editing.id,
        payload: { ...draft, version: editing.version },
      })
      setItems((current) => current.map((item) => item.id === updated.id ? { ...item, ...updated } : item))
      setEditing(null)
      setDraft(null)
      setError('')
    } catch (reason) {
      setError(String(reason).includes('409') ? '数据已被更新，请刷新后重试' : '保存失败，请重试。')
    }
  }

  async function batch(command: 'batch_confirm_candidates' | 'batch_reject_candidates') {
    const payload = items.filter((item) => selected.includes(item.id)).map((item) => ({ candidate_id: item.id, expected_version: item.version }))
    if (!payload.length) return
    try {
      const result = await invoke<{ items: { candidate_id: string; status: string }[] }>(command, { items: payload })
      setSelected(result.items.filter((item) => item.status !== 'succeeded').map((item) => item.candidate_id))
      await load()
    } catch { setError('批量操作未完成，请重试。') }
  }

  async function publish(item: Candidate) {
    if (!window.confirm('确认发布为正式知识？重复发布会复用已有对象。')) return
    try {
      await invoke('publish_analysis_candidate', { candidateId: item.id })
      navigate('/knowledge')
    } catch { setError('发布未完成，请重试。') }
  }

  return <section className="page reviews-page">
    <div className="page-heading-actions"><div><h1>全局审核中心</h1><p>当前会议筛选：{meetingId ?? '全部会议'}</p></div><div><button onClick={() => void batch('batch_confirm_candidates')}>批量确认</button><button onClick={() => void batch('batch_reject_candidates')}>批量拒绝</button></div></div>
    {error && <div className="error-banner" role="alert">{error}<button onClick={() => void load()}>刷新</button></div>}
    {items.map((item) => <article className="review-card" key={item.id}>
      <header><label><input type="checkbox" checked={selected.includes(item.id)} onChange={() => setSelected((ids) => ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id])} /> 选择</label><span>{item.category} · {item.review_status}</span></header>
      <h2>{item.title}</h2><p>{item.content}</p><p>负责人：{item.owner ?? '未指定'} · 截止：{item.due_at ?? '未指定'}</p>
      <footer><Link to={`/meetings/${encodeURIComponent(item.meeting_id)}`}>来源会议</Link><Link to={`/meetings/${encodeURIComponent(item.meeting_id)}/transcript?segment_id=${encodeURIComponent(item.source_segment_ids[0] ?? '')}`}>定位逐字稿</Link>{item.review_status === 'needs_review' && <><button onClick={() => { setEditing(item); setDraft({ title: item.title, content: item.content, owner: item.owner, due_at: item.due_at }) }}>编辑</button><button onClick={() => void review(item, 'confirm')}>确认</button><button onClick={() => void review(item, 'reject')}>拒绝</button></>}{item.review_status === 'approved' && <button onClick={() => void publish(item)}>发布为正式知识</button>}</footer>
    </article>)}
    {!items.length && !error && <div className="empty-state">没有待处理的审核候选。</div>}
    {cursor && <button className="load-more" onClick={() => void load(true)}>加载更多</button>}
    {editing && draft && <div className="modal-backdrop" role="dialog" aria-modal="true"><form className="candidate-editor" onSubmit={(event) => { event.preventDefault(); void saveEdit() }}><h2>编辑审核候选</h2><label>标题<input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label><label>内容<textarea value={draft.content} onChange={(event) => setDraft({ ...draft, content: event.target.value })} /></label><label>负责人<input value={draft.owner ?? ''} onChange={(event) => setDraft({ ...draft, owner: event.target.value || null })} /></label><label>截止时间<input type="datetime-local" value={draft.due_at?.slice(0, 16) ?? ''} onChange={(event) => setDraft({ ...draft, due_at: event.target.value || null })} /></label><footer><button type="button" onClick={() => { setEditing(null); setDraft(null) }}>取消</button><button type="submit">保存</button></footer></form></div>}
  </section>
}
