// Constructeur de tableaux scientifiques: colonnes avec unités, colonnes calculées (formule),
// ligne de statistiques, export PDF / CSV, envoi vers le traceur de graphes.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { printImagesAsPdf, SavePanel, ToolHeader } from '../../components/workspace'
import { fmt, num, sendTo } from '../../lib/plot'

// Tiny, safe expression evaluator: numbers, c1..cN, + - * / ^, parentheses, ln() log() sqrt() abs().
export function evaluate(expr, row) {
  const src = String(expr).replace(/,/g, '.').replace(/\s+/g, '')
  let i = 0
  const peek = () => src[i]
  const fail = () => { throw new Error('Formule invalide') }
  function primary() {
    if (peek() === '(') { i += 1; const v = add(); if (peek() !== ')') fail(); i += 1; return v }
    if (peek() === '-') { i += 1; return -primary() }
    let m = /^(\d+(\.\d+)?([eE][-+]?\d+)?)/.exec(src.slice(i))
    if (m) { i += m[0].length; return parseFloat(m[0]) }
    m = /^c(\d+)/i.exec(src.slice(i))
    if (m) { i += m[0].length; const v = row[Number(m[1]) - 1]; if (!Number.isFinite(v)) throw new Error('Cellule vide'); return v }
    m = /^(ln|log|sqrt|abs)\(/i.exec(src.slice(i))
    if (m) {
      i += m[0].length; const v = add(); if (peek() !== ')') fail(); i += 1
      return { ln: Math.log, log: Math.log10, sqrt: Math.sqrt, abs: Math.abs }[m[1].toLowerCase()](v)
    }
    return fail()
  }
  function pow() { let v = primary(); while (peek() === '^') { i += 1; v **= primary() } return v }
  function mul() { let v = pow(); while (peek() === '*' || peek() === '/') { const op = src[i]; i += 1; const r = pow(); v = op === '*' ? v * r : v / r } return v }
  function add() { let v = mul(); while (peek() === '+' || peek() === '-') { const op = src[i]; i += 1; const r = mul(); v = op === '+' ? v + r : v - r } return v }
  const v = add()
  if (i !== src.length) fail()
  return v
}

const EXAMPLE = {
  title: 'Effectifs observés et attendus (test-cross)', caption: 'Descendance d’un test-cross en dihybridisme',
  cols: [{ name: 'Phénotype', unit: '', text: true }, { name: 'Effectif observé', unit: '' }, { name: 'Proportion attendue', unit: '' }, { name: 'Effectif attendu', unit: '', formula: 'c3*1000' }, { name: '(O−A)²/A', unit: '', formula: '(c2-c4)^2/c4' }],
  rows: [['[A,B]', '256', '0.25'], ['[A,b]', '244', '0.25'], ['[a,B]', '251', '0.25'], ['[a,b]', '249', '0.25']],
  stats: true,
}
const BLANK = { title: 'Tableau', caption: '', cols: [{ name: 'Grandeur 1', unit: '' }, { name: 'Grandeur 2', unit: '' }], rows: [['', ''], ['', ''], ['', '']], stats: false }
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export default function TableBuilder() {
  const [t, setT] = useState(EXAMPLE)
  const [current, setCurrent] = useState(null)
  const [xCol, setXCol] = useState(1)
  const navigate = useNavigate()

  // computed values row by row (formula columns can use earlier and later plain columns)
  const grid = t.rows.map((r) => {
    const vals = t.cols.map((c, j) => (c.formula ? NaN : num(r[j])))
    const out = t.cols.map((c, j) => {
      if (!c.formula) return { v: vals[j], raw: r[j] ?? '' }
      try { const v = evaluate(c.formula, vals); vals[j] = v; return { v, raw: fmt(v, 4) } } catch (e) { return { v: NaN, raw: '', err: e.message } }
    })
    return out
  })
  const colStats = t.cols.map((c, j) => {
    const v = grid.map((r) => r[j].v).filter(Number.isFinite)
    if (c.text || !v.length) return null
    return { sum: v.reduce((a, b) => a + b, 0), mean: v.reduce((a, b) => a + b, 0) / v.length, min: Math.min(...v), max: Math.max(...v) }
  })
  const head = (c) => `${c.name}${c.unit ? ` (${c.unit})` : ''}`
  const setCol = (j, patch) => setT({ ...t, cols: t.cols.map((c, k) => (k === j ? { ...c, ...patch } : c)) })
  const setCell = (i, j, v) => setT({ ...t, rows: t.rows.map((r, k) => (k === i ? t.cols.map((_, m) => (m === j ? v : r[m] ?? '')) : r)) })

  const tableHtml = () => `<table><caption>${esc(t.caption)}</caption><thead><tr>${t.cols.map((c) => `<th>${esc(head(c))}</th>`).join('')}</tr></thead><tbody>${
    grid.map((r) => `<tr>${r.map((c) => `<td>${esc(c.raw)}</td>`).join('')}</tr>`).join('')}${
    t.stats ? ['sum', 'mean'].map((k) => `<tr>${t.cols.map((c, j) => `<td><b>${j === 0 ? (k === 'sum' ? 'Somme' : 'Moyenne') : esc(colStats[j] ? fmt(colStats[j][k], 4) : '')}</b></td>`).join('')}</tr>`).join('') : ''}</tbody></table>`
  const csv = () => {
    const lines = [t.cols.map(head).join(';'), ...grid.map((r) => r.map((c) => c.raw).join(';'))]
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`﻿${lines.join('\n')}`], { type: 'text/csv' })); a.download = `${t.title || 'tableau'}.csv`; a.click()
  }
  const plotCols = t.cols.map((c, j) => j).filter((j) => j !== xCol - 1 && !t.cols[j].text)
  const toPlot = () => {
    sendTo({ to: 'plotter', spec: { title: t.title, xLabel: head(t.cols[xCol - 1]), yLabel: plotCols.length === 1 ? head(t.cols[plotCols[0]]) : 'Valeurs', series: plotCols.map((j) => ({ name: head(t.cols[j]), points: grid.map((r) => [String(r[xCol - 1].v), String(r[j].v)]).filter(([a, b]) => a !== 'NaN' && b !== 'NaN') })) } })
    navigate('/app/atelier-scientifique/graphes')
  }

  return (
    <div className="tool-shell">
      <ToolHeader icon="table" title="Tableaux de données scientifiques"
        actions={<><button className="btn btn-sm" onClick={() => { setT(BLANK); setCurrent(null) }}>Nouveau</button><button className="btn btn-sm" onClick={csv}>CSV</button><button className="btn btn-sm" onClick={() => printImagesAsPdf(t.title || 'Tableau', [], tableHtml())}>PDF / imprimer</button></>}>
        Titre, colonnes avec unités, colonnes calculées par formule (ex. <span className="mono">c2/c1</span>, <span className="mono">(c2-c4)^2/c4</span>), statistiques et tracé.
      </ToolHeader>
      <div className="split">
        <section className="card stack" style={{ overflowX: 'auto' }}>
          <label className="field">Titre<input className="input" value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} /></label>
          <label className="field">Légende (sous le titre)<input className="input" value={t.caption} onChange={(e) => setT({ ...t, caption: e.target.value })} /></label>
          <table className="data-table">
            <thead>
              <tr>{t.cols.map((c, j) => <th key={j} className="faint" style={{ fontWeight: 500, fontSize: '0.75rem' }}>c{j + 1}{c.formula ? ' = ƒ' : ''}</th>)}<th /></tr>
              <tr>{t.cols.map((c, j) => <th key={j}><input value={c.name} onChange={(e) => setCol(j, { name: e.target.value })} aria-label={`Nom de la colonne ${j + 1}`} /></th>)}<th><button className="tbtn" onClick={() => setT({ ...t, cols: [...t.cols, { name: `Colonne ${t.cols.length + 1}`, unit: '' }], rows: t.rows.map((r) => [...r, '']) })}>+ Col.</button></th></tr>
              <tr>{t.cols.map((c, j) => <th key={j}><input value={c.unit} placeholder="unité" onChange={(e) => setCol(j, { unit: e.target.value })} aria-label={`Unité de la colonne ${j + 1}`} style={{ fontWeight: 400 }} /></th>)}<th /></tr>
              <tr>{t.cols.map((c, j) => <th key={j}><input value={c.formula || ''} placeholder="formule (option)" className="mono" onChange={(e) => setCol(j, { formula: e.target.value.trim() || undefined })} aria-label={`Formule de la colonne ${j + 1}`} style={{ fontWeight: 400, fontSize: '0.8rem' }} /></th>)}<th /></tr>
            </thead>
            <tbody>
              {grid.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j} title={c.err}>{t.cols[j].formula
                      ? <span className="mono" style={{ padding: '0 0.3rem', color: c.err ? 'var(--red)' : undefined }}>{c.err ? '!' : c.raw}</span>
                      : <input value={t.rows[i][j] ?? ''} onChange={(e) => setCell(i, j, e.target.value)} aria-label={`Ligne ${i + 1}, ${t.cols[j].name}`} />}</td>
                  ))}
                  <td><button className="tbtn" onClick={() => setT({ ...t, rows: t.rows.filter((_, k) => k !== i) })} aria-label={`Supprimer la ligne ${i + 1}`}>✕</button></td>
                </tr>
              ))}
              {t.stats && ['sum', 'mean', 'min', 'max'].map((k) => (
                <tr key={k} style={{ background: 'var(--bg-2)' }}>
                  {t.cols.map((c, j) => <td key={j} className="mono" style={{ padding: '0.3rem', fontWeight: 600 }}>{j === 0 && c.text ? { sum: 'Somme', mean: 'Moyenne', min: 'Min', max: 'Max' }[k] : colStats[j] ? fmt(colStats[j][k], 4) : ''}</td>)}<td />
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row">
            <button className="btn btn-sm" onClick={() => setT({ ...t, rows: [...t.rows, t.cols.map(() => '')] })}>+ Ligne</button>
            {t.cols.length > 1 && <button className="btn btn-sm btn-ghost" onClick={() => setT({ ...t, cols: t.cols.slice(0, -1), rows: t.rows.map((r) => r.slice(0, -1)) })}>Retirer la dernière colonne</button>}
            <label className="row faint" style={{ gap: '0.3rem' }}><input type="checkbox" checked={t.stats} onChange={(e) => setT({ ...t, stats: e.target.checked })} /> Statistiques</label>
            <label className="row faint" style={{ gap: '0.3rem' }}><input type="checkbox" checked={!!t.cols[0]?.text} onChange={(e) => setCol(0, { text: e.target.checked })} /> 1ʳᵉ colonne = libellés</label>
          </div>
          {t === EXAMPLE && <p className="faint" style={{ margin: 0 }}>Exemple : effectifs illustratifs. La somme de la dernière colonne donne le χ² calculé (à comparer à 7,81 pour 3 ddl au risque 5 %).</p>}
        </section>
        <div className="stack">
          <section className="card stack" style={{ gap: '0.5rem' }}>
            <h2 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>Tracer ce tableau</h2>
            <label className="field">Colonne en abscisse
              <select className="input" value={xCol} onChange={(e) => setXCol(Number(e.target.value))}>{t.cols.map((c, j) => <option key={j} value={j + 1}>c{j + 1} · {c.name}</option>)}</select>
            </label>
            <button className="btn btn-sm btn-primary" onClick={toPlot} disabled={!plotCols.length || t.cols[xCol - 1]?.text}>Ouvrir dans le traceur</button>
          </section>
          <SavePanel kind="table" defaultTitle={t.title || 'Tableau'} current={current} setCurrent={setCurrent} getData={() => t} onOpen={(d) => setT({ ...BLANK, ...d })} />
        </div>
      </div>
    </div>
  )
}
