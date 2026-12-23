// v13: مساعد الفلسفة — منهجية الباكالوريا المغربية (2 باك). L'arabe est la langue principale.
// Toutes les positions philosophiques viennent de la base (relue par les professeurs) ; l'IA les cite
// sans en inventer, et la note proposée n'est jamais une note officielle.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useFetch } from '../lib/useFetch'
import Markdown from '../components/Markdown'
import { Empty, ErrorState, Loading } from '../components/States'
import { SaveButton } from '../components/v13/ContentActions'

const TABS = [
  ['', 'المساعد'], ['correction', 'تصحيح إنشائي'], ['entrainement', 'تمارين منهجية'], ['simulation', 'محاكاة الامتحان'],
  ['philosophes', 'الفلاسفة'], ['comparer', 'مقارنة'], ['dictionnaire', 'المعجم'], ['carte', 'خريطة المفاهيم'], ['methodes', 'المنهجيات'],
]

export default function Philosophy() {
  const { tab = '' } = useParams()
  const navigate = useNavigate()
  return (
    <div className="stack philo" lang="ar">
      <header>
        <h1 style={{ margin: 0 }}>مساعد الفلسفة · الثانية باكالوريا</h1>
        <p className="muted" style={{ margin: '.2rem 0 0' }}>تحديد نوع السؤال، المنهجية، أجوبة منظمة، تصحيح تكويني ومراجعة. المواقف الفلسفية مأخوذة من قاعدة يراجعها الأساتذة.</p>
      </header>
      <nav className="v13-tabs" aria-label="أقسام الفلسفة">
        {TABS.map(([k, l]) => <button key={k} className={`btn btn-sm ${tab === k ? 'btn-primary' : ''}`} onClick={() => navigate(`/app/philosophie${k ? `/${k}` : ''}`)}>{l}</button>)}
      </nav>
      {tab === '' && <Tutor />}
      {tab === 'correction' && <Correction />}
      {tab === 'entrainement' && <Practice />}
      {tab === 'simulation' && <Simulation />}
      {tab === 'philosophes' && <Philosophers />}
      {tab === 'comparer' && <Compare />}
      {tab === 'dictionnaire' && <Concepts />}
      {tab === 'carte' && <ConceptMap />}
      {tab === 'methodes' && <Methods />}
    </div>
  )
}

function Unreviewed({ reviewed }) {
  return reviewed ? null : <span className="unverified" title="Contenu de départ, pas encore relu par un professeur">● غير مراجع بعد</span>
}

function Detection({ d }) {
  if (!d) return null
  return (
    <div className="card stack" style={{ gap: '.35rem' }}>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <strong>نوع السؤال: {d.label_ar} <span className="muted" dir="ltr">({d.label_fr})</span></strong>
        <span className={`badge ${d.uncertain ? 'badge-amber' : 'badge-green'}`}>ثقة {Math.round(d.confidence * 100)}٪</span>
      </div>
      {d.uncertain && <p className="unverified" style={{ margin: 0 }}>التحديد غير مؤكد: اختر النوع الصحيح يدويا إن لزم.</p>}
      <ul style={{ margin: 0, paddingInlineStart: '1.2rem' }}>{d.reasons.map((r, i) => <li key={i} className="muted">{r}</li>)}</ul>
      {d.alternatives?.length > 0 && <p className="muted" style={{ margin: 0 }}>احتمالات أخرى: {d.alternatives.map((a) => a.label_ar).join('، ')}</p>}
    </div>
  )
}

function useMethods() { return useFetch('/api/philo/methods') }

function Tutor() {
  const meta = useMethods()
  const [text, setText] = useState('')
  const [mode, setMode] = useState('full')
  const [qtype, setQtype] = useState('')
  const [lang, setLang] = useState('ar')
  const [det, setDet] = useState(null)
  const [out, setOut] = useState(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState(null)
  const analyse = async () => {
    setBusy('detect'); setErr(null)
    try { const d = await api.post('/api/philo/detect', { text }); setDet(d); setQtype(d.detection.type) } catch (e) { setErr(e.message) } finally { setBusy('') }
  }
  const generate = async () => {
    setBusy('gen'); setErr(null); setOut(null)
    try { setOut(await api.post('/api/philo/generate', { text, mode, question_type: qtype || undefined, language: lang })) } catch (e) { setErr(e.message) } finally { setBusy('') }
  }
  if (meta.error) return <ErrorState error={meta.error} />
  if (!meta.data) return <Loading />
  const { types, modes } = meta.data
  return (
    <div className="v13-two">
      <section className="card stack">
        <label className="field">الموضوع (سؤال، قولة أو نص)
          <textarea className="textarea" rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder="مثال: هل الشخص قيمة أخلاقية مطلقة؟" />
        </label>
        <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
          <label className="field" style={{ flex: 1 }}>المطلوب
            <select className="select" value={mode} onChange={(e) => setMode(e.target.value)}>{Object.entries(modes).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
          <label className="field" style={{ flex: 1 }}>نوع السؤال
            <select className="select" value={qtype} onChange={(e) => setQtype(e.target.value)}>
              <option value="">تحديد تلقائي</option>{Object.entries(types).map(([k, [ar]]) => <option key={k} value={k}>{ar}</option>)}
            </select>
          </label>
          <label className="field">لغة الجواب
            <select className="select" value={lang} onChange={(e) => setLang(e.target.value)}><option value="ar">العربية</option><option value="fr">Français</option></select>
          </label>
        </div>
        <div className="row" style={{ gap: '.5rem' }}>
          <button className="btn" onClick={analyse} disabled={text.trim().length < 5 || busy}>{busy === 'detect' ? '…' : 'حلّل نوع السؤال'}</button>
          <button className="btn btn-primary" onClick={generate} disabled={text.trim().length < 5 || busy}>{busy === 'gen' ? 'جارٍ التحرير… (قد يستغرق دقيقة)' : 'أنشئ الجواب'}</button>
        </div>
        {err && <div className="alert alert-error">{err}</div>}
        {det && <Detection d={det.detection} />}
        {det?.method && (
          <details className="card" open><summary><strong>المنهجية: {det.method.name_ar}</strong> <Unreviewed reviewed={det.method.reviewed} /></summary>
            <ol className="philo-steps" style={{ marginTop: '.5rem' }}>{det.method.steps.map((s, i) => <li key={i}><strong>{s.title_ar}</strong>{s.guidance_ar && <div className="muted">{s.guidance_ar}</div>}</li>)}</ol>
          </details>
        )}
        {det && (det.concepts.length > 0 || det.philosophers.length > 0) && (
          <div className="card stack" style={{ gap: '.3rem' }}>
            {det.concepts.length > 0 && <div>مفاهيم: {det.concepts.map((c) => <span key={c.id} className="badge" style={{ margin: 2 }}>{c.term_ar}</span>)}</div>}
            {det.philosophers.length > 0 && <div>فلاسفة قد يفيدون: {det.philosophers.map((p) => <Link key={p.id} className="badge" style={{ margin: 2 }} to={`/app/philosophie/philosophes?id=${p.id}`}>{p.name_ar}</Link>)}</div>}
          </div>
        )}
      </section>
      <section className="card stack">
        {!out ? <Empty icon="🏛">اكتب الموضوع ثم اضغط «أنشئ الجواب». الجواب مسودة تعليمية تحتاج قراءتك النقدية.</Empty> : (
          <>
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <strong>{modes[out.mode]} · {types[out.question_type]?.[0]}</strong>
              <span className="muted" dir="ltr" style={{ fontSize: '.75rem' }}>{out.model}</span>
            </div>
            {out.map ? <ArgumentMap map={out.map} /> : <div dir={lang === 'fr' ? 'ltr' : 'rtl'}><Markdown>{out.text}</Markdown></div>}
            {out.references?.length > 0 && <p className="muted" style={{ fontSize: '.85rem' }}>مرجعيات من القاعدة: {out.references.map((r) => `${r.name_ar}${r.reviewed ? '' : ' (غير مراجع)'}`).join('، ')}</p>}
            <p className="unverified">تنبيه: جواب مولَّد آليا. تحقق من نسبة المواقف إلى أصحابها ومن الاستشهادات قبل اعتمادها.</p>
          </>
        )}
      </section>
    </div>
  )
}

function ArgumentMap({ map }) {
  return (
    <div className="stack" style={{ gap: '.5rem' }}>
      <div className="philo-arg"><strong>الأطروحة: </strong>{map.thesis}</div>
      {(map.arguments || []).map((a, i) => (
        <div key={i} className="philo-arg" style={{ marginInlineStart: '1.5rem' }}><span className="badge">{a.type}</span> <strong>{a.claim}</strong><div className="muted">{a.explanation}</div></div>
      ))}
      {map.implicit_opponent && <div className="philo-arg" style={{ borderColor: '#dc2626' }}><strong>الأطروحة المضادة الضمنية: </strong>{map.implicit_opponent}</div>}
      {map.conclusion && <div className="philo-arg"><strong>الخلاصة: </strong>{map.conclusion}</div>}
      {map.uncertain && <p className="unverified">غير واضح: {map.uncertain}</p>}
    </div>
  )
}

function Feedback({ f }) {
  const list = (k, title) => f[k]?.length > 0 && <div><strong>{title}</strong><ul style={{ margin: '.2rem 0', paddingInlineStart: '1.2rem' }}>{f[k].map((x, i) => <li key={i}>{x}</li>)}</ul></div>
  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong style={{ fontSize: '1.4rem' }}>{f.proposed_mark} / {f.out_of}</strong>
        <span className="badge badge-amber">نقطة مقترحة · ليست نقطة رسمية</span>
      </div>
      <div className="philo-score">
        {f.criteria.map((c) => (
          <div key={c.key} style={{ display: 'contents' }}>
            <span>{c.label_ar}</span><strong>{c.score} / {c.max}</strong>
            <div className="philo-bar"><span style={{ width: `${c.max ? (100 * c.score) / c.max : 0}%` }} /></div>
            {c.comment && <p className="muted" style={{ gridColumn: '1 / -1', margin: '0 0 .4rem', fontSize: '.85rem' }}>{c.comment}</p>}
          </div>
        ))}
      </div>
      {list('strengths', 'نقاط القوة')}{list('weaknesses', 'نقاط الضعف')}{list('missing', 'عناصر ناقصة')}{list('improvements', 'اقتراحات للتحسين')}{list('misattributions', 'مواقف منسوبة خطأ')}
      {f.summary && <p>{f.summary}</p>}
      <p className="unverified">{f.disclaimer} {f.rubric_reviewed ? '' : '(شبكة التصحيح لم يراجعها أستاذ بعد)'}</p>
    </div>
  )
}

function Correction({ initialQuestion = '', locked = false, onDone }) {
  const [question, setQuestion] = useState(initialQuestion)
  const [answer, setAnswer] = useState('')
  const [fb, setFb] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const send = async () => {
    setBusy(true); setErr(null)
    try { const d = await api.post('/api/philo/correct', { question, answer }); setFb(d.feedback); onDone?.(d.feedback) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="v13-two">
      <section className="card stack">
        <label className="field">الموضوع
          <textarea className="textarea" rows={4} value={question} onChange={(e) => setQuestion(e.target.value)} readOnly={locked} />
        </label>
        <label className="field">إنشاؤك ({answer.trim().split(/\s+/).filter(Boolean).length} كلمة)
          <textarea className="textarea" rows={16} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="الصق أو اكتب إنشاءك الفلسفي كاملا…" />
        </label>
        <button className="btn btn-primary" onClick={send} disabled={busy || question.trim().length < 5 || answer.trim().length < 80}>{busy ? 'جارٍ التقييم…' : 'قيّم إنشائي'}</button>
        {err && <div className="alert alert-error">{err}</div>}
      </section>
      <section className="card">{fb ? <Feedback f={fb} /> : <Empty icon="📝">سيظهر هنا التقييم حسب شبكة التصحيح: الفهم، التحليل، المناقشة، التركيب والجوانب الشكلية.</Empty>}</section>
    </div>
  )
}

function Practice() {
  const texts = useFetch('/api/philo/texts')
  const [kind, setKind] = useState('intro')
  const [question, setQuestion] = useState('')
  const [intro, setIntro] = useState('')
  const [fb, setFb] = useState(null)
  const [textId, setTextId] = useState('')
  const [thesis, setThesis] = useState('')
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const run = async (fn) => { setBusy(true); setErr(null); try { await fn() } catch (e) { setErr(e.message) } finally { setBusy(false) } }
  const current = texts.data?.texts.find((t) => String(t.id) === textId)
  return (
    <div className="stack">
      <div className="v13-tabs">
        <button className={`btn btn-sm ${kind === 'intro' ? 'btn-primary' : ''}`} onClick={() => setKind('intro')}>كتابة مقدمة</button>
        <button className={`btn btn-sm ${kind === 'thesis' ? 'btn-primary' : ''}`} onClick={() => setKind('thesis')}>تحديد الأطروحة</button>
      </div>
      {err && <div className="alert alert-error">{err}</div>}
      {kind === 'intro' && (
        <div className="v13-two">
          <section className="card stack">
            <label className="field">الموضوع<input className="input" value={question} onChange={(e) => setQuestion(e.target.value)} /></label>
            <label className="field">مقدمتك<textarea className="textarea" rows={8} value={intro} onChange={(e) => setIntro(e.target.value)} /></label>
            <button className="btn btn-primary" disabled={busy} onClick={() => run(async () => setFb(await api.post('/api/philo/practice/intro', { question, intro })))}>{busy ? '…' : 'قيّم المقدمة'}</button>
          </section>
          <section className="card stack">
            {!fb ? <Empty icon="✍️">مقدمة جيدة: تأطير، مفارقة أو سياق، إشكال، أسئلة موجهة.</Empty> : (
              <>
                <ul className="v13-list">{[['framing', 'التأطير'], ['paradox', 'المفارقة / السياق'], ['problem', 'الإشكال'], ['questions', 'الأسئلة الموجهة']].map(([k, l]) => (
                  <li key={k}><span>{l}</span><span>{fb.feedback?.[k] ? '✅' : '❌'}</span></li>))}</ul>
                {(fb.feedback?.advice || []).length > 0 && <ul>{fb.feedback.advice.map((a, i) => <li key={i}>{a}</li>)}</ul>}
                {fb.feedback?.improved_example && <div className="philo-arg"><strong>مثال محسّن: </strong>{fb.feedback.improved_example}</div>}
              </>
            )}
          </section>
        </div>
      )}
      {kind === 'thesis' && (texts.error ? <ErrorState error={texts.error} /> : !texts.data ? <Loading /> : texts.data.texts.length === 0
        ? <Empty icon="📜">لم يضف الأساتذة نصوصا بعد. يمكن إضافتها من الإدارة (فلسفة ← النصوص) مع مصدرها.</Empty> : (
          <div className="v13-two">
            <section className="card stack">
              <select className="select" value={textId} onChange={(e) => { setTextId(e.target.value); setRes(null); setThesis('') }}>
                <option value="">اختر نصا…</option>{texts.data.texts.map((t) => <option key={t.id} value={t.id}>{t.author || '—'} · {t.concept || t.content.slice(0, 40)}</option>)}
              </select>
              {current && <blockquote className="philo-arg">{current.content}<footer className="muted">— {current.author} {current.source && `، ${current.source}`}</footer></blockquote>}
              {current && <>
                <label className="field">ما أطروحة النص؟<textarea className="textarea" rows={4} value={thesis} onChange={(e) => setThesis(e.target.value)} /></label>
                <button className="btn btn-primary" disabled={busy} onClick={() => run(async () => setRes(await api.post(`/api/philo/texts/${current.id}/thesis`, { thesis })))}>تحقق</button>
              </>}
            </section>
            <section className="card stack">{res ? <>
              {res.overlap !== null && <strong>تقارب تقريبي: {Math.round(res.overlap * 100)}٪</strong>}
              {res.expected && <div className="philo-arg"><strong>أطروحة الأستاذ: </strong>{res.expected}</div>}
              <p className="muted">{res.note}</p>
            </> : <Empty icon="🎯">اقرأ النص ثم اكتب أطروحته بكلماتك.</Empty>}</section>
          </div>
        ))}
    </div>
  )
}

function Simulation() {
  const texts = useFetch('/api/philo/texts')
  const [minutes, setMinutes] = useState(120)
  const [subject, setSubject] = useState('')
  const [end, setEnd] = useState(null)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!end) return undefined
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [end])
  const left = end ? Math.max(0, end - now) : 0
  const fmt = (ms) => `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0')}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`
  if (!end) {
    return (
      <section className="card stack" style={{ maxWidth: 720 }}>
        <p>محاكاة شروط الامتحان: اختر موضوعا (أو نصا أضافه الأستاذ)، ثم اكتب إنشاءك في الوقت المحدد وأرسله للتقييم.</p>
        <label className="field">الموضوع<textarea className="textarea" rows={5} value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
        {texts.data?.texts.length > 0 && (
          <select className="select" onChange={(e) => { const t = texts.data.texts.find((x) => String(x.id) === e.target.value); if (t) setSubject(`${t.content}\n— ${t.author || ''}${t.source ? `، ${t.source}` : ''}\n${t.question_ar || 'حلل النص وناقشه.'}`) }}>
            <option value="">أو اختر نصا من القاعدة…</option>{texts.data.texts.map((t) => <option key={t.id} value={t.id}>{t.author || '—'} · {t.concept}</option>)}
          </select>
        )}
        <label className="field">المدة (دقيقة)<input className="input" type="number" min={15} max={240} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} /></label>
        <button className="btn btn-primary" disabled={subject.trim().length < 5} onClick={() => setEnd(Date.now() + minutes * 60000)}>ابدأ</button>
      </section>
    )
  }
  return (
    <div className="stack">
      <div className="card row" style={{ justifyContent: 'space-between' }}>
        <strong style={{ fontSize: '1.3rem', color: left < 600000 ? 'var(--red)' : undefined }} dir="ltr">⏱ {fmt(left)}</strong>
        <button className="btn btn-sm btn-ghost" onClick={() => setEnd(null)}>إنهاء المحاكاة</button>
      </div>
      {left === 0 && <div className="alert alert-warn">انتهى الوقت. أرسل إنشاءك للتقييم.</div>}
      <Correction initialQuestion={subject} locked />
    </div>
  )
}

function Philosophers() {
  const { data, error } = useFetch('/api/philo/philosophers')
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  if (error) return <ErrorState error={error} />
  if (!data) return <Loading />
  const sel = data.philosophers.find((p) => String(p.id) === params.get('id'))
  const list = data.philosophers.filter((p) => `${p.name_ar} ${p.name_fr} ${p.concepts.join(' ')}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="v13-two">
      <section className="card stack">
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن فيلسوف أو مفهوم…" />
        <ul className="v13-list">{list.map((p) => (
          <li key={p.id}><button className="pdf-hit" onClick={() => setParams({ id: p.id })}><strong>{p.name_ar}</strong> <span className="muted" dir="ltr">{p.name_fr}</span> <Unreviewed reviewed={p.reviewed} /></button></li>
        ))}</ul>
      </section>
      <section className="card stack">
        {!sel ? <Empty icon="🏛">اختر فيلسوفا لعرض مواقفه.</Empty> : (
          <>
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0 }}>{sel.name_ar} <small className="muted" dir="ltr">{sel.name_fr} · {sel.era}</small></h2>
              <SaveButton type="philosopher" id={sel.id} />
            </div>
            <p>{sel.bio_ar}</p>
            {!sel.reviewed && <p className="unverified">هذه البطاقة محتوى أولي لم يراجعه أستاذ بعد. الصياغات تلخيصية وليست اقتباسات حرفية.</p>}
            <h3 style={{ margin: 0 }}>المواقف</h3>
            {sel.positions.map((pos, i) => (
              <div key={i} className="philo-arg"><span className="badge">{pos.module_ar}</span> <strong>{pos.concept}</strong><div>{pos.position_ar}</div>{pos.position_fr && <div className="muted" dir="ltr">{pos.position_fr}</div>}</div>
            ))}
            {sel.concepts.length > 0 && <p>مفاهيم مفتاحية: {sel.concepts.join('، ')}</p>}
            {sel.sources.length > 0 && <p className="muted">مؤلفات: <span dir="ltr">{sel.sources.join(' · ')}</span></p>}
            {sel.exam_refs.length > 0 && <p className="muted">في امتحانات سابقة: {sel.exam_refs.join('، ')}</p>}
          </>
        )}
      </section>
    </div>
  )
}

function Compare() {
  const all = useFetch('/api/philo/philosophers')
  const [ids, setIds] = useState([])
  const cmp = useFetch(ids.length >= 2 ? `/api/philo/compare?ids=${ids.join(',')}` : null)
  if (all.error) return <ErrorState error={all.error} />
  if (!all.data) return <Loading />
  const toggle = (id) => setIds((s) => s.includes(id) ? s.filter((x) => x !== id) : s.length < 4 ? [...s, id] : s)
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>اختر من 2 إلى 4 فلاسفة لمقارنة مواقفهم مفهوما بمفهوم.</p>
      <div className="v13-tabs">{all.data.philosophers.map((p) => <button key={p.id} className={`btn btn-sm ${ids.includes(p.id) ? 'btn-primary' : 'btn-ghost'}`} onClick={() => toggle(p.id)}>{p.name_ar}</button>)}</div>
      {ids.length >= 2 && cmp.data && (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="table v13-matrix">
            <thead><tr><th>المفهوم</th>{cmp.data.philosophers.map((p) => <th key={p.id}>{p.name_ar}</th>)}</tr></thead>
            <tbody>{cmp.data.concepts.map((c) => (
              <tr key={c.concept}><td><strong>{c.concept}</strong></td>{cmp.data.philosophers.map((p) => <td key={p.id} style={{ textAlign: 'start' }}>{c.positions[p.id] || '—'}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function Concepts() {
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  const [debounced, setDebounced] = useState(q)
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 300); return () => clearTimeout(t) }, [q])
  const { data, error } = useFetch(`/api/philo/concepts${debounced ? `?q=${encodeURIComponent(debounced)}` : ''}`)
  const grouped = useMemo(() => {
    const g = {}
    for (const c of data?.concepts || []) (g[c.module_ar || 'عام'] ||= []).push(c)
    return g
  }, [data])
  return (
    <div className="stack">
      <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالعربية أو بالفرنسية… (الشخص، liberté)" />
      {error ? <ErrorState error={error} /> : !data ? <Loading /> : data.concepts.length === 0 ? <Empty icon="📖">لا نتيجة.</Empty> :
        Object.entries(grouped).map(([mod, list]) => (
          <section key={mod} className="stack" style={{ gap: '.4rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>{mod}</h2>
            <div className="v13-two">{list.map((c) => (
              <article key={c.id} className="card stack" style={{ gap: '.25rem' }}>
                <div className="row" style={{ justifyContent: 'space-between' }}><strong>{c.term_ar}</strong><span className="muted" dir="ltr">{c.term_fr}</span></div>
                <p style={{ margin: 0 }}>{c.definition_ar}</p>
                {c.definition_fr && <p className="muted" dir="ltr" style={{ margin: 0 }}>{c.definition_fr}</p>}
                {c.related.length > 0 && <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>مفاهيم مرتبطة: {c.related.join('، ')}</p>}
                <Unreviewed reviewed={c.reviewed} />
              </article>
            ))}</div>
          </section>
        ))}
    </div>
  )
}

function ConceptMap() {
  const { data, error } = useFetch('/api/philo/map')
  const [focus, setFocus] = useState(null)
  const svgRef = useRef(null)
  const layout = useMemo(() => {
    if (!data) return null
    const W = 1000, H = 760, cx = W / 2, cy = H / 2
    const pos = {}
    const ring = (list, r) => list.forEach((n, i) => { const a = (2 * Math.PI * i) / Math.max(1, list.length) - Math.PI / 2; pos[n.id] = [cx + r * Math.cos(a), cy + r * Math.sin(a)] })
    const mods = data.nodes.filter((n) => n.kind === 'module')
    // keep concepts next to their module, philosophers next to their concepts
    const conceptOrder = []
    for (const m of mods) for (const e of data.edges) if (e.from === m.id) { const n = data.nodes.find((x) => x.id === e.to); if (n && !conceptOrder.includes(n)) conceptOrder.push(n) }
    for (const n of data.nodes) if (n.kind === 'concept' && !conceptOrder.includes(n)) conceptOrder.push(n)
    const philoOrder = []
    for (const c of conceptOrder) for (const e of data.edges) if (e.from === c.id) { const n = data.nodes.find((x) => x.id === e.to); if (n && n.kind === 'philosopher' && !philoOrder.includes(n)) philoOrder.push(n) }
    ring(mods, 110); ring(conceptOrder, 240); ring(philoOrder, 350)
    return { W, H, pos }
  }, [data])
  if (error) return <ErrorState error={error} />
  if (!data || !layout) return <Loading />
  const near = focus ? new Set([focus, ...data.edges.filter((e) => e.from === focus || e.to === focus).flatMap((e) => [e.from, e.to])]) : null
  const sel = focus && data.nodes.find((n) => n.id === focus)
  const selEdges = focus ? data.edges.filter((e) => (e.from === focus || e.to === focus) && e.label) : []
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>المجزوءات في الوسط، ثم المفاهيم، ثم الفلاسفة. اضغط على عقدة لإبراز علاقاتها.</p>
      <div className="v13-two" style={{ gridTemplateColumns: 'minmax(0,2fr) minmax(260px,1fr)' }}>
        <svg ref={svgRef} className="philo-map" viewBox={`0 0 ${layout.W} ${layout.H}`} role="img" aria-label="خريطة المفاهيم الفلسفية">
          {data.edges.map((e, i) => { const a = layout.pos[e.from], b = layout.pos[e.to]; if (!a || !b) return null
            return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="currentColor" strokeOpacity={near ? (near.has(e.from) && near.has(e.to) ? 0.7 : 0.05) : 0.18} /> })}
          {data.nodes.map((n) => { const p = layout.pos[n.id]; if (!p) return null
            return (
              <g key={n.id} className={`node n-${n.kind} ${near && !near.has(n.id) ? 'dim' : ''}`} transform={`translate(${p[0]},${p[1]})`} onClick={() => setFocus(focus === n.id ? null : n.id)}
                tabIndex={0} role="button" aria-label={n.label} onKeyDown={(ev) => ev.key === 'Enter' && setFocus(n.id)}>
                <circle r={n.kind === 'module' ? 13 : n.kind === 'concept' ? 8 : 6} />
                <text y={n.kind === 'module' ? -18 : -11} textAnchor="middle">{n.label}</text>
              </g>
            ) })}
        </svg>
        <aside className="card stack">
          {!sel ? <Empty icon="🗺">اختر عقدة.</Empty> : (
            <>
              <strong>{sel.label}</strong>{sel.fr && <span className="muted" dir="ltr">{sel.fr}</span>}
              {sel.definition && <p>{sel.definition}</p>}
              {selEdges.map((e, i) => {
                const other = data.nodes.find((n) => n.id === (e.from === focus ? e.to : e.from))
                return <div key={i} className="philo-arg"><strong>{other?.label}: </strong>{e.label}</div>
              })}
              {sel.kind === 'philosopher' && <Link className="btn btn-sm" to={`/app/philosophie/philosophes?id=${sel.id.slice(2)}`}>بطاقة الفيلسوف</Link>}
            </>
          )}
        </aside>
      </div>
    </div>
  )
}

function Methods() {
  const { data, error } = useMethods()
  const [open, setOpen] = useState(null)
  if (error) return <ErrorState error={error} />
  if (!data) return <Loading />
  return (
    <div className="v13-two">
      {data.methods.map((m) => (
        <article key={m.id} className="card stack">
          <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0, fontSize: '1.1rem' }}>{m.name_ar}</h2><Unreviewed reviewed={m.reviewed} /></div>
          {m.description_ar && <p className="muted" style={{ margin: 0 }}>{m.description_ar}</p>}
          <ol className="philo-steps">{m.steps.map((s, i) => (
            <li key={i}><button className="pdf-hit" style={{ display: 'inline', width: 'auto', padding: 0 }} onClick={() => setOpen(open === `${m.id}-${i}` ? null : `${m.id}-${i}`)}><strong>{s.title_ar}</strong></button>
              {open === `${m.id}-${i}` && s.guidance_ar && <div className="muted">{s.guidance_ar}</div>}</li>
          ))}</ol>
        </article>
      ))}
    </div>
  )
}
