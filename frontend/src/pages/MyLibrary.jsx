// v13: bibliothèque personnelle — éléments enregistrés, lectures en cours, mes signalements.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useFetch } from '../lib/useFetch'
import { Empty, ErrorState, Loading } from '../components/States'
import { TYPE_LABELS } from './Search'

const STATUS = { open: 'Ouvert', in_progress: 'En cours', resolved: 'Résolu', rejected: 'Non retenu' }

export default function MyLibrary() {
  const [tab, setTab] = useState('saved')
  const [type, setType] = useState('')
  const saved = useFetch(`/api/me/saved${type ? `?type=${type}` : ''}`)
  const reading = useFetch('/api/me/reading')
  const reports = useFetch('/api/me/reports')
  const remove = async (it) => { await api.del(`/api/me/saved/${it.type}/${it.id}`); saved.reload() }
  return (
    <div className="stack">
      <header><h1 style={{ margin: 0 }}>Ma bibliothèque</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>Vos favoris, vos lectures en cours et le suivi de vos signalements.</p></header>
      <div className="v13-tabs">
        {[['saved', 'Enregistrés'], ['reading', 'Lectures en cours'], ['reports', 'Mes signalements']].map(([k, l]) => (
          <button key={k} className={`btn btn-sm ${tab === k ? 'btn-primary' : ''}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'saved' && (
        <>
          <div className="v13-tabs">
            <button className={`btn btn-sm btn-ghost ${!type ? 'btn-primary' : ''}`} onClick={() => setType('')}>Tout</button>
            {['lesson', 'document', 'video', 'exercise', 'exam', 'exam_paper', 'philosopher'].map((k) => (
              <button key={k} className={`btn btn-sm btn-ghost ${type === k ? 'btn-primary' : ''}`} onClick={() => setType(k)}>{TYPE_LABELS[k]}</button>
            ))}
          </div>
          {saved.error ? <ErrorState error={saved.error} onRetry={saved.reload} /> : !saved.data ? <Loading /> : saved.data.items.length === 0
            ? <Empty icon="☆">Rien d’enregistré. Utilisez « ☆ Enregistrer » sur une leçon, un PDF, une vidéo ou un examen.</Empty>
            : <ul className="v13-list card">{saved.data.items.map((it) => (
              <li key={`${it.type}-${it.id}`}>
                <Link to={it.link} dir="auto"><span className="badge">{TYPE_LABELS[it.type]}</span> {it.title}</Link>
                <button className="btn btn-sm btn-ghost" onClick={() => remove(it)}>Retirer</button>
              </li>
            ))}</ul>}
        </>
      )}
      {tab === 'reading' && (reading.error ? <ErrorState error={reading.error} /> : !reading.data ? <Loading /> : reading.data.items.length === 0
        ? <Empty icon="📄">Aucun PDF commencé.</Empty>
        : <div className="v13-covers">{reading.data.items.map((r) => (
          <Link key={r.document_id} to={`/app/lecteur/${r.document_id}`} className="card v13-cover">
            <span className="v13-cover-img"><img src={r.cover_url} alt="" loading="lazy" /></span>
            <h3 dir="auto">{r.title}</h3>
            <span className="muted" style={{ fontSize: '.8rem' }}>Page {r.last_page} / {r.page_count} · {r.bookmarks.length} signet(s)</span>
            <span className="pdf-progress"><span style={{ width: `${r.progress}%` }} /></span>
          </Link>
        ))}</div>)}
      {tab === 'reports' && (reports.error ? <ErrorState error={reports.error} /> : !reports.data ? <Loading /> : reports.data.reports.length === 0
        ? <Empty icon="⚑">Vous n’avez rien signalé.</Empty>
        : <ul className="v13-list card">{reports.data.reports.map((r) => (
          <li key={r.id} style={{ flexDirection: 'column', alignItems: 'stretch' }}>
            <span className="row" style={{ justifyContent: 'space-between' }}><strong dir="auto">{r.target_label || r.target_type}</strong><span className="badge">{STATUS[r.status]}</span></span>
            <span className="muted" style={{ fontSize: '.85rem' }} dir="auto">{r.message}</span>
            {r.resolution && <span style={{ fontSize: '.85rem' }}>Réponse : {r.resolution}</span>}
          </li>
        ))}</ul>)}
    </div>
  )
}
