// v13: rendu A4 d'un examen conçu sur Ilmova, inspiré de la mise en page des devoirs/BAC marocains.
// Un seul contenu produit trois documents : le sujet élève, le corrigé détaillé et le barème.
import { useEffect, useRef, useState } from 'react'
import Markdown from '../Markdown'

const pts = (n) => `${Number(n || 0).toLocaleString('fr-FR')} pt${Number(n) > 1 ? 's' : ''}`
export const exPoints = (ex) => ex.questions.reduce((s, q) => s + Number(q.points || 0), 0)
export const partPoints = (p) => p.exercises.reduce((s, e) => s + exPoints(e), 0)
export const paperPoints = (data) => (data?.parts || []).reduce((s, p) => s + partPoints(p), 0)

const MODE_TITLE = { sujet: '', corrige: 'Corrigé détaillé', bareme: 'Barème de notation' }

export default function ExamPaperView({ paper, template = {}, mode = 'sujet' }) {
  const data = paper.data || {}
  const h = data.header || {}
  const rtl = data.settings?.rtl || paper.language === 'ar'
  const showPts = template.show_points_in_paper !== false || mode !== 'sujet'
  const style = { '--a4-accent': template.accent || '#B91C1C', '--a4-ex': template.exercise_color || '#15803D', '--a4-size': `${template.font_size || 11}pt` }
  let exNo = 0
  return (
    <article className="a4" dir={rtl ? 'rtl' : 'ltr'} style={style} lang={paper.language}>
      <header className="a4-header">
        <div>
          <div><strong>{h.subject_label}</strong>{h.level_label ? ` : ${h.level_label}` : ''}</div>
          {h.branch_label && <div>{h.branch_label}</div>}
          {h.coefficient && <div>Coefficient : {h.coefficient}</div>}
        </div>
        <div className="c">
          {h.institution && <div style={{ fontSize: '.85em' }}>{h.institution}</div>}
          {h.academy && <div style={{ fontSize: '.85em' }}>{h.academy}</div>}
          {h.school && <div style={{ fontSize: '.85em' }}>{h.school}</div>}
          <div style={{ fontWeight: 700 }}>{h.session_label} {h.year_label}</div>
        </div>
        <div className="r">
          {h.teacher && <div>Professeur : {h.teacher}</div>}
          <div>Durée : {h.duration_label || `${paper.duration_minutes} min`}</div>
          <div>Total : {pts(paperPoints(data))}</div>
        </div>
      </header>
      <h1 className="a4-title">{h.title || paper.title}{MODE_TITLE[mode] ? ` — ${MODE_TITLE[mode]}` : ''}</h1>
      {h.subtitle && <p className="a4-sub">{h.subtitle}</p>}
      {mode === 'sujet' && data.instructions && <div className="a4-instructions"><Markdown>{data.instructions}</Markdown></div>}
      {mode === 'bareme' && <p className="a4-sub">Répartition des points par question. Les critères aident à noter de manière homogène.</p>}
      {(data.parts || []).map((part, pi) => (
        <section key={pi}>
          <h2 className="a4-part">{part.title}{showPts && ` (${pts(partPoints(part))})`}</h2>
          {part.exercises.map((ex, ei) => {
            exNo += 1
            return (
              <section key={ei} className={ex.page_break_before && mode === 'sujet' ? 'a4-break' : ''}>
                <h3 className="a4-ex">{ex.title}{showPts && ` (${pts(exPoints(ex))})`}</h3>
                {mode === 'sujet' && ex.intro && <Markdown>{ex.intro}</Markdown>}
                {mode === 'sujet' && ex.documents.map((d, di) => (
                  <figure key={di} className="a4-doc" style={{ width: `${d.width || 80}%` }}>
                    {d.kind === 'image' && d.image && <img src={d.image} alt={d.caption || `Document ${di + 1}`} />}
                    {d.content && <Markdown>{d.content}</Markdown>}
                    {d.caption && <figcaption>{d.caption}</figcaption>}
                  </figure>
                ))}
                <ol className="a4-q">
                  {ex.questions.map((q, qi) => (
                    <li key={qi}>
                      {showPts && <span className="a4-pts">{pts(q.points)}</span>}
                      <Markdown>{q.text}</Markdown>
                      {mode === 'corrige' && <div className="a4-answer">{q.answer ? <Markdown>{q.answer}</Markdown> : <em>Corrigé non rédigé.</em>}</div>}
                      {mode === 'bareme' && <div className="a4-marking">{q.marking ? <Markdown>{q.marking}</Markdown> : <em>Critères non précisés : {pts(q.points)} pour une réponse complète et justifiée.</em>}</div>}
                    </li>
                  ))}
                </ol>
              </section>
            )
          })}
        </section>
      ))}
      {exNo === 0 && <p style={{ color: '#888' }}>Aucun exercice pour l’instant.</p>}
      {data.footer && <p style={{ textAlign: 'center', marginTop: 16, fontSize: '.85em', color: '#555' }}>{data.footer}</p>}
      <p style={{ textAlign: 'center', marginTop: 10, fontSize: '.8em', color: '#555' }}>— Bon courage —</p>
    </article>
  )
}

/** Shrinks an A4 page to the width of its container on screen (CSS zoom keeps text crisp). */
export function FitA4({ children }) {
  const ref = useRef(null)
  const [zoom, setZoom] = useState(1)
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const fit = () => setZoom(Math.min(1, Math.max(0.3, (el.clientWidth - 8) / 794)))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return <div ref={ref} style={{ width: '100%', display: 'flex', justifyContent: 'center' }}><div style={{ zoom }}>{children}</div></div>
}
