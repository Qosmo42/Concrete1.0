// Ilmova Points: balance, level, badges with progress, rankings, rewards shop, history and the rules.
// Everything shown here is computed by the server; this page never adds points itself.
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { THEME_COLORS } from '../components/ProfileCard'
import './points.css'

const TABS = [['classement', '🏆 Classement'], ['badges', '🏅 Badges'], ['boutique', '🛍 Boutique'], ['historique', '🧾 Historique'], ['regles', '📏 Règles']]
const PERIODS = [['day', 'Aujourd’hui'], ['week', '7 jours'], ['month', '30 jours'], ['all', 'Depuis le début']]
const KINDS = { themes: ['theme', 'Thèmes du profil'], frames: ['frame', 'Cadres de photo'], backgrounds: ['background', 'Animations de fond'], decorations: ['decoration', 'Décorations à côté du nom'] }
const fmtDate = (iso) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

function Leaderboard({ me, onHidden }) {
  const [period, setPeriod] = useState('week')
  const [classId, setClassId] = useState('')
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    setData(null); setError(null)
    api.get(`/api/points/leaderboard?period=${period}${classId ? `&class_id=${classId}` : ''}`).then(setData).catch((e) => setError(e.message))
  }, [period, classId])
  const toggle = async () => {
    const r = await api.post('/api/points/settings', { leaderboard_hidden: !me.hidden })
    onHidden(r.hidden); setData((d) => d && { ...d })
  }
  return (
    <section className="stack">
      <div className="pt-filters">
        <div className="chip-row" role="tablist" aria-label="Période">{PERIODS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={period === k} className={`chip ${period === k ? 'active' : ''}`} onClick={() => setPeriod(k)}>{l}</button>
        ))}</div>
        {data?.classes?.length > 0 && (
          <select className="select" value={classId} onChange={(e) => setClassId(e.target.value)} aria-label="Classement de la classe" style={{ maxWidth: 240 }}>
            <option value="">Tous les élèves</option>
            {data.classes.map((c) => <option key={c.id} value={c.id}>Classe : {c.name}</option>)}
          </select>
        )}
      </div>
      {me.eligible && (
        <label className="pt-hide card">
          <input type="checkbox" checked={me.hidden} onChange={toggle} />
          <span><strong>Ne pas apparaître dans les classements</strong><br /><small className="faint">Vous gardez vos points et badges ; les autres élèves ne voient plus votre nom. Vos professeurs voient toujours le classement de leur classe.</small></span>
        </label>
      )}
      {error && <div className="alert alert-error">{error}</div>}
      {!data && !error && <span className="spinner" />}
      {data && data.rows.length === 0 && <p className="card faint" style={{ textAlign: 'center' }}>Personne n’a encore gagné de points sur cette période.</p>}
      {data && data.rows.length > 0 && (
        <ol className="pt-board">{data.rows.map((r) => (
          <li key={r.user_id} className={`pt-row ${r.me ? 'is-me' : ''} ${r.rank <= 3 ? `top${r.rank}` : ''}`}>
            <span className="pt-rank">{r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</span>
            <span className="pt-av">{r.photo ? <img src={r.photo} alt="" /> : (r.name || '?')[0].toUpperCase()}</span>
            <span className="pt-name"><Link to={`/app/u/${r.username}`}>{r.name}</Link>{r.me && <span className="badge">vous</span>}{r.hidden && <span className="badge" title="Masqué pour les autres élèves">masqué</span>}
              {r.class_name && <small className="faint">{r.class_name}</small>}</span>
            <strong className="pt-pts">{r.points} <small>pts</small></strong>
          </li>
        ))}</ol>
      )}
    </section>
  )
}

function Badges({ badges }) {
  return (
    <div className="pt-badges">{badges.map((b) => {
      const pct = Math.min(100, Math.round(100 * (b.value || 0) / (b.goal || 1)))
      return (
        <article key={b.id} className={`pt-badge card ${b.earned ? 'is-earned' : ''}`}>
          <span className="pt-badge-icon" aria-hidden="true">{b.icon}</span>
          <div className="stack" style={{ gap: '.25rem' }}>
            <strong>{b.name}</strong>
            <small className="faint">{b.description}</small>
            {b.earned
              ? <small className="pt-ok">✓ Obtenu le {new Date(b.earned_at).toLocaleDateString('fr-FR')} · +50 points</small>
              : <><span className="pt-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></span>
                <small className="faint">{b.value} / {b.goal}{b.note ? ` · ${b.note}` : ''}</small></>}
          </div>
        </article>
      )
    })}</div>
  )
}

function Shop({ onBalance }) {
  const [data, setData] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState('')
  const load = () => api.get('/api/points/rewards').then(setData).catch((e) => setMsg({ type: 'error', text: e.message }))
  useEffect(() => { load() }, [])
  if (!data) return msg ? <div className="alert alert-error">{msg.text}</div> : <span className="spinner" />
  const buy = async (kind, it) => {
    if (!window.confirm(`Acheter « ${it.label} » pour ${it.cost} points ?`)) return
    setBusy(`${kind}:${it.id}`); setMsg(null)
    try {
      const r = await api.post('/api/points/rewards', { kind, item: it.id })
      onBalance(r.balance); await load()
      setMsg({ type: 'ok', text: `« ${it.label} » est à vous. Choisissez-le dans Profil → Personnaliser.` })
    } catch (e) { setMsg({ type: 'error', text: e.message }) } finally { setBusy('') }
  }
  return (
    <section className="stack">
      {!data.eligible && <div className="alert">Les récompenses sont réservées aux élèves. Pour vous, tous les thèmes et cadres sont déjà ouverts dans votre profil.</div>}
      <p className="faint" style={{ margin: 0 }}>Solde : <strong>{data.balance}</strong> points. Dépenser des points ne fait pas baisser votre niveau ni votre classement.</p>
      {msg && <div className={`alert alert-${msg.type}`} role="status">{msg.text} {msg.type === 'ok' && <Link to="/app/profil">Personnaliser →</Link>}</div>}
      {Object.entries(KINDS).map(([key, [kind, title]]) => (
        <div key={key} className="stack" style={{ gap: '.5rem' }}>
          <h3 style={{ margin: 0, fontSize: '1rem' }}>{title}</h3>
          <div className="pt-shop">{data.items[key].map((it) => (
            <article key={it.id} className={`pt-item card ${it.owned ? 'is-owned' : ''}`}>
              <div className={`pt-preview pt-prev-${kind}`} style={kind === 'theme' ? { background: `linear-gradient(135deg, ${(THEME_COLORS[it.id] || it.colors).join(', ')})` } : undefined}>
                {kind === 'decoration' && <span>{it.emoji}</span>}
                {kind === 'frame' && <span className={`pf-avatar pf-frame-${it.id}`} style={{ '--pf-size': '54px', '--pf-accent': '#818cf8' }}><span className="pf-initials">SV</span></span>}
                {kind === 'background' && <span className={`pf pf-bg-${it.id} pt-prev-bg`}><span className="pf-anim" /></span>}
              </div>
              <strong>{it.label}</strong>
              {it.owned ? <span className="pt-ok">✓ Obtenu</span> : (
                <button className="btn btn-primary btn-sm" disabled={!data.eligible || busy === `${kind}:${it.id}` || data.balance < it.cost} onClick={() => buy(kind, it)}>
                  {data.balance < it.cost ? `🔒 ${it.cost} pts` : `Acheter · ${it.cost} pts`}
                </button>
              )}
            </article>
          ))}</div>
        </div>
      ))}
    </section>
  )
}

export default function Points() {
  const { hash } = useLocation()
  const navigate = useNavigate()
  const tab = TABS.some(([k]) => `#${k}` === hash) ? hash.slice(1) : 'classement'
  const [me, setMe] = useState(null)
  const [error, setError] = useState(null)
  const load = () => api.get('/api/points/me').then(setMe).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])
  useEffect(() => {
    const on = () => load()
    window.addEventListener('svt:points', on)
    return () => window.removeEventListener('svt:points', on)
  }, [])
  if (error) return <div className="alert alert-error">{error}</div>
  if (!me) return <span className="spinner" />
  const lv = me.level
  const earnedBadges = me.badges.filter((b) => b.earned).length
  return (
    <div className="stack" style={{ maxWidth: 1100 }}>
      <header className="page-head">
        <h1>⭐ Ilmova Points</h1>
        <p className="muted">Des points pour ce que vous apprenez vraiment : leçons, QCM, exercices, vidéos, classes en direct, devoirs rendus à temps.</p>
      </header>
      {!me.eligible && <div className="alert">Les points sont pour les élèves. Vous pouvez consulter les classements, les badges et les règles.</div>}
      <section className="pt-hero card">
        <div className="pt-level" style={{ '--p': lv.progress }}>
          <span className="pt-level-ring" aria-hidden="true" />
          <span className="pt-level-n"><small>Niveau</small>{lv.level}</span>
        </div>
        <div className="pt-stats">
          <div><strong>{me.balance}</strong><small>points disponibles</small></div>
          <div><strong>{me.earned}</strong><small>points gagnés au total</small></div>
          <div><strong>{me.today}<span className="faint"> / {me.daily_cap}</span></strong><small>aujourd’hui (limite)</small></div>
          <div><strong>{earnedBadges}<span className="faint"> / {me.badges.length}</span></strong><small>badges</small></div>
        </div>
        <div className="pt-next">
          <span className="pt-bar"><span style={{ width: `${lv.progress}%` }} /></span>
          <small className="faint">{lv.next - me.earned} points avant le niveau {lv.level + 1}</small>
        </div>
      </section>

      <div className="chip-row pt-tabs" role="tablist">{TABS.map(([k, l]) => (
        <button key={k} role="tab" aria-selected={tab === k} className={`chip ${tab === k ? 'active' : ''}`} onClick={() => navigate(`#${k}`, { replace: true })}>{l}</button>
      ))}</div>

      {tab === 'classement' && <Leaderboard me={me} onHidden={(h) => setMe({ ...me, hidden: h })} />}
      {tab === 'badges' && <Badges badges={me.badges} />}
      {tab === 'boutique' && <Shop onBalance={(b) => setMe({ ...me, balance: b })} />}
      {tab === 'historique' && (
        me.history.length === 0 ? <p className="card faint" style={{ textAlign: 'center' }}>Pas encore de points. Terminez une leçon ou un QCM pour commencer.</p> : (
          <ul className="pt-history card">{me.history.map((h) => (
            <li key={h.id}><span className={h.amount > 0 ? 'pt-plus' : 'pt-minus'}>{h.amount > 0 ? '+' : ''}{h.amount}</span>
              <span><strong>{h.label}</strong>{h.ref && <small className="faint"> · {h.ref}</small>}</span>
              <small className="faint">{fmtDate(h.at)}</small></li>
          ))}</ul>
        ))}
      {tab === 'regles' && (
        <section className="card stack">
          <table className="table pt-rules"><thead><tr><th>Action</th><th>Points</th><th>Maximum par jour</th></tr></thead>
            <tbody>{me.rules.map((r) => <tr key={r.kind}><td>{r.label}</td><td>+{r.points}</td><td>{r.per_day ?? '—'}</td></tr>)}</tbody></table>
          <ul className="faint" style={{ margin: 0, paddingInlineStart: '1.1rem' }}>
            <li>Chaque leçon, exercice, vidéo, question ou devoir ne rapporte des points qu’une seule fois.</li>
            <li>Une leçon compte seulement si elle est restée ouverte au moins 45 secondes avant d’être terminée (20 s pour un exercice). Recharger la page ne donne rien.</li>
            <li>Une question de QCM rapporte seulement si votre toute première réponse est juste : refaire les mêmes questions après avoir vu la correction ne rapporte plus.</li>
            <li>Une vidéo compte quand 85 % ont réellement été regardés (le serveur mesure le temps). Une classe en direct compte après 10 minutes de présence.</li>
            <li>Au maximum {me.daily_cap} points par jour (hors badges). Les professeurs et l’administration peuvent corriger des points en cas d’erreur ou de triche.</li>
          </ul>
        </section>
      )}
    </div>
  )
}
