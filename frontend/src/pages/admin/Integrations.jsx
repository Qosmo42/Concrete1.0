// v9.2 — Intégrations & API: every external service configured from here instead of .env.
// Secrets are write-only: the server only says « configurée · ••••1234 ».
import { useMemo, useState } from 'react'
import Icon from '../../components/Icon'
import { ErrorState, Loading } from '../../components/States'
import { api } from '../../lib/api'
import { useFetch } from '../../lib/useFetch'

const SOURCE = {
  admin: ['pill-info', 'défini ici'],
  env: ['pill-plain', 'valeur du serveur (.env)'],
  default: ['pill-plain', 'valeur par défaut'],
  broken: ['pill-bad', 'à ressaisir'],
}
const KEY_LINKS = {
  ai: ['https://openrouter.ai/keys', 'Créer une clé OpenRouter'],
  gemini: ['https://aistudio.google.com/apikey', 'Créer une clé Gemini'],
  images: ['https://dash.cloudflare.com/?to=/:account/ai/workers-ai', 'Ouvrir Cloudflare Workers AI'],
}

const show = (f, v) => (f.kind === 'list' ? (v || []).join(', ') : v ?? '')

function groupStatus(group, fields) {
  const mine = fields.filter((f) => f.group === group.id)
  if (mine.some((f) => f.source === 'broken')) return ['pill-bad', 'Clé à ressaisir']
  const secrets = mine.filter((f) => f.kind === 'secret')
  const val = (k) => mine.find((f) => f.key === k)
  switch (group.id) {
    case 'ai': return val('OPENROUTER_API_KEY').is_set ? ['pill-ok', 'Connecté'] : ['pill-warn', 'Clé manquante']
    case 'gemini': return val('GEMINI_API_KEY').is_set ? ['pill-ok', val('GEMINI_MODE').value === 'off' ? 'Clé enregistrée' : 'Actif'] : ['pill-plain', 'Non configuré']
    case 'ai_extra': return val('AI_EXTRA_MODE').value !== 'off' && val('AI_EXTRA_BASE_URL').value ? ['pill-ok', 'Actif'] : ['pill-plain', 'Désactivé']
    case 'images': return val('IMAGE_GEN_PROVIDER').value === 'off' ? ['pill-plain', 'Désactivé'] : ['pill-ok', val('CLOUDFLARE_API_TOKEN').is_set ? 'Cloudflare' : 'Pollinations (gratuit)']
    case 'email': return val('SMTP_HOST').value ? ['pill-ok', 'Configuré'] : ['pill-plain', 'Liens à copier']
    case 'calls': return secrets.every((f) => f.is_set) && val('TURN_URLS').value?.length ? ['pill-ok', 'Relais actif'] : ['pill-plain', 'STUN public']
    default: return ['pill-plain', 'Réglages']
  }
}

function Field({ f, draft, setDraft }) {
  const [reveal, setReveal] = useState(false)
  const changed = f.key in draft
  const value = changed ? draft[f.key] : f.kind === 'secret' ? '' : show(f, f.value)
  const set = (v) => setDraft((d) => ({ ...d, [f.key]: v }))
  const reset = () => setDraft((d) => ({ ...d, [f.key]: null }))
  const undo = () => setDraft((d) => { const n = { ...d }; delete n[f.key]; return n })
  const [cls, label] = SOURCE[f.source] || SOURCE.default
  let control
  if (f.kind === 'secret') {
    control = (
      <>
        {f.is_set && !changed && (
          <div className="secret-state"><Icon name="lock" size={15} /><span>Configurée</span><code>{f.preview}</code></div>
        )}
        {draft[f.key] === null ? (
          <div className="secret-state">La valeur de .env sera utilisée après enregistrement.</div>
        ) : (
          <div className="secret-box">
            <input className="input" type={reveal ? 'text' : 'password'} autoComplete="new-password" spellCheck={false}
              placeholder={f.is_set ? 'Coller une nouvelle valeur pour remplacer' : (f.placeholder || 'Coller la clé ici')}
              value={value} onChange={(e) => set(e.target.value)} aria-label={f.label} />
            <button type="button" className="btn btn-ghost btn-sm icon-btn" onClick={() => setReveal((r) => !r)} aria-label={reveal ? 'Masquer' : 'Afficher'}>
              <Icon name={reveal ? 'eyeOff' : 'eye'} size={17} />
            </button>
          </div>
        )}
      </>
    )
  } else if (f.kind === 'bool') {
    const on = changed ? !!draft[f.key] : !!f.value
    control = (
      <label className="switch"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /><span className="track" /><span>{on ? 'Activé' : 'Désactivé'}</span></label>
    )
  } else if (f.kind === 'select') {
    control = (
      <select className="select" value={value ?? ''} onChange={(e) => set(e.target.value)} aria-label={f.label}>
        {f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    )
  } else {
    control = <input className="input" type={f.kind === 'int' ? 'number' : 'text'} min={f.min} max={f.max} value={value ?? ''}
      placeholder={f.placeholder || ''} onChange={(e) => set(e.target.value)} aria-label={f.label} spellCheck={false} />
  }
  return (
    <div className="set-field">
      <label>{f.label}{f.help && <small>{f.help}</small>}</label>
      <div className="set-control">
        {control}
        <div className="set-meta">
          <span className={`pill ${cls}`}>{label}</span>
          {changed && draft[f.key] !== null && <span className="pill pill-warn">modifié</span>}
          {changed && <button type="button" className="link-btn" onClick={undo}>Annuler</button>}
          {!changed && f.overridden && <button type="button" className="link-btn" onClick={reset}>Rétablir la valeur de .env</button>}
        </div>
      </div>
    </div>
  )
}

function GroupCard({ group, fields, presets, onSaved }) {
  const [draft, setDraft] = useState({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [test, setTest] = useState(null)
  const [askPwd, setAskPwd] = useState(false)
  const [pwd, setPwd] = useState('')
  const mine = fields.filter((f) => f.group === group.id)
  const dirty = Object.keys(draft).length > 0
  const touchesSecret = Object.keys(draft).some((k) => mine.find((f) => f.key === k)?.kind === 'secret')
  const [cls, label] = groupStatus(group, fields)
  const link = KEY_LINKS[group.id]

  const save = async (password) => {
    setBusy(true)
    setMsg(null)
    const changes = Object.fromEntries(Object.entries(draft).filter(([k, v]) => {
      const f = mine.find((x) => x.key === k)
      return !(f.kind === 'secret' && v === '')
    }))
    try {
      const data = await api.put('/api/admin/integrations', { changes, password })
      setDraft({})
      setAskPwd(false)
      setPwd('')
      setMsg({ type: 'ok', text: 'Enregistré. Les nouveaux réglages sont actifs immédiatement.' })
      onSaved(data)
    } catch (e) {
      setMsg({ type: 'error', text: e.message })
    } finally {
      setBusy(false)
    }
  }
  const runTest = async () => {
    setTest({ busy: true })
    try {
      setTest(await api.post('/api/admin/integrations/test', { service: group.test }))
    } catch (e) {
      setTest({ ok: false, message: e.message })
    }
  }
  const applyPreset = (p) => setDraft((d) => ({ ...d, AI_EXTRA_NAME: p.name, AI_EXTRA_BASE_URL: p.base_url, AI_EXTRA_MODELS: p.models,
    AI_EXTRA_VISION: !!p.vision, AI_EXTRA_MODE: d.AI_EXTRA_MODE && d.AI_EXTRA_MODE !== 'off' ? d.AI_EXTRA_MODE : 'fallback' }))

  return (
    <section className="adm-card" id={`grp-${group.id}`}>
      <div className="adm-card-head">
        <h2><Icon name={group.icon} size={19} /> {group.title}</h2>
        <span className={`pill ${cls}`}>{label}</span>
      </div>
      <div className="adm-card-body">
        {group.help && <p className="faint" style={{ margin: 0 }}>{group.help}{link && <> · <a href={link[0]} target="_blank" rel="noreferrer">{link[1]} ↗</a></>}</p>}
        {group.id === 'ai_extra' && (
          <div className="presets">
            <span className="faint">Modèles prêts :</span>
            {presets.map((p) => <button key={p.id} type="button" className="btn btn-sm" onClick={() => applyPreset(p)} title={p.note}>{p.name}</button>)}
          </div>
        )}
        <div className="set-list">
          {mine.map((f) => <Field key={f.key} f={f} draft={draft} setDraft={setDraft} />)}
        </div>
        {askPwd && (
          <form className="secret-state" style={{ display: 'grid', gap: '.5rem' }} onSubmit={(e) => { e.preventDefault(); save(pwd) }}>
            <span><Icon name="shield" size={15} /> Pour modifier une clé ou un mot de passe, confirmez avec <strong>votre</strong> mot de passe.</span>
            <div className="row">
              <input className="input" style={{ flex: 1 }} type="password" autoFocus autoComplete="current-password" value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="Votre mot de passe" aria-label="Votre mot de passe" />
              <button className="btn btn-primary btn-sm" disabled={!pwd || busy}>Confirmer</button>
              <button type="button" className="btn btn-sm" onClick={() => setAskPwd(false)}>Annuler</button>
            </div>
          </form>
        )}
        {msg && <div className={`alert alert-${msg.type}`} role="status">{msg.text}</div>}
        {test && !test.busy && <div className={`alert ${test.ok ? 'alert-ok' : 'alert-error'} test-result`} role="status">{test.ok ? '✓ ' : '✗ '}{test.message}</div>}
      </div>
      <div className="adm-card-foot">
        {group.test && <button className="btn btn-sm" onClick={runTest} disabled={dirty || test?.busy} title={dirty ? 'Enregistrez d’abord' : ''}>
          {test?.busy ? <><span className="spinner" /> Test…</> : <><Icon name="plug" size={16} /> Tester la connexion</>}
        </button>}
        <button className="btn btn-primary btn-sm" disabled={!dirty || busy} onClick={() => (touchesSecret ? setAskPwd(true) : save())}>
          {busy ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>
    </section>
  )
}

export default function Integrations() {
  const { data, error, loading, reload } = useFetch('/api/admin/integrations')
  const [saved, setInfo] = useState(null)
  const info = saved || data
  const counts = useMemo(() => {
    if (!info) return null
    const secrets = info.fields.filter((f) => f.kind === 'secret')
    return { set: secrets.filter((f) => f.is_set).length, total: secrets.length, admin: info.fields.filter((f) => f.source === 'admin').length }
  }, [info])

  if (loading && !info) return <Loading />
  if (error && !info) return <ErrorState error={error} onRetry={reload} />
  return (
    <div className="adm-page">
      <header className="adm-head">
        <div>
          <h1>Intégrations & API</h1>
          <p>Ajoutez vos clés API et réglez les services externes ici, sans modifier le fichier <code>.env</code> ni redémarrer le serveur.
            Les valeurs saisies ici remplacent celles de <code>.env</code>.</p>
        </div>
      </header>
      <div className="adm-stats">
        <div className={`adm-stat ${counts.set ? 'tone-ok' : 'tone-warn'}`}><b>{counts.set} / {counts.total}</b><span>clés et secrets configurés</span></div>
        <div className="adm-stat"><b>{counts.admin}</b><span>réglages définis depuis cette page</span></div>
        <div className="adm-stat tone-ok"><b><Icon name="lock" size={20} /></b><span>chiffrés (AES) · jamais renvoyés au navigateur</span></div>
      </div>
      {info.broken.length > 0 && (
        <div className="alert alert-error">La clé secrète du serveur (SECRET_KEY) a changé : {info.broken.join(', ')} ne peuvent plus être lus. Saisissez-les à nouveau.</div>
      )}
      <nav className="presets" aria-label="Aller à">
        {info.groups.map((g) => <a key={g.id} className="btn btn-sm btn-ghost" href={`#grp-${g.id}`}><Icon name={g.icon} size={15} /> {g.title.split(' — ')[0]}</a>)}
      </nav>
      {info.groups.map((g) => <GroupCard key={g.id} group={g} fields={info.fields} presets={info.presets} onSaved={setInfo} />)}
      <p className="faint" style={{ margin: 0 }}>Chaque modification est inscrite au journal d’audit (le nom du réglage, jamais sa valeur).</p>
    </div>
  )
}
