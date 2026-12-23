// Minéraux et roches du programme (métamorphisme, granitisation, subduction, obduction):
// fiches, clé de détermination et entraînement à la reconnaissance.
import { useMemo, useState } from 'react'
import { ToolHeader } from '../../components/workspace'

export const MINERALS = [
  { id: 'quartz', name: 'Quartz', ar: 'الكوارتز', formula: 'SiO₂', look: 'Incolore à gris, éclat vitreux, pas de clivage, très dur (raye le verre).', context: 'Granite, gneiss, micaschiste, grès.', tags: ['granite', 'continental'] },
  { id: 'orthose', name: 'Feldspath potassique (orthose)', ar: 'الفلدسبات البوتاسي', formula: 'KAlSi₃O₈', look: 'Blanc à rose, opaque, clivages nets.', context: 'Granite (minéral essentiel), gneiss.', tags: ['granite'] },
  { id: 'plagioclase', name: 'Feldspath plagioclase', ar: 'البلاجيوكلاز', formula: '(Na,Ca)(Al,Si)₄O₈', look: 'Blanc, en baguettes (microlites) dans les basaltes et andésites.', context: 'Granite, basalte, gabbro, andésite.', tags: ['granite', 'oceanique', 'subduction'] },
  { id: 'biotite', name: 'Mica noir (biotite)', ar: 'الميكا السوداء', formula: 'K(Mg,Fe)₃AlSi₃O₁₀(OH)₂', look: 'Noir, en paillettes brillantes qui se débitent en feuillets.', context: 'Granite, micaschiste, gneiss.', tags: ['granite', 'metamorphique'] },
  { id: 'muscovite', name: 'Mica blanc (muscovite)', ar: 'الميكا البيضاء', formula: 'KAl₂AlSi₃O₁₀(OH)₂', look: 'Paillettes argentées, feuilletées.', context: 'Granite, micaschiste.', tags: ['granite', 'metamorphique'] },
  { id: 'olivine', name: 'Olivine', ar: 'الزبرجد', formula: '(Mg,Fe)₂SiO₄', look: 'Vert bouteille, en grains.', context: 'Péridotite du manteau, certains basaltes et gabbros.', tags: ['oceanique', 'manteau'] },
  { id: 'pyroxene', name: 'Pyroxène', ar: 'البيروكسين', formula: '(Mg,Fe,Ca)SiO₃', look: 'Noir verdâtre, prismes trapus.', context: 'Gabbro, basalte, péridotite, andésite.', tags: ['oceanique', 'subduction'] },
  { id: 'amphibole', name: 'Amphibole (hornblende)', ar: 'الأمفيبول', formula: 'silicate hydraté de Ca, Mg, Fe', look: 'Noir, prismes allongés.', context: 'Andésite, diorite, métagabbro (hydratation de la croûte océanique).', tags: ['subduction'] },
  { id: 'chlorite', name: 'Chlorite', ar: 'الكلوريت', formula: 'silicate hydraté de Mg, Fe, Al', look: 'Vert, en petites paillettes.', context: 'Métagabbro du faciès schiste vert (hydratation à faible température) ; schistes de bas degré.', tags: ['metamorphique', 'subduction'] },
  { id: 'glaucophane', name: 'Glaucophane', ar: 'الغلوكوفان', formula: 'amphibole sodique', look: 'Bleu sombre, en baguettes.', context: 'Faciès schiste bleu : métamorphisme haute pression – basse température de la plaque en subduction.', tags: ['metamorphique', 'subduction'] },
  { id: 'jadeite', name: 'Jadéite', ar: 'الجاديت', formula: 'NaAlSi₂O₆ (pyroxène sodique)', look: 'Vert pâle.', context: 'Faciès éclogite (avec le grenat) : très haute pression en profondeur dans la zone de subduction.', tags: ['metamorphique', 'subduction'] },
  { id: 'grenat', name: 'Grenat', ar: 'العقيق', formula: '(Fe,Mg,Ca)₃Al₂(SiO₄)₃', look: 'Rouge sombre, cristaux arrondis (dodécaèdres).', context: 'Éclogite (subduction), micaschistes et gneiss (métamorphisme régional).', tags: ['metamorphique', 'subduction'] },
  { id: 'andalousite', name: 'Andalousite', ar: 'الأندلوسيت', formula: 'Al₂SiO₅', look: 'Prismes à section carrée, parfois en croix (chiastolite).', context: 'Minéral index de basse pression : métamorphisme de contact autour d’un granite.', tags: ['metamorphique', 'index'] },
  { id: 'disthene', name: 'Disthène', ar: 'الديستين', formula: 'Al₂SiO₅', look: 'Lames bleutées allongées.', context: 'Minéral index de haute pression (métamorphisme régional de collision, enfouissement).', tags: ['metamorphique', 'index'] },
  { id: 'sillimanite', name: 'Sillimanite', ar: 'السيليمانيت', formula: 'Al₂SiO₅', look: 'Fines aiguilles ou fibres blanches.', context: 'Minéral index de haute température (gneiss, proche de l’anatexie).', tags: ['metamorphique', 'index'] },
  { id: 'staurotide', name: 'Staurotide', ar: 'الستوروليت', formula: 'silicate de Fe, Al', look: 'Prismes bruns, macles en croix.', context: 'Micaschistes de degré moyen (métamorphisme régional).', tags: ['metamorphique', 'index'] },
  { id: 'cordierite', name: 'Cordiérite', ar: 'الكورديريت', formula: 'silicate de Mg, Fe, Al', look: 'Grains gris-bleu, taches dans les cornéennes.', context: 'Métamorphisme de contact et gneiss de haute température.', tags: ['metamorphique', 'index'] },
]

export const ROCKS = [
  { id: 'granite', name: 'Granite', family: 'Magmatique plutonique', look: 'Structure grenue (tous les cristaux visibles, jointifs).', minerals: ['quartz', 'orthose', 'plagioclase', 'biotite', 'muscovite'], meaning: 'Refroidissement lent d’un magma en profondeur ; granite d’anatexie (fusion partielle de la croûte) ou intrusif.', chapter: 'Granitisation' },
  { id: 'migmatite', name: 'Migmatite', family: 'Métamorphique / anatexie', look: 'Alternance de lits clairs granitiques (leucosome) et sombres (mélanosome).', minerals: ['quartz', 'orthose', 'biotite', 'sillimanite'], meaning: 'Fusion partielle de la croûte continentale : début de l’anatexie, passage gneiss → granite.', chapter: 'Granitisation' },
  { id: 'gneiss', name: 'Gneiss', family: 'Métamorphique', look: 'Foliation : lits clairs (quartz, feldspaths) et lits sombres (micas).', minerals: ['quartz', 'orthose', 'biotite', 'sillimanite', 'grenat'], meaning: 'Métamorphisme régional de haut degré (haute température).', chapter: 'Métamorphisme' },
  { id: 'micaschiste', name: 'Micaschiste', family: 'Métamorphique', look: 'Schistosité, nombreuses paillettes de micas, parfois grenats ou staurotide.', minerals: ['muscovite', 'biotite', 'quartz', 'grenat', 'staurotide', 'disthene'], meaning: 'Métamorphisme régional de degré moyen.', chapter: 'Métamorphisme' },
  { id: 'schiste', name: 'Schiste (argilite) et ardoise', family: 'Métamorphique de bas degré', look: 'Roche à grain très fin, se débite en feuillets (schistosité).', minerals: ['muscovite', 'chlorite', 'quartz'], meaning: 'Premier stade de transformation d’une roche argileuse.', chapter: 'Métamorphisme' },
  { id: 'corneenne', name: 'Cornéenne', family: 'Métamorphique de contact', look: 'Roche dure, massive, sans schistosité, souvent tachetée (andalousite, cordiérite).', minerals: ['andalousite', 'cordierite', 'biotite', 'quartz'], meaning: 'Métamorphisme de contact (haute température, basse pression) dans l’auréole d’un granite intrusif.', chapter: 'Métamorphisme' },
  { id: 'basalte', name: 'Basalte', family: 'Magmatique volcanique', look: 'Structure microlitique : microlites et verre, quelques phénocristaux.', minerals: ['plagioclase', 'pyroxene', 'olivine'], meaning: 'Refroidissement rapide en surface ; partie supérieure de la croûte océanique (dorsale).', chapter: 'Subduction / obduction' },
  { id: 'gabbro', name: 'Gabbro', family: 'Magmatique plutonique', look: 'Structure grenue, roche sombre.', minerals: ['plagioclase', 'pyroxene', 'olivine'], meaning: 'Même composition que le basalte, cristallisé lentement : partie profonde de la croûte océanique.', chapter: 'Subduction / obduction' },
  { id: 'peridotite', name: 'Péridotite', family: 'Roche du manteau', look: 'Grenue, verte (olivine dominante).', minerals: ['olivine', 'pyroxene'], meaning: 'Manteau lithosphérique ; présente à la base des ophiolites (obduction).', chapter: 'Obduction' },
  { id: 'andesite', name: 'Andésite', family: 'Magmatique volcanique', look: 'Microlitique, souvent grise, phénocristaux de plagioclase et d’amphibole.', minerals: ['plagioclase', 'amphibole', 'pyroxene'], meaning: 'Volcanisme des zones de subduction (magma issu de la fusion partielle du manteau hydraté).', chapter: 'Subduction' },
  { id: 'granodiorite', name: 'Granodiorite / diorite', family: 'Magmatique plutonique', look: 'Grenue, minéraux clairs et sombres (amphibole).', minerals: ['plagioclase', 'quartz', 'amphibole', 'biotite'], meaning: 'Plutonisme des zones de subduction (équivalent grenu de l’andésite).', chapter: 'Subduction' },
  { id: 'metagabbro-vert', name: 'Métagabbro à chlorite et actinote (schiste vert)', family: 'Métamorphique (subduction)', look: 'Gabbro dont les minéraux sont entourés de couronnes vertes.', minerals: ['chlorite', 'amphibole', 'plagioclase'], meaning: 'Hydratation de la croûte océanique en s’éloignant de la dorsale (faciès schiste vert).', chapter: 'Subduction' },
  { id: 'schiste-bleu', name: 'Métagabbro à glaucophane (schiste bleu)', family: 'Métamorphique HP-BT', look: 'Roche bleutée à glaucophane.', minerals: ['glaucophane', 'plagioclase'], meaning: 'Enfouissement de la plaque plongeante : haute pression, basse température.', chapter: 'Subduction' },
  { id: 'eclogite', name: 'Éclogite', family: 'Métamorphique THP', look: 'Grenats rouges dans un fond vert (jadéite).', minerals: ['grenat', 'jadeite'], meaning: 'Plus grande profondeur de subduction (très haute pression) ; la roche devient plus dense et entraîne la plaque.', chapter: 'Subduction' },
]

const KEY = {
  q: 'Les cristaux sont-ils tous visibles à l’œil nu et jointifs (structure grenue) ?',
  yes: {
    q: 'La roche présente-t-elle une orientation (lits, feuillets, foliation) ?',
    yes: {
      q: 'Voit-on des parties claires granitiques mêlées à des parties sombres litées ?',
      yes: { r: 'migmatite' },
      no: { q: 'Lits clairs (quartz, feldspaths) bien séparés des lits sombres ?', yes: { r: 'gneiss' }, no: { r: 'micaschiste' } },
    },
    no: {
      q: 'La roche est-elle claire, riche en quartz et feldspaths ?',
      yes: { r: 'granite' },
      no: {
        q: 'La roche est-elle verte, faite surtout d’olivine ?',
        yes: { r: 'peridotite' },
        no: { q: 'Présence de grenats rouges dans un fond vert ?', yes: { r: 'eclogite' }, no: { q: 'Teinte bleutée (glaucophane) ?', yes: { r: 'schiste-bleu' }, no: { q: 'Couronnes de minéraux verts (chlorite, actinote) autour des pyroxènes ?', yes: { r: 'metagabbro-vert' }, no: { q: 'Présence d’amphibole et d’un peu de quartz (roche « poivre et sel ») ?', yes: { r: 'granodiorite' }, no: { r: 'gabbro' } } } } },
      },
    },
  },
  no: {
    q: 'Voit-on des microlites et du verre (structure microlitique) ?',
    yes: { q: 'La roche est-elle noire, avec olivine ou pyroxène ?', yes: { r: 'basalte' }, no: { r: 'andesite' } },
    no: { q: 'Se débite-t-elle en feuillets fins ?', yes: { r: 'schiste' }, no: { r: 'corneenne' } },
  },
}

const minName = (id) => MINERALS.find((m) => m.id === id)?.name || id

function Key() {
  const [path, setPath] = useState([])
  const node = path.reduce((n, a) => n[a], KEY)
  const rock = node.r && ROCKS.find((r) => r.id === node.r)
  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>Clé de détermination</h2>
      {path.length > 0 && <ol className="faint steps-list">{path.map((a, i) => <li key={i}>{path.slice(0, i).reduce((n, x) => n[x], KEY).q} → <strong>{a === 'yes' ? 'oui' : 'non'}</strong></li>)}</ol>}
      {rock ? (
        <div className="alert alert-ok stack" style={{ gap: '0.3rem', color: 'var(--text)' }}>
          <strong style={{ fontSize: '1.1rem' }}>{rock.name}</strong>
          <span>{rock.family} · {rock.look}</span>
          <span>Minéraux : {rock.minerals.map(minName).join(', ')}</span>
          <span><strong>Signification :</strong> {rock.meaning}</span>
        </div>
      ) : (
        <>
          <p style={{ margin: 0, fontWeight: 600 }}>{node.q}</p>
          <div className="row"><button className="btn btn-sm btn-primary" onClick={() => setPath([...path, 'yes'])}>Oui</button><button className="btn btn-sm" onClick={() => setPath([...path, 'no'])}>Non</button></div>
        </>
      )}
      {path.length > 0 && <div className="row"><button className="btn btn-sm btn-ghost" onClick={() => setPath(path.slice(0, -1))}>← Revenir</button><button className="btn btn-sm btn-ghost" onClick={() => setPath([])}>Recommencer</button></div>}
      <p className="faint" style={{ margin: 0 }}>Clé simplifiée limitée aux roches du programme ; une observation réelle demande l’échantillon et la lame mince.</p>
    </section>
  )
}

function Quiz() {
  const [seed, setSeed] = useState(1)
  const [answer, setAnswer] = useState(null)
  const [score, setScore] = useState([0, 0])
  const q = useMemo(() => {
    const r = ROCKS[(seed * 7) % ROCKS.length]
    const opts = [r, ...ROCKS.filter((x) => x.id !== r.id).sort((a, b) => ((a.id.length * seed) % 7) - ((b.id.length * seed) % 7)).slice(0, 3)]
    return { r, opts: opts.sort((a, b) => ((a.name.charCodeAt(1) + seed) % 5) - ((b.name.charCodeAt(1) + seed) % 5)) }
  }, [seed])
  const pick = (id) => { if (answer) return; setAnswer(id); setScore(([g, n]) => [g + (id === q.r.id ? 1 : 0), n + 1]) }
  return (
    <section className="card stack">
      <div className="row" style={{ justifyContent: 'space-between' }}><h2 className="section-title" style={{ margin: 0 }}>Entraînement : quelle roche ?</h2><span className="badge badge-cyan">{score[0]} / {score[1]}</span></div>
      <p style={{ margin: 0 }}><strong>Aspect :</strong> {q.r.look}<br /><strong>Minéraux :</strong> {q.r.minerals.map(minName).join(', ')}</p>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.5rem' }}>
        {q.opts.map((o) => (
          <button key={o.id} className={`btn ${answer && o.id === q.r.id ? 'btn-primary' : ''}`} style={{ whiteSpace: 'normal', borderColor: answer === o.id && o.id !== q.r.id ? 'var(--red)' : undefined }} onClick={() => pick(o.id)}>{o.name}</button>
        ))}
      </div>
      {answer && <div className={`alert ${answer === q.r.id ? 'alert-ok' : 'alert-error'}`}>{answer === q.r.id ? 'Exact. ' : `Non : c’est ${q.r.name}. `}{q.r.meaning}</div>}
      {answer && <button className="btn btn-sm" style={{ justifySelf: 'start' }} onClick={() => { setSeed(seed + 1); setAnswer(null) }}>Question suivante →</button>}
    </section>
  )
}

export default function Rocks() {
  const [tag, setTag] = useState('')
  const [q, setQ] = useState('')
  const TAGS = [['', 'Tous'], ['granite', 'Granite'], ['metamorphique', 'Métamorphisme'], ['index', 'Minéraux index'], ['subduction', 'Subduction'], ['oceanique', 'Croûte océanique']]
  const list = MINERALS.filter((m) => (!tag || m.tags.includes(tag)) && (!q || `${m.name} ${m.context}`.toLowerCase().includes(q.toLowerCase())))
  return (
    <div className="tool-shell">
      <ToolHeader icon="cube" title="Minéraux et roches">Les minéraux et roches des chapitres de géologie (subduction, obduction, collision, métamorphisme, granitisation) : fiches, clé de détermination et entraînement.</ToolHeader>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', alignItems: 'start' }}>
        <Key />
        <Quiz />
      </div>
      <section className="stack" style={{ gap: '0.6rem' }}>
        <div className="row">
          <h2 className="section-title" style={{ margin: 0 }}>Fiches minéraux</h2>
          <input className="input" style={{ maxWidth: 240 }} placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un minéral" />
          <div className="chip-row">{TAGS.map(([k, l]) => <button key={k} className="chip" aria-pressed={tag === k} onClick={() => setTag(k)}>{l}</button>)}</div>
        </div>
        <div className="tool-grid">
          {list.map((m) => (
            <article key={m.id} className="card stack" style={{ gap: '0.3rem' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}><h3 style={{ margin: 0, fontSize: '1rem' }}>{m.name}</h3><span className="ar faint" lang="ar" dir="rtl">{m.ar}</span></div>
              <span className="mono faint">{m.formula}</span>
              <p style={{ margin: 0, fontSize: '0.88rem' }}>{m.look}</p>
              <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>{m.context}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="card" style={{ overflowX: 'auto' }}>
        <h2 className="section-title">Roches</h2>
        <table className="table"><thead><tr><th>Roche</th><th>Famille</th><th>Minéraux</th><th>Signification</th></tr></thead>
          <tbody>{ROCKS.map((r) => <tr key={r.id}><td><strong>{r.name}</strong></td><td>{r.family}</td><td>{r.minerals.map(minName).join(', ')}</td><td>{r.meaning}</td></tr>)}</tbody></table>
      </section>
    </div>
  )
}
