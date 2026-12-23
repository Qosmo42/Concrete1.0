// v10 — Mes listes : mon vocabulaire (FR/AR, auto-test) et mes questions pour le professeur.
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import ChapterPicker from '../components/ChapterPicker'
import { Empty, ErrorState, Loading } from '../components/States'
import { api } from '../lib/api'
import { useFetch } from '../lib/useFetch'
import './pages.css'

function Vocabulary() {
  const { data, error, loading, reload } = useFetch('/api/sci-items?kind=vocab&full=1')
  const [test, setTest] = useState(false)
  const [shown, setShown] = useState({})
  const [order, setOrder] = useState([])
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const items = data.items
  const remove = async (id) => { await api.del(`/api/sci-items/${id}`).catch(() => {}); reload() }
  const startTest = () => { setOrder([...items].sort(() => Math.random() - 0.5).map((i) => i.id)); setShown({}); setTest(true) }
  const list = test ? order.map((id) => items.find((i) => i.id === id)).filter(Boolean) : items
  if (!items.length) {
    return <Empty icon="📖" action={<Link className="btn btn-sm" to="/app/dictionnaire">Ouvrir le dictionnaire</Link>}>
      Votre vocabulaire est vide. Dans le dictionnaire, cliquez sur « ☆ Mon vocabulaire » pour mettre un terme de côté.</Empty>
  }
  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="faint">{items.length} terme(s)</span>
        {test
          ? <button className="btn btn-sm" onClick={() => setTest(false)}>Terminer l’auto-test ({Object.keys(shown).length}/{items.length} vus)</button>
          : <button className="btn btn-sm btn-primary" onClick={startTest}>🎯 M’auto-tester</button>}
      </div>
      {test && <p className="muted" style={{ margin: 0 }}>Donnez la définition dans votre tête (ou à voix haute), puis retournez la carte pour vérifier.</p>}
      <div className="grid term-grid">
        {list.map((i) => (
          <article key={i.id} className="card term-card anim-in">
            <header className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3 style={{ margin: 0 }}>{i.title}</h3>
                {i.data?.ar && <p className="ar term-ar" lang="ar" dir="rtl" style={{ margin: '.2rem 0 0' }}>{i.data.ar}</p>}
              </div>
              {!test && <button className="btn btn-ghost btn-sm" onClick={() => remove(i.id)} aria-label={`Retirer ${i.title}`}>Retirer</button>}
            </header>
            {test && !shown[i.id]
              ? <button className="btn btn-sm" onClick={() => setShown((s) => ({ ...s, [i.id]: true }))}>Retourner la carte</button>
              : <>
                <p style={{ margin: 0 }}>{i.data?.definition}</p>
                {i.data?.simple && <p className="faint" style={{ margin: 0 }}>💡 {i.data.simple}</p>}
                {i.chapter && <small className="faint">{i.chapter}</small>}
              </>}
          </article>
        ))}
      </div>
    </div>
  )
}

function TeacherQuestions() {
  const { data, error, loading, reload } = useFetch('/api/sci-items?kind=question&full=1')
  const contacts = useFetch('/api/messages/contacts')
  const [text, setText] = useState('')
  const [chapter, setChapter] = useState('')
  const [busy, setBusy] = useState(null)
  const [note, setNote] = useState(null)
  const [teacher, setTeacher] = useState('')
  const teachers = useMemo(() => (contacts.data?.contacts || []).filter((c) => c.role !== 'student'), [contacts.data])
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const add = async (e) => {
    e.preventDefault()
    if (text.trim().length < 5) return
    await api.post('/api/sci-items', { kind: 'question', title: text.trim().slice(0, 200), chapter_id: chapter || null, data: { text: text.trim(), sent: null, answered: false } })
    setText(''); reload()
  }
  const update = async (item, patch) => { await api.patch(`/api/sci-items/${item.id}`, { data: { ...item.data, ...patch } }); reload() }
  const remove = async (item) => { await api.del(`/api/sci-items/${item.id}`).catch(() => {}); reload() }
  const send = async (item) => {
    const to = teachers.find((t) => String(t.id) === String(teacher)) || teachers[0]
    if (!to) return
    setBusy(item.id); setNote(null)
    try {
      const { room } = await api.post('/api/messages/rooms', { user_id: to.id })
      const body = `❓ Question${item.chapter ? ` (${item.chapter})` : ''} :\n${item.data?.text || item.title}`
      await api.post(`/api/messages/rooms/${room.id}/messages`, { body })
      await update(item, { sent: new Date().toISOString(), sent_to: to.name, room_id: room.id })
      setNote({ ok: true, text: `Question envoyée à ${to.name} dans vos messages.` })
    } catch (e2) { setNote({ ok: false, text: e2.message }) } finally { setBusy(null) }
  }
  const open = data.items.filter((i) => !i.data?.answered)
  const done = data.items.filter((i) => i.data?.answered)
  const Row = (i) => (
    <li key={i.id} className={`q-row anim-in ${i.data?.answered ? 'is-done' : ''}`}>
      <label className="q-check" title="Marquer comme résolue">
        <input type="checkbox" checked={!!i.data?.answered} onChange={(e) => update(i, { answered: e.target.checked })} />
      </label>
      <div className="q-body">
        <p style={{ margin: 0 }}>{i.data?.text || i.title}</p>
        <small className="faint">
          {i.chapter ? `${i.chapter} · ` : ''}{i.data?.sent ? <>envoyée à {i.data.sent_to} le {new Date(i.data.sent).toLocaleDateString('fr-FR')} · <Link to={`/app/messages/${i.data.room_id}`}>voir la conversation</Link></> : 'pas encore envoyée'}
        </small>
      </div>
      <div className="row" style={{ gap: '.3rem' }}>
        {!i.data?.answered && teachers.length > 0 && (
          <button className="btn btn-sm" disabled={busy === i.id} onClick={() => send(i)}>{i.data?.sent ? 'Renvoyer' : 'Envoyer au prof'}</button>
        )}
        <button className="btn btn-sm btn-ghost" onClick={() => remove(i)} aria-label="Supprimer">✕</button>
      </div>
    </li>
  )
  return (
    <div className="stack">
      <form className="card stack" onSubmit={add}>
        <label className="field">Une question à poser en classe ou à votre professeur
          <textarea className="textarea" rows={2} value={text} maxLength={1000} dir="auto" onChange={(e) => setText(e.target.value)}
            placeholder="Ex. : Pourquoi la réponse secondaire est-elle plus rapide ?" />
        </label>
        <div className="row">
          <ChapterPicker value={chapter} onChange={setChapter} allLabel="Sans chapitre" />
          <button className="btn btn-primary btn-sm" disabled={text.trim().length < 5}>Ajouter à ma liste</button>
        </div>
        {teachers.length > 0 ? (
          <div className="row">
            <span className="faint">Envoyer à :</span>
            <select className="select" style={{ width: 'auto' }} value={teacher} onChange={(e) => setTeacher(e.target.value)} aria-label="Professeur destinataire">
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        ) : <p className="faint" style={{ margin: 0 }}>Rejoignez une classe pour pouvoir envoyer vos questions à votre professeur. En attendant, gardez-les ici pour les poser en classe.</p>}
        {note && <div className={`alert ${note.ok ? 'alert-ok' : 'alert-error'}`}>{note.text}</div>}
      </form>
      {!data.items.length ? <Empty icon="❓">Aucune question pour l’instant. Notez ici ce que vous n’avez pas compris, au fil de vos révisions.</Empty> : (
        <>
          <h2 className="section-title">À poser ({open.length})</h2>
          <ul className="q-list">{open.map(Row)}</ul>
          {done.length > 0 && <><h2 className="section-title">Résolues ({done.length})</h2><ul className="q-list">{done.map(Row)}</ul></>}
        </>
      )}
    </div>
  )
}

export default function MesListes() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('liste') === 'questions' ? 'questions' : 'vocabulaire'
  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      <header className="page-head">
        <h1>Mes listes</h1>
        <p className="muted">Votre vocabulaire à réviser et les questions que vous voulez poser à votre professeur. Privé : vous seul les voyez.</p>
      </header>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'vocabulaire'} className={`btn btn-sm ${tab === 'vocabulaire' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setParams({})}>📖 Mon vocabulaire</button>
        <button role="tab" aria-selected={tab === 'questions'} className={`btn btn-sm ${tab === 'questions' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setParams({ liste: 'questions' })}>❓ Questions au professeur</button>
      </div>
      {tab === 'vocabulaire' ? <Vocabulary /> : <TeacherQuestions />}
    </div>
  )
}
