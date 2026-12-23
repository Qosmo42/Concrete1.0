// v13: leçon au format A4 imprimable (« Enregistrer en PDF ») : titre, sommaire, sections, formules.
import { useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { useFetch } from '../lib/useFetch'
import { useAuth } from '../lib/auth'
import Markdown from '../components/Markdown'
import '../styles/v13.css'

export default function LessonPrint() {
  const { id } = useParams()
  const { can } = useAuth()
  const { data, error } = useFetch(can('content.manage_own') ? `/api/admin/lessons/${id}/preview` : `/api/lessons/${id}`)
  const lesson = data?.lesson || data
  useEffect(() => { if (lesson?.title) document.title = lesson.title }, [lesson])
  if (error) return <div className="print-page"><p>{error.message}</p></div>
  if (!lesson?.title) return <div className="print-page"><p>Chargement…</p></div>
  const heads = (lesson.content || '').split('\n').filter((l) => /^##\s/.test(l)).map((l) => l.replace(/^##\s+/, ''))
  const rtl = /[؀-ۿ]/.test(lesson.title)
  return (
    <div className="print-page">
      <div className="print-bar no-print">
        <button className="btn btn-sm btn-ghost" onClick={() => window.history.back()}>← Retour</button>
        <button className="btn btn-sm btn-primary" onClick={() => window.print()}>🖨 Imprimer / PDF</button>
      </div>
      <div className="a4-stack"><div className="a4-scale">
        <article className="a4" dir={rtl ? 'rtl' : 'ltr'}>
          <h1 className="a4-title" style={{ fontSize: '1.6em' }}>{lesson.title}</h1>
          {lesson.chapter && <p className="a4-sub">{lesson.chapter}</p>}
          {!lesson.verified && <p className="a4-sub" style={{ color: '#b45309' }}>Brouillon non vérifié</p>}
          {heads.length > 2 && (
            <section className="a4-instructions"><strong>Sommaire</strong>
              <ol style={{ margin: '.3em 0 0' }}>{heads.map((h, i) => <li key={i}>{h}</li>)}</ol>
            </section>
          )}
          <Markdown>{lesson.content}</Markdown>
          {lesson.source_note && <p style={{ fontSize: '.8em', color: '#666', marginTop: 12 }}>{lesson.source_note}</p>}
        </article>
      </div></div>
    </div>
  )
}
