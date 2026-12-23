// Carnet de laboratoire: une page par expérience (démarche expérimentale complète).
// Distinct de « Mon carnet » (notes de cours libres) : ici les rubriques suivent la démarche scientifique.
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import ChapterPicker from '../../components/ChapterPicker'
import { printImagesAsPdf, SavePanel, ToolHeader } from '../../components/workspace'
import { PROTOCOLS } from '../../lib/protocols'

const FIELDS = [
  ['objective', 'Objectif / problème posé', 'Quelle question cherche-t-on à résoudre ?'],
  ['hypothesis', 'Hypothèse', 'Je suppose que… (une hypothèse doit pouvoir être testée)'],
  ['materials', 'Matériel', 'Une ligne par élément'],
  ['protocol', 'Protocole expérimental', 'Étapes numérotées ; préciser le témoin et la variable testée'],
  ['observations', 'Observations', 'Ce que l’on voit / mesure, sans interpréter'],
  ['results', 'Résultats', 'Valeurs, tableau, graphe (vous pouvez joindre un graphe ou tableau enregistré)'],
  ['interpretation', 'Interprétation scientifique', 'Expliquer les résultats avec les connaissances du cours'],
  ['conclusion', 'Conclusion', 'L’hypothèse est-elle validée ? Réponse au problème posé.'],
]
const EMPTY = { title: '', date: new Date().toISOString().slice(0, 10), chapter_id: '', ...Object.fromEntries(FIELDS.map(([k]) => [k, ''])) }
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export default function LabNotebook() {
  const [params] = useSearchParams()
  const [e, setE] = useState(EMPTY)
  const [current, setCurrent] = useState(null)
  useEffect(() => {
    const p = PROTOCOLS.find((x) => x.id === params.get('protocole'))
    if (p) setE({ ...EMPTY, title: p.title, objective: p.objective, materials: p.materials.join('\n'), protocol: p.steps.map((s, i) => `${i + 1}. ${s}`).join('\n') })
  }, [params])
  const set = (k) => (ev) => setE({ ...e, [k]: ev.target.value })
  const filled = FIELDS.filter(([k]) => e[k].trim()).length
  const pdf = () => printImagesAsPdf(e.title || 'Carnet de laboratoire', [], `<p><b>Date :</b> ${esc(e.date)}</p>${FIELDS.map(([k, l]) => (e[k].trim() ? `<h3>${esc(l)}</h3><p style="white-space:pre-wrap">${esc(e[k])}</p>` : '')).join('')}`)

  return (
    <div className="tool-shell">
      <ToolHeader icon="notebook" title="Carnet de laboratoire"
        actions={<><button className="btn btn-sm" onClick={() => { setE(EMPTY); setCurrent(null) }}>Nouvelle page</button><button className="btn btn-sm" onClick={pdf}>PDF / imprimer</button></>}>
        Consignez chaque expérience selon la démarche scientifique : problème, hypothèse, protocole, observations, résultats, interprétation, conclusion.
      </ToolHeader>
      <div className="split">
        <section className="card stack">
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.7rem' }}>
            <label className="field">Titre de l’expérience<input className="input" value={e.title} onChange={set('title')} maxLength={200} /></label>
            <label className="field">Date<input className="input" type="date" value={e.date} onChange={set('date')} /></label>
            <label className="field">Chapitre<ChapterPicker id="nb-chapter" allLabel="—" value={e.chapter_id} onChange={(v) => setE({ ...e, chapter_id: v })} /></label>
          </div>
          <div className="row" aria-label="Progression"><span className="faint">{filled} / {FIELDS.length} rubriques remplies</span>
            <div style={{ flex: 1, height: 6, borderRadius: 4, background: 'var(--bg-2)' }}><div style={{ width: `${(filled / FIELDS.length) * 100}%`, height: '100%', borderRadius: 4, background: 'linear-gradient(90deg, var(--cyan), var(--indigo))', transition: 'width .3s' }} /></div>
          </div>
          {FIELDS.map(([k, label, ph], i) => (
            <label key={k} className="field"><span><span className="badge badge-cyan" style={{ marginInlineEnd: 6 }}>{i + 1}</span>{label}</span>
              <textarea className="textarea" style={{ minHeight: ['observations', 'results', 'protocol'].includes(k) ? 110 : 70 }} placeholder={ph} value={e[k]} onChange={set(k)} />
            </label>
          ))}
        </section>
        <div className="stack">
          <SavePanel kind="notebook" defaultTitle={e.title || 'Expérience'} current={current} setCurrent={setCurrent}
            getData={() => e} onOpen={(d) => setE({ ...EMPTY, ...d })} />
          <section className="card stack" style={{ gap: '0.4rem' }}>
            <h2 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>Partir d’un protocole</h2>
            <select className="input" value="" onChange={(ev) => { const p = PROTOCOLS.find((x) => x.id === ev.target.value); if (p) setE({ ...e, title: p.title, objective: p.objective, materials: p.materials.join('\n'), protocol: p.steps.map((s, i) => `${i + 1}. ${s}`).join('\n') }) }} aria-label="Choisir un protocole">
              <option value="">Choisir un protocole du programme…</option>
              {PROTOCOLS.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
            <p className="faint" style={{ margin: 0 }}>Les observations, résultats et conclusion restent à rédiger par vous.</p>
          </section>
        </div>
      </div>
    </div>
  )
}
