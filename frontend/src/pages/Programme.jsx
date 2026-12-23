import { Link } from 'react-router-dom'
import { AiDraftNotice, Empty, ErrorState, Loading, VerifiedBadge } from '../components/States'
import { usePrefs } from '../lib/prefs'
import { useFetch } from '../lib/useFetch'
import { BranchPicker, SubjectSwitcher, useSubjects } from '../lib/subjects'
import './pages.css'

function ChapterCard({ c, lang }) {
  const done = c.lessons.filter((l) => l.completed).length
  return (
    <div className="card chapter-card stack" style={{ gap: '0.6rem' }}>
      <div>
        <h3 style={{ margin: 0 }}><Link to={`/app/chapitre/${c.id}`} style={{ color: 'inherit' }}>{c.title}</Link></h3>
        {c.title_ar && lang === 'ar' && <p className="ar" dir="rtl" lang="ar" style={{ margin: '0.2rem 0 0' }}>{c.title_ar}</p>}
      </div>
      {c.lessons.length ? (
        <ol className="lesson-list">
          {c.lessons.map((l) => (
            <li key={l.id}>
              <Link to={`/app/cours/${l.id}`}>{l.title}</Link>{' '}
              {l.completed && <span className="badge badge-green" title="Leçon terminée">✓</span>}
              {!l.verified && l.origin !== 'ai_draft' ? null : l.verified ? <VerifiedBadge verified /> : null}
            </li>
          ))}
        </ol>
      ) : <p className="faint" style={{ margin: 0 }}>Aucune leçon publiée.</p>}
      <div className="row" style={{ gap: '0.4rem' }}>
        {c.question_count > 0 && <Link className="btn btn-sm" to={`/app/qcm?chapitre=${c.id}`}>☑ QCM ({c.question_count})</Link>}
        {c.exercise_count > 0 && <Link className="btn btn-sm" to={`/app/exercices?chapitre=${c.id}`}>📝 Exercices ({c.exercise_count})</Link>}
        <Link className="btn btn-sm btn-ghost" to={`/app/flashcards?chapitre=${c.id}`}>🃏 Flashcards</Link>
        {done > 0 && <span className="faint">{done}/{c.lessons.length} leçon(s) terminée(s)</span>}
      </div>
    </div>
  )
}

export default function Programme() {
  const { t, lang } = usePrefs()
  const { current, currentSubject, branch } = useSubjects()
  const { data, error, loading, reload } = useFetch(`/api/programme?subject=${current}${branch ? `&branch=${branch}` : ''}`)

  const head = (
    <header className="page-head subject-head" style={{ '--subject': currentSubject.color }}>
      <h1>Programme · {currentSubject.name}</h1>
      <p className="muted">Unités, chapitres et leçons de votre filière. Choisissez une matière :</p>
      <div className="row" style={{ gap: '.75rem', alignItems: 'end', flexWrap: 'wrap' }}>
        <SubjectSwitcher compact />
        <BranchPicker inline />
      </div>
    </header>
  )
  if (loading && !data) return <div className="stack">{head}<Loading /></div>
  if (error) return <div className="stack">{head}<ErrorState error={error} onRetry={reload} /></div>
  const hasAi = data.units.some((u) => u.chapters.some((c) => c.origin === 'ai_draft' || c.lessons.some((l) => l.origin === 'ai_draft' && !l.verified)))

  return (
    <div className="stack" style={{ gap: '1.5rem' }}>
      {head}
      {hasAi && <AiDraftNotice />}
      {!data.units.length && !data.other_chapters.length && <Empty icon="🧬">{t('prog.empty')}</Empty>}
      {data.units.map((u) => (
        <section key={u.id} className="stack">
          <div>
            <span className={`eyebrow domain-${u.domain}`}>Unité {u.position > 1000 ? u.position % 1000 : u.position}{['biologie', 'geologie'].includes(u.domain) ? ` · ${t(`prog.${u.domain}`)}` : ''}{u.exam_weight ? ` · ≈ ${u.exam_weight} % de l’examen` : ''}{u.branches?.length ? ` · filières ${u.branches.join(', ').toUpperCase()}` : ''}</span>
            <h2 className="section-title" style={{ marginBottom: 0 }}>{lang === 'ar' && u.title_ar ? u.title_ar : u.title}</h2>
          </div>
          <div className="grid unit-grid">
            {u.chapters.map((c) => <ChapterCard key={c.id} c={c} lang={lang} />)}
          </div>
        </section>
      ))}
      {data.other_chapters.length > 0 && (
        <section className="stack">
          <h2 className="section-title">Autres chapitres publiés par les professeurs</h2>
          <div className="grid unit-grid">{data.other_chapters.map((c) => <ChapterCard key={c.id} c={c} lang={lang} />)}</div>
        </section>
      )}
      {data.units.length > 0 && (
        <p className="faint" style={{ fontSize: '0.85rem' }}>
          Structure : {data.units[0].source_ref}{data.units[0].exam_weight ? '. Les pourcentages sont les poids approximatifs indiqués par ce cadre.' : '.'}
        </p>
      )}
    </div>
  )
}
