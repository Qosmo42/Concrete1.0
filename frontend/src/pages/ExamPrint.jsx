// v13: page d'impression A4 (hors du shell de l'application). « Enregistrer en PDF » du navigateur
// produit le fichier : polices exactes, arabe, formules KaTeX et images. Trois documents : sujet,
// corrigé, barème.
import { useEffect } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useFetch } from '../lib/useFetch'
import ExamPaperView from '../components/v13/ExamPaperView'
import '../styles/v13.css'

const MODES = [['sujet', 'Sujet élève'], ['corrige', 'Corrigé détaillé'], ['bareme', 'Barème']]

export default function ExamPrint() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const mode = MODES.some(([k]) => k === params.get('mode')) ? params.get('mode') : 'sujet'
  const { data, error } = useFetch(`/api/exam-papers/${id}${mode !== 'sujet' ? '?correction=1' : ''}`)
  useEffect(() => { if (data) document.title = `${data.paper.title} — ${MODES.find(([k]) => k === mode)[1]}` }, [data, mode])
  if (error) return <div className="print-page"><p>{error.message}</p></div>
  if (!data) return <div className="print-page"><p>Chargement…</p></div>
  const locked = mode !== 'sujet' && !data.correction_available
  return (
    <div className="print-page">
      <div className="print-bar no-print">
        <button className="btn btn-sm btn-ghost" onClick={() => window.history.back()}>← Retour</button>
        <div className="row" style={{ gap: '.4rem' }}>
          {MODES.map(([k, l]) => <button key={k} className={`btn btn-sm ${mode === k ? 'btn-primary' : ''}`} onClick={() => setParams({ mode: k })}>{l}</button>)}
          <button className="btn btn-sm btn-primary" onClick={() => window.print()} disabled={locked}>🖨 Imprimer / PDF</button>
        </div>
      </div>
      <p className="no-print" style={{ maxWidth: '210mm', margin: '0 auto .75rem', fontSize: '.85rem', color: '#444' }}>
        Astuce : dans la fenêtre d’impression, choisissez « Enregistrer au format PDF », format A4, marges par défaut, et activez « Graphiques d’arrière-plan » pour garder les couleurs.
      </p>
      {locked ? <p style={{ textAlign: 'center' }}>Le corrigé n’est pas disponible pour votre compte.</p> : (
        <div className="a4-stack"><div className="a4-scale"><ExamPaperView paper={data.paper} template={data.template} mode={mode} /></div></div>
      )}
    </div>
  )
}
