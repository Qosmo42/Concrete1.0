// Leçon (v7): lecture structurée — en-tête, sommaire collant, barre de progression de lecture,
// « À retenir » et « Erreurs fréquentes » en cartes, ressources liées (3D, animations, manipulations,
// protocoles), leçon précédente/suivante. Toutes les fonctions de la v6 sont conservées.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Icon from '../components/Icon'
import ListenButton from '../components/ListenButton'
import { AiDraftNotice, ErrorState, Loading, VerifiedBadge } from '../components/States'
import { api } from '../lib/api'
import { ReportButton, SaveButton } from '../components/v13/ContentActions'
import { useAuth } from '../lib/auth'
import { recordView } from '../lib/history'
import { usePrefs } from '../lib/prefs'
import { PROTOCOLS } from '../lib/protocols'
import { useSite } from '../lib/site'
import { slugify } from '../lib/slug'
import { useFetch } from '../lib/useFetch'
import { MODELS } from '../three/lab/models'
import { ANIMATIONS, DIAGRAMS, LABS } from '../visuals/registry'
import './pages.css'

const LessonVideos = lazy(() => import('../components/video/LessonVideos'))

const Markdown = lazy(() => import('../components/Markdown'))

const AI_TOOLS = [
  ['simple', '💡 Explique plus simplement', (l) => `Explique-moi plus simplement la leçon « ${l.title} », avec une analogie et un exemple concret.`],
  ['detaille', '☑ 5 QCM d’entraînement', (l) => `Propose-moi 5 QCM (4 choix, une ou plusieurs bonnes réponses) sur la leçon « ${l.title} ». Donne les réponses et une courte explication à la fin seulement.`],
  ['detaille', '📋 Fiche de révision', (l) => `Fais-moi une fiche de révision courte et structurée de la leçon « ${l.title} » : notions clés, définitions, schéma à savoir faire, erreurs à éviter.`],
  ['detaille', '🃏 Flashcards', (l) => `Crée 8 flashcards question/réponse sur la leçon « ${l.title} », pour réviser le vocabulaire et les mécanismes.`],
  ['bac', '📝 Question type BAC', (l) => `Propose-moi une question de restitution des connaissances type examen national sur « ${l.title} », puis le barème et une réponse modèle.`],
]

function AiTools({ lesson }) {
  const navigate = useNavigate()
  return (
    <section className="card stack" style={{ gap: '0.6rem' }}>
      <h2 className="section-title" style={{ margin: 0 }}>Outils IA sur cette leçon</h2>
      <p className="faint" style={{ margin: 0, fontSize: '0.88rem' }}>L’assistant s’appuie sur cette leçon. Ses réponses sont générées par IA : vérifiez-les avec le cours et votre professeur.</p>
      <div className="row" style={{ flexWrap: 'wrap', gap: '0.4rem' }}>
        {AI_TOOLS.map(([mode, label, prompt]) => (
          <button key={label} className="btn btn-sm" onClick={() => navigate('/app/assistant', { state: { question: prompt(lesson), mode, lessonId: lesson.id, lessonTitle: lesson.title } })}>{label}</button>
        ))}
      </div>
    </section>
  )
}

function useReadProgress() {
  const [p, setP] = useState(0)
  const [active, setActive] = useState(null)
  useEffect(() => {
    const on = () => {
      const h = document.documentElement
      const max = h.scrollHeight - h.clientHeight
      setP(max > 0 ? Math.min(1, h.scrollTop / max) : 0)
      const heads = [...document.querySelectorAll('.lesson-main [id^="s-"], .lesson-main [data-toc]')]
      const cur = heads.filter((el) => el.getBoundingClientRect().top < 140).pop()
      setActive(cur?.id || null)
    }
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  return [p, active]
}

function Related({ lesson, programme }) {
  const chapter = programme?.units.flatMap((u) => u.chapters).find((c) => c.id === lesson.chapter_id)
  const slug = chapter?.slug
  const items = [
    ...MODELS.filter((m) => m.lesson === lesson.slug).map((m) => ['cube', 'Modèle 3D', m.title, `/app/laboratoire/3d?modele=${m.id}`]),
    ...ANIMATIONS.filter((a) => a.chapter === slug).map((a) => ['film', 'Animation', a.title, `/app/animations?id=${a.id}`]),
    ...DIAGRAMS.filter((a) => a.chapter === slug).map((a) => ['pen', 'Schéma à légender', a.title, `/app/schemas?id=${a.id}`]),
    ...LABS.filter((a) => a.chapter === slug).map((a) => ['beaker', 'Expérience', a.title, `/app/simulations?id=${a.id}`]),
    ...PROTOCOLS.filter((p) => p.chapter === slug).map((p) => ['clipboard', 'Protocole', p.title, `/app/laboratoire/protocoles?p=${p.id}`]),
  ]
  if (!items.length) return null
  return (
    <section className="stack" style={{ gap: '0.7rem' }}>
      <h2 className="section-title" id="related" data-toc style={{ margin: 0 }}>🔬 Voir et expérimenter</h2>
      <div className="lesson-resources">
        {items.map(([icon, kind, title, to]) => (
          <Link key={to} to={to} className="tool-card" style={{ padding: '0.9rem 1rem' }}>
            <span className="row" style={{ gap: '0.5rem' }}><span className="tool-card-icon" style={{ width: 34, height: 34 }}><Icon name={icon} size={18} /></span><span className="faint">{kind}</span></span>
            <strong style={{ fontSize: '0.92rem' }}>{title}</strong>
          </Link>
        ))}
      </div>
    </section>
  )
}

export default function Lesson() {
  const { id } = useParams()
  const { t } = usePrefs()
  const { site } = useSite()
  const { data, error, loading, reload } = useFetch(`/api/lessons/${id}`)
  const programme = useFetch('/api/programme').data
  const { user, permissions } = useAuth()
  const [tab, setTab] = useState('ar')
  const [completed, setCompleted] = useState(null)
  const [saveError, setSaveError] = useState(null)
  const [progress, active] = useReadProgress()

  const toggleDone = async () => {
    const next = !(completed ?? data?.completed ?? false)
    try {
      await api.post(`/api/lessons/${id}/complete`, { done: next })
      setCompleted(next)
      setSaveError(null)
    } catch (e) {
      setSaveError(e.message)
    }
  }

  useEffect(() => {
    if (data?.lesson) recordView({ type: 'lesson', id: data.lesson.id, title: data.lesson.title, path: `/app/cours/${data.lesson.id}` })
  }, [data])

  const toc = useMemo(() => {
    const l = data?.lesson
    if (!l) return []
    const heads = [...(l.content || '').matchAll(/^#{2,3}\s+(.+)$/gm)].map((m) => [`s-${slugify(m[1].replace(/[*_`]/g, ''))}`, m[1].replace(/[*_`]/g, '')])
    return [
      ...(l.summary ? [['resume', 'Résumé']] : []),
      ...heads,
      ...(l.key_points?.length ? [['retenir', 'À retenir pour le BAC']] : []),
      ...(l.common_mistakes?.length ? [['erreurs', 'Erreurs fréquentes']] : []),
      ...(data.terms.length ? [['definitions', 'Définitions clés']] : []),
    ]
  }, [data])

  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const { lesson, documents, terms, external_documents: externalDocs = [] } = data
  const isDone = completed ?? data.completed ?? false
  const explanations = [
    ['ar', 'العربية', lesson.explanation_ar],
    ['darija', 'Darija', lesson.explanation_darija],
  ].filter(([, , text]) => text)
  const words = `${lesson.summary || ''} ${lesson.content || ''}`.split(/\s+/).length
  const chapter = programme?.units.flatMap((u) => u.chapters.map((c) => ({ ...c, unit: u }))).find((c) => c.id === lesson.chapter_id)
  const siblings = chapter?.lessons || []
  const idx = siblings.findIndex((l) => l.id === lesson.id)
  const prev = idx > 0 ? siblings[idx - 1] : null
  const next = idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1] : null
  const go = (anchor) => (e) => { e.preventDefault(); document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }

  return (
    <article className="stack lesson" style={{ gap: '1.5rem' }}>
      <div className="read-progress" style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />
      <header className="lesson-hero">
        <span className="orb" style={{ width: 260, height: 260, background: 'var(--indigo)', top: -120, insetInlineEnd: -40 }} aria-hidden="true" />
        {lesson.chapter && <span className="eyebrow">{chapter?.unit ? `Unité ${chapter.unit.position} · ` : ''}{lesson.chapter}</span>}
        <h1>{lesson.title}</h1>
        {lesson.title_ar && <p className="ar" dir="rtl" lang="ar" style={{ margin: 0 }}>{lesson.title_ar}</p>}
        <div className="lesson-meta">
          <VerifiedBadge verified={lesson.verified} origin={lesson.origin} by={lesson.verified_by} />
          <span><Icon name="clock" size={15} /> {Math.max(2, Math.round(words / 180))} min de lecture</span>
          {toc.length > 0 && <span><Icon name="list" size={15} /> {toc.length} parties</span>}
          {isDone && <span className="badge badge-green">✓ Terminée</span>}
          <SaveButton type="lesson" id={lesson.id} />
          <ReportButton targetType="lesson" targetId={lesson.id} label={lesson.title} defaultCategory="scientific_error" />
          <Link className="btn btn-sm btn-ghost" to={`/imprimer/lecon/${lesson.id}`} target="_blank">🖨 PDF A4</Link>
          {lesson.source_note && <span>Source : {lesson.source_note}</span>}
        </div>
        <div className="lesson-actions">
          {site.show_ai && (
            <>
              <Link className="btn btn-primary btn-sm" to="/app/assistant" state={{ question: `Résume la leçon « ${lesson.title} »`, mode: 'resume', lessonId: lesson.id }}>
                ✦ Résumer avec {site.brand_name}
              </Link>
              <Link className="btn btn-sm" to="/app/assistant" state={{ lessonId: lesson.id, lessonTitle: lesson.title }}>
                Poser une question sur cette leçon
              </Link>
            </>
          )}
          <ListenButton label="Écouter le résumé (fiche audio)" text={[lesson.title, lesson.summary, ...(lesson.key_points || []).map((k) => `À retenir : ${k}`)].filter(Boolean).join('. ')} />
          {lesson.chapter_id && <Link className="btn btn-sm" to={`/app/qcm?chapitre=${lesson.chapter_id}`}>☑ QCM du chapitre</Link>}
          {lesson.chapter_id && <Link className="btn btn-sm" to={`/app/exercices?chapitre=${lesson.chapter_id}`}>📝 Exercices</Link>}
          {lesson.chapter_id && <Link className="btn btn-sm" to={`/app/chapitre/${lesson.chapter_id}/fiche`}>📋 Fiche du chapitre</Link>}
          {user && (
            <button className={`btn btn-sm ${isDone ? '' : 'btn-ghost'}`} onClick={toggleDone} aria-pressed={isDone}>
              {isDone ? '✓ Leçon terminée' : 'Marquer comme terminée'}
            </button>
          )}
        </div>
      </header>
      {saveError && <div className="alert alert-error">{saveError}</div>}
      {lesson.origin === 'ai_draft' && !lesson.verified && <AiDraftNotice />}

      <div className="lesson-layout">
        <div className="lesson-main">
          {lesson.summary && (
            <section className="card lesson-summary" id="resume" data-toc>
              <h2 className="section-title">Résumé</h2>
              <Suspense fallback={<Loading lines={1} />}><Markdown>{lesson.summary}</Markdown></Suspense>
            </section>
          )}
          {lesson.content && (
            <section className="card prose-card">
              <Suspense fallback={<Loading />}><Markdown className="prose-v7" anchors>{lesson.content}</Markdown></Suspense>
            </section>
          )}
          {user && <Suspense fallback={null}><LessonVideos lessonId={lesson.id} canAdd={(permissions || []).includes('content.manage_own')} /></Suspense>}
          {externalDocs.length > 0 && (
            <section className="card stack" id="documents-externes" data-toc>
              <h2 className="section-title" style={{ margin: 0 }}>📄 Documents du cours</h2>
              <p className="faint" style={{ margin: 0, fontSize: '0.85rem' }}>
                Cours, activités et exercices publiés par d’autres sites. Ils s’ouvrent sur le site d’origine : Ilmova ne les copie pas, leurs droits appartiennent à leurs auteurs.
              </p>
              <div className="row">
                {externalDocs.map((d) => (
                  <a key={d.url} className="btn btn-sm" href={d.url} target="_blank" rel="noopener noreferrer">
                    {d.kind === 'exercices' ? '📝' : d.kind === 'activites' ? '🔬' : '📕'} {d.title} <span className="faint">· {d.source}</span> ↗
                  </a>
                ))}
              </div>
            </section>
          )}
          {lesson.key_points?.length > 0 && (
            <section className="stack" style={{ gap: '0.7rem' }} id="retenir" data-toc>
              <h2 className="section-title" style={{ margin: 0 }}>🎯 À retenir pour le BAC</h2>
              <div className="keypoint-grid">{lesson.key_points.map((k, i) => <div key={k} className="keypoint reveal" style={{ '--i': i }}><Icon name="check" /><span>{k}</span></div>)}</div>
            </section>
          )}
          {lesson.common_mistakes?.length > 0 && (
            <section className="stack" style={{ gap: '0.7rem' }} id="erreurs" data-toc>
              <h2 className="section-title" style={{ margin: 0 }}>⚠️ Erreurs fréquentes</h2>
              <div className="keypoint-grid">{lesson.common_mistakes.map((k, i) => <div key={k} className="keypoint mistake reveal" style={{ '--i': i }}><Icon name="target" /><span>{k}</span></div>)}</div>
            </section>
          )}
          {explanations.length > 0 && (
            <section className="card stack">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <h2 className="section-title" style={{ margin: 0 }}>Explication dans une autre langue</h2>
                <div className="tabs" role="tablist">
                  {explanations.map(([key, label]) => (
                    <button key={key} role="tab" aria-selected={tab === key} className={`tab ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>{label}</button>
                  ))}
                </div>
              </div>
              {explanations.filter(([key]) => key === tab).map(([key, , text]) => (
                key === 'ar'
                  ? <p key={key} className="ar" dir="rtl" lang="ar" style={{ margin: 0, lineHeight: 1.9, color: 'var(--text)' }}>{text}</p>
                  : <p key={key} className="darija" dir="auto" style={{ margin: 0 }}>{text}</p>
              ))}
            </section>
          )}
          {terms.length > 0 && (
            <section className="card" id="definitions" data-toc>
              <h2 className="section-title">Définitions clés</h2>
              <dl className="term-list">
                {terms.map((term) => (
                  <div key={term.id}>
                    <dt>{term.term_fr} {term.term_ar && <span className="ar" lang="ar" dir="rtl">— {term.term_ar}</span>}</dt>
                    <dd className="muted">{term.definition}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          <Related lesson={lesson} programme={programme} />
          {site.show_ai && <AiTools lesson={lesson} />}
          {documents.length > 0 && (
            <section className="card">
              <h2 className="section-title">{t('courses.docs')}</h2>
              <ul>{documents.map((d) => (
                <li key={d.id}>{d.title} <span className="faint">({d.page_count} p.)</span>{' '}
                  <a href={`/api/documents/${d.id}/file`} target="_blank" rel="noopener noreferrer">Aperçu</a> · <a href={`/api/documents/${d.id}/file?download=1`}>Télécharger</a></li>
              ))}</ul>
            </section>
          )}
          {(prev || next) && (
            <nav className="lesson-nav" aria-label="Leçons du chapitre">
              {prev ? <Link to={`/app/cours/${prev.id}`} className="tool-card"><span className="faint">← Leçon précédente</span><strong>{prev.title}</strong></Link> : <span />}
              {next && <Link to={`/app/cours/${next.id}`} className="tool-card" style={{ textAlign: 'end' }}><span className="faint">Leçon suivante →</span><strong>{next.title}</strong></Link>}
            </nav>
          )}
        </div>
        {toc.length > 1 && (
          <aside className="lesson-toc no-print">
            <section className="card stack" style={{ gap: '0.4rem', padding: '1rem' }}>
              <span className="eyebrow">Sommaire</span>
              <nav aria-label="Sommaire de la leçon">
                {toc.map(([anchor, label]) => <a key={anchor} href={`#${anchor}`} onClick={go(anchor)} className={active === anchor ? 'active' : ''}>{label}</a>)}
              </nav>
              <div style={{ height: 4, borderRadius: 4, background: 'var(--bg-2)', marginTop: '0.4rem' }}><div style={{ height: '100%', width: `${Math.round(progress * 100)}%`, borderRadius: 4, background: 'linear-gradient(90deg, var(--cyan), var(--indigo))' }} /></div>
              <span className="faint">{Math.round(progress * 100)} % lu</span>
            </section>
          </aside>
        )}
      </div>
    </article>
  )
}
