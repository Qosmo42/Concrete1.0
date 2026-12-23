import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { api, streamChat } from '../lib/api'
import AttachmentPicker, { AttachmentChips } from '../components/AttachmentPicker'
import { usePrefs } from '../lib/prefs'
import Icon from '../components/Icon'
import ListenButton from '../components/ListenButton'
import { canListen, canSpeak, listen, speak, speechLangOf, stopSpeaking } from '../lib/speech'
import { SUBJECT_EMOJI, useSubjects } from '../lib/subjects'
import './assistant.css'

const Markdown = lazy(() => import('../components/Markdown'))

const MODES = [
  { id: 'simple', label: 'Explication simple', hint: 'Mots simples, analogie' },
  { id: 'bac', label: 'Mode BAC', hint: 'Réponse concise type examen' },
  { id: 'detaille', label: 'Explication détaillée', hint: 'Étape par étape' },
  { id: 'darija', label: 'Darija', hint: 'شرح بالدارجة' },
  { id: 'resume', label: 'Résumé', hint: 'Synthèse de la leçon' },
  { id: 'analyse', label: 'Analyse documentaire', hint: 'Méthodologie en 6 étapes' },
  { id: 'correction', label: 'Correction', hint: 'Corriger votre réponse' },
  { id: 'etapes', label: 'Résolution pas à pas', hint: 'Maths / PC : méthode, calcul, vérification' },
  { id: 'dissertation', label: 'Dissertation', hint: 'Philo : problématique, plan, arguments' },
  { id: 'traduction', label: 'Traduction', hint: 'Anglais ⇄ français / arabe, avec explications' },
  { id: 'grammaire', label: 'Grammaire', hint: 'Anglais : règle, exemples, correction' },
]

// Example questions per subject for the empty state (null = automatic detection).
const EXAMPLES = {
  auto: ['Explique-moi le rôle de l’ARN messager', 'Comment étudier les variations de f(x) = x·e^(−x) ?', 'Qu’est-ce que la conscience selon Descartes ?'],
  svt: ['Explique-moi le rôle de l’ARN messager', 'Quelle est la différence entre mitose et méiose ?', 'شنو هي الطفرة؟'],
  math: ['Étudie la continuité de f(x) = (x²−1)/(x−1)', 'Comment calculer une intégrale par parties ?', 'Explique la forme exponentielle d’un nombre complexe'],
  pc: ['Comment établir l’équation différentielle d’un circuit RC ?', 'Explique la deuxième loi de Newton avec un exemple', 'C’est quoi un dosage acido-basique ?'],
  anglais: ['Explain the difference between the present perfect and the past simple', 'Correct my sentence: "If I would have time, I will come"', 'Give me a plan for an argumentative essay'],
  philo: ['Analyse le sujet : « Peut-on être libre sans autrui ? »', 'Quelle est la différence entre vérité et réalité ?', 'Comment rédiger une introduction de dissertation ?'],
}
const SUBJECT_MODES = { math: 'etapes', pc: 'etapes', philo: 'dissertation', anglais: 'grammaire' }

// Browser/network errors arrive in English ("The operation was aborted", "Failed to fetch"...).
// Students should always get a clear French explanation instead.
function friendlyError(err) {
  if (err?.status === 429) return err.message
  if (err?.status >= 400 && err?.message && !/^Erreur \d+$/.test(err.message)) return err.message
  if (err?.message === 'stream-ended' || err?.name === 'AbortError' || err?.name === 'TypeError') {
    return 'La connexion a été interrompue avant la fin de la réponse. Les modèles gratuits sont parfois lents ou surchargés : cliquez sur « Réessayer ».'
  }
  return 'Une erreur inattendue est survenue. Réessayez dans un instant.'
}

const loadChat = (store) => {
  try {
    return JSON.parse(sessionStorage.getItem(store)) || []
  } catch {
    return []
  }
}

function Sources({ msg }) {
  const { t } = usePrefs()
  if (!msg.meta) return null
  const { sources, sufficient } = msg.meta
  return (
    <div className="sources">
      {!sources.length ? (
        <div className="alert alert-warn">⚠️ {t('chat.noSources')}</div>
      ) : (
        <>
          {!sufficient && <div className="alert alert-warn">⚠️ {t('chat.partial')}</div>}
          <details>
            <summary>
              {t('chat.sources')} ({sources.length}) :{' '}
              <span className="source-titles">{[...new Set(sources.map((x) => x.title))].join(' · ')}</span>
            </summary>
            <ul className="source-list">
              {sources.map((s) => (
                <li key={s.label}>
                  <span className="badge badge-cyan">{s.label}</span>{' '}
                  <strong>{s.title}</strong>
                  {s.page ? <span className="faint"> · {t('chat.page')} {s.page}</span> : null}{' '}
                  {s.verified ? <span className="badge badge-green">✓</span> : s.origin === 'ai_draft'
                    ? <span className="badge badge-amber">🤖 Rédigé par IA, non vérifié</span>
                    : <span className="badge badge-amber">{t('common.unverified')}</span>}
                  <p className="faint source-excerpt">{s.excerpt.slice(0, 280)}{s.excerpt.length > 280 ? '…' : ''}</p>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </div>
  )
}

// `fixedMode` turns the assistant into a single-purpose tool (e.g. the "Analyse de documents"
// page): the mode selector is hidden and the conversation is stored separately.
export default function Assistant({ fixedMode = null, title = null, subtitle = null, intro = null, examples = null, store = 'svtai.chat' }) {
  const { t } = usePrefs()
  const location = useLocation()
  const [messages, setMessages] = useState(() => loadChat(store))
  const [input, setInput] = useState('')
  // student attachments for the NEXT question only (may arrive from « Mes fichiers »)
  const [files, setFiles] = useState(() => (location.state?.attachments || []).map((att) => ({ localId: att.id, status: 'ready', att })))
  const [mode, setMode] = useState(fixedMode || location.state?.mode || 'simple')
  const [lesson, setLesson] = useState(location.state?.lessonId ? { id: location.state.lessonId, title: location.state.lessonTitle } : null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState(null)
  const abortRef = useRef(null)
  const userStopped = useRef(false)
  const endRef = useRef(null)
  const autoSent = useRef(false)
  const pickerRef = useRef(null)
  // v11: the tutor knows which subject it is helping with. "auto" lets the server detect it.
  const { subjects, bySlug } = useSubjects()
  const [subject, setSubject] = useState(() => location.state?.subject || sessionStorage.getItem(`${store}.subject`) || 'auto')
  useEffect(() => { sessionStorage.setItem(`${store}.subject`, subject) }, [subject, store])
  // v9.1 voice: dictate the question, and in « mode vocal » hear every answer read aloud.
  const [listening, setListening] = useState(false)
  const [voiceError, setVoiceError] = useState(null)
  const [voiceMode, setVoiceMode] = useState(() => localStorage.getItem('svtai.voiceMode') === '1')
  const [micLang, setMicLang] = useState(() => localStorage.getItem('svtai.micLang') || (document.documentElement.lang === 'ar' ? 'ar-MA' : 'fr-FR'))
  const stopListen = useRef(null)
  const voiceRef = useRef(voiceMode)
  useEffect(() => { voiceRef.current = voiceMode; localStorage.setItem('svtai.voiceMode', voiceMode ? '1' : '0'); if (!voiceMode) stopSpeaking() }, [voiceMode])
  useEffect(() => { localStorage.setItem('svtai.micLang', micLang) }, [micLang])
  useEffect(() => () => { stopListen.current?.(); stopSpeaking() }, [])

  useEffect(() => {
    api.get('/api/chat/status').then(setStatus).catch(() => setStatus({ configured: false, error: true }))
  }, [])
  useEffect(() => {
    sessionStorage.setItem(store, JSON.stringify(messages.filter((m) => !m.pending)))
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages])

  const update = (id, fn) => setMessages((list) => list.map((m) => (m.id === id ? fn(m) : m)))

  async function send(text, modeOverride, retryFiles) {
    const question = (text ?? input).trim()
    const ready = retryFiles ?? (text === undefined ? files.filter((f) => f.status === 'ready').map((f) => f.att) : [])
    if ((!question && !ready.length) || busy || files.some((f) => f.status === 'uploading')) return
    const useMode = modeOverride || mode
    const history = messages.filter((m) => m.content && !m.error).map(({ role, content }) => ({ role, content }))
    const userMsg = {
      id: crypto.randomUUID(), role: 'user', content: question, mode: useMode,
      // keep small previews only, so the saved conversation stays light
      files: ready.map((a) => ({ ...a, preview: a.preview && a.preview.length < 200000 ? a.preview : null })),
    }
    const botId = crypto.randomUUID()
    setMessages((list) => [...list, userMsg, { id: botId, role: 'assistant', content: '', pending: true, mode: useMode }])
    setInput('')
    if (!retryFiles) setFiles([])
    setBusy(true)
    const controller = new AbortController()
    abortRef.current = controller
    userStopped.current = false
    let finished = false // set when the server sends 'done' or 'error'
    let full = ''
    try {
      await streamChat(
        { message: question, mode: useMode, history, lesson_id: lesson?.id, attachments: ready.map((a) => a.id), subject: subject === 'auto' ? undefined : subject },
        (ev) => {
          if (ev.type === 'subject') { update(botId, (m) => ({ ...m, subject: ev.subject })); return }
          if (ev.type === 'sources') update(botId, (m) => ({ ...m, meta: ev }))
          else if (ev.type === 'model') update(botId, (m) => ({ ...m, model: ev.model }))
          else if (ev.type === 'notice') update(botId, (m) => ({ ...m, notice: ev.message }))
          else if (ev.type === 'fallback') update(botId, (m) => ({ ...m, fallbacks: (m.fallbacks || 0) + 1 }))
          else if (ev.type === 'delta') { full += ev.text; update(botId, (m) => ({ ...m, content: m.content + ev.text })) }
          else if (ev.type === 'error') { finished = true; update(botId, (m) => ({ ...m, error: ev.message, pending: false, retry: { question, mode: useMode, files: ready } })) }
          else if (ev.type === 'done') {
            finished = true
            update(botId, (m) => ({ ...m, pending: false }))
            if (voiceRef.current && full) speak(full, speechLangOf(full))
          }
        },
        controller.signal,
      )
      if (!finished) throw new Error('stream-ended')
    } catch (err) {
      if (userStopped.current) update(botId, (m) => ({ ...m, pending: false, stopped: true }))
      else update(botId, (m) => ({ ...m, pending: false, error: friendlyError(err), retry: { question, mode: useMode, files: ready } }))
    } finally {
      update(botId, (m) => ({ ...m, pending: false }))
      setBusy(false)
      abortRef.current = null
    }
  }

  useEffect(() => {
    const q = location.state?.question
    if (q && !autoSent.current) {
      autoSent.current = true
      send(q, location.state?.mode)
      window.history.replaceState({}, '')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggleMic = () => {
    if (listening) { stopListen.current?.(); return }
    setVoiceError(null)
    stopSpeaking()
    const before = input.trim()
    let heard = ''
    const stop = listen(micLang, {
      onText: (text) => { heard = text; setInput(before ? `${before} ${text}` : text) },
      onError: (msg) => msg && setVoiceError(msg),
      onEnd: () => {
        setListening(false)
        stopListen.current = null
        // hands-free: in voice mode the question leaves as soon as you stop talking
        if (voiceRef.current && heard) send(before ? `${before} ${heard}` : heard)
      },
    })
    if (stop) { stopListen.current = stop; setListening(true) } else setVoiceError('Le micro n’a pas pu démarrer.')
  }

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  return (
    <div className="chat">
      <header className="chat-head">
        <div>
          <h1>{title || t('chat.title')}</h1>
          <p className="muted">{subtitle || t('chat.subtitle')}</p>
        </div>
        <button className="btn btn-sm" onClick={() => { setMessages([]); setLesson(null) }} disabled={busy || !messages.length}>
          {t('chat.new')}
        </button>
      </header>

      {status && !status.configured && <div className="alert alert-warn">{t('chat.notConfigured')}</div>}
      {status?.configured && status.free_model_count === 0 && (
        <div className="alert alert-warn">
          Aucun modèle gratuit n’est disponible sur OpenRouter actuellement{status.discovery_error ? ' (découverte impossible)' : ''}. Ilmova n’utilise jamais de modèle payant.
        </div>
      )}

      {!fixedMode && (
        <div className="subject-switcher compact" role="radiogroup" aria-label="Matière">
          <button type="button" role="radio" aria-checked={subject === 'auto'} className={`subject-chip ${subject === 'auto' ? 'on' : ''}`}
            onClick={() => setSubject('auto')} title="Ilmova détecte la matière à partir de votre question">✨ Auto</button>
          {subjects.map((s) => (
            <button key={s.slug} type="button" role="radio" aria-checked={subject === s.slug} style={{ '--subject': s.color }}
              className={`subject-chip ${subject === s.slug ? 'on' : ''}`}
              onClick={() => { setSubject(s.slug); if (SUBJECT_MODES[s.slug] && mode === 'simple') setMode(SUBJECT_MODES[s.slug]) }}>
              <span className="subject-chip-dot" aria-hidden="true">{SUBJECT_EMOJI[s.slug]}</span>{s.short || s.name}
            </button>
          ))}
        </div>
      )}

      {!fixedMode && <div className="modes" role="radiogroup" aria-label="Mode de réponse">
        {MODES.map((m) => (
          <button key={m.id} role="radio" aria-checked={mode === m.id} className={`mode ${mode === m.id ? 'active' : ''}`} onClick={() => setMode(m.id)} title={m.hint}>
            {m.label}
          </button>
        ))}
      </div>}

      <div className="chat-log" aria-live="polite">
        {!messages.length && (
          <div className="chat-empty">
            <div className="chat-orb" aria-hidden="true" />
            <p className="muted">{intro || 'Posez une question en SVT, maths, physique-chimie, anglais ou philosophie. Choisissez la matière (ou « Auto ») et un mode de réponse ci-dessus.'}</p>
            <div className="row" style={{ justifyContent: 'center' }}>
              {(examples || EXAMPLES[subject] || EXAMPLES.auto).map((ex) => (
                <button key={ex} className="btn btn-sm" onClick={() => send(ex)} dir="auto">{ex}</button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`msg msg-${m.role}`}>
            {m.role === 'user' ? (
              <div className="bubble" dir="auto">
                {m.content}
                {m.files?.length > 0 && <AttachmentChips files={m.files.map((a) => ({ status: 'ready', att: a }))} />}
                <span className="msg-mode">{MODES.find((x) => x.id === m.mode)?.label}</span>
              </div>
            ) : (
              <div className="bubble bot">
                {m.subject && bySlug[m.subject] && (
                  <span className="badge subject-badge" style={{ '--subject': bySlug[m.subject].color }}>
                    {SUBJECT_EMOJI[m.subject]} {bySlug[m.subject].short || bySlug[m.subject].name}
                  </span>
                )}
                <Sources msg={m} />
                {m.notice && <div className="alert alert-warn">{m.notice}</div>}
                {m.content ? (
                  <Suspense fallback={<p dir="auto">{m.content}</p>}>
                    <div dir="auto"><Markdown>{m.content}</Markdown></div>
                  </Suspense>
                ) : m.pending ? (
                  <div className="typing"><span /><span /><span /></div>
                ) : null}
                {m.error && (
                  <div className="alert alert-error row" role="alert" style={{ justifyContent: 'space-between' }}>
                    <span>{m.error}</span>
                    {m.retry && !busy && (
                      <button className="btn btn-sm" onClick={() => send(m.retry.question, m.retry.mode, m.retry.files || [])}>{t('common.retry')}</button>
                    )}
                  </div>
                )}
                {m.stopped && <p className="faint">— réponse interrompue</p>}
                {m.content && !m.pending && <ListenButton className="btn btn-ghost btn-sm msg-listen" text={m.content} lang={speechLangOf(m.content)} />}
                {(m.model || m.fallbacks) && (
                  <p className="faint msg-foot">
                    {m.model && <>{t('chat.model')} : {m.model}</>}
                    {m.fallbacks ? ` · ${m.fallbacks} modèle(s) indisponible(s), bascule automatique vers un autre modèle gratuit` : ''}
                  </p>
                )}
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form className="composer" onSubmit={(e) => { e.preventDefault(); send() }}>
        {lesson && (
          <div className="row composer-scope">
            <span className="badge badge-cyan">Leçon : {lesson.title || `#${lesson.id}`}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLesson(null)} aria-label="Retirer le filtre de leçon">✕</button>
          </div>
        )}
        <AttachmentChips files={files} onRemove={(id) => setFiles((f) => f.filter((x) => x.localId !== id))} />
        <label htmlFor="chat-input" className="sr-only">{t('chat.placeholder')}</label>
        <textarea
          id="chat-input"
          className="textarea"
          rows={2}
          dir="auto"
          value={input}
          maxLength={4000}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={(e) => {
            const pasted = [...e.clipboardData.files]
            if (pasted.length) { e.preventDefault(); pickerRef.current?.add(pasted) }
          }}
          placeholder={mode === 'correction' ? 'Collez la question puis votre réponse à corriger…' : t('chat.placeholder')}
        />
        {voiceError && <div className="alert alert-error" role="alert" style={{ margin: 0 }}>{voiceError}</div>}
        {listening && <p className="faint voice-hint">Parlez… {voiceMode ? 'la question partira dès que vous vous arrêtez.' : 'touchez le micro pour arrêter.'}</p>}
        <div className="row composer-actions">
          <div className="row" style={{ gap: '0.5rem' }}>
            <AttachmentPicker ref={pickerRef} files={files} setFiles={setFiles} disabled={busy} />
            {canListen() && (
              <>
                <button type="button" className={`btn btn-sm voice-btn ${listening ? 'on' : ''}`} onClick={toggleMic} disabled={busy}
                  aria-pressed={listening} title={listening ? 'Arrêter la dictée' : 'Dicter la question'} aria-label={listening ? 'Arrêter la dictée' : 'Dicter la question'}>
                  <Icon name={listening ? 'micOff' : 'mic'} size={17} />{listening && <span className="voice-dot" aria-hidden="true" />}
                </button>
                <select className="input voice-lang" value={micLang} onChange={(e) => setMicLang(e.target.value)} aria-label="Langue de la dictée">
                  <option value="fr-FR">FR</option>
                  <option value="ar-MA">ع</option>
                  <option value="en-US">EN</option>
                </select>
              </>
            )}
            {canSpeak() && (
              <button type="button" className={`btn btn-sm voice-btn ${voiceMode ? 'on' : ''}`} onClick={() => setVoiceMode((v) => !v)} aria-pressed={voiceMode}
                title="Mode vocal : la question part quand vous arrêtez de parler, et la réponse est lue à voix haute">
                <Icon name="broadcast" size={17} /><span className="voice-label">Mode vocal</span>
              </button>
            )}
            <span className="faint">{t('chat.disclaimer')}</span>
          </div>
          {busy ? (
            <button type="button" className="btn" onClick={() => { userStopped.current = true; abortRef.current?.abort() }}>{t('chat.stop')}</button>
          ) : (
            <button type="submit" className="btn btn-primary" disabled={(!input.trim() && !files.some((f) => f.status === 'ready')) || files.some((f) => f.status === 'uploading')}>{t('chat.send')}</button>
          )}
        </div>
      </form>
    </div>
  )
}
