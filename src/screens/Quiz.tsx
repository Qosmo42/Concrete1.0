import { useEffect, useMemo, useRef, useState } from 'react'
import { QuestionCard, type QResult } from '../components/QuestionCard'
import { Button, Card, Chip, Empty, Pill, SectionTitle, Spinner, Txt, cx } from '../components/ui'
import { APTITUDE_TOPICS, aptitudeQuestions } from '../lib/aptitude'
import { allChapters, answerStatus, correctIndex } from '../lib/data'
import { db } from '../lib/db'
import { buildMock, questionPool, recordAnswer, shuffle, type QItem } from '../lib/quiz'
import { rng } from '../lib/aptitude'
import { go, href } from '../lib/router'
import { unitLabel, unitName, useApp } from '../lib/store'
import type { UnitId } from '../lib/types'

type Session = { title: string; items: QItem[]; exam: boolean; minutes: number | null; started: number }

export function QuizArena({ query }: { query: URLSearchParams }) {
  const [session, setSession] = useState<Session | null>(null)
  const [results, setResults] = useState<(QResult | null)[] | null>(null)
  const [loading, setLoading] = useState(false)
  const { chapters } = useApp()

  // deep links: ?chapter=  ?mode=apt  ?mode=mock
  useEffect(() => {
    const c = query.get('chapter')
    if (c) {
      const ch = chapters.find((x) => x.id === c)
      if (ch) startPool(`Quiz: ${ch.title}`, { chapterIds: [c], includeLow: true }, 50, false)
    }
    if (query.get('mode') === 'apt') startApt([], 10)
  }, [query.toString()])

  async function startPool(title: string, f: Parameters<typeof questionPool>[0], n: number, exam: boolean, minutes: number | null = null) {
    setLoading(true)
    const pool = await questionPool(f)
    const r = rng(Date.now() % 1e9)
    const ranked = [
      ...shuffle(pool.filter((x) => ['key', 'gen', 'user'].includes(answerStatus(x.q))), r),
      ...shuffle(pool.filter((x) => answerStatus(x.q) === 'likely'), r),
      ...shuffle(pool.filter((x) => answerStatus(x.q) === 'open'), r),
    ]
    setLoading(false)
    setResults(null)
    setSession({ title, items: ranked.slice(0, n), exam, minutes, started: Date.now() })
  }
  async function startApt(topics: string[], n: number) {
    const seedCh = (await allChapters()).find((c) => c.id === 'seed-apt')!
    setResults(null)
    setSession({ title: 'Aptitude drill', items: aptitudeQuestions(n, Date.now() % 1e9, topics).map((q) => ({ q, ch: seedCh })), exam: false, minutes: null, started: Date.now() })
  }

  if (loading) return <Spinner label="Collecting questions from your books…" />
  if (session && results) return <Review session={session} results={results} onAgain={() => { setSession(null); setResults(null); go('quiz') }} />
  if (session) return <Runner session={session} onFinish={setResults} onQuit={() => { setSession(null); go('quiz') }} />
  return <Setup startPool={startPool} startApt={startApt} setSession={setSession} setLoading={setLoading} />
}

function Setup({ startPool, startApt, setSession, setLoading }: {
  startPool: (title: string, f: any, n: number, exam: boolean, minutes?: number | null) => void
  startApt: (topics: string[], n: number) => void
  setSession: (s: Session) => void
  setLoading: (b: boolean) => void
}) {
  const { units, settings } = useApp()
  const [mockSize, setMockSize] = useState(50)
  const [timed, setTimed] = useState(true)
  const [unitSel, setUnitSel] = useState<UnitId[]>([])
  const [n, setN] = useState(20)
  const [topics, setTopics] = useState<string[]>([])
  const [missed, setMissed] = useState(0)
  useEffect(() => {
    ;(async () => setMissed((await (await db()).getAll('answers')).filter((a) => !a.lastCorrect).length))()
  }, [])

  return (
    <div className="animate-in">
      <h1 className="text-2xl font-extrabold tracking-tight">Quiz Arena</h1>
      <p className="text-sm text-slate-500">Questions from the books’ exercises, questions built from lesson sentences, and calculated aptitude questions. Every question shows where its answer comes from.</p>

      <SectionTitle>📝 Mock test (200-question blueprint)</SectionTitle>
      <Card className="p-5">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {settings.langPaper === 'GT' ? 'General Tamil' : 'General English'} 50% · General Studies 37.5% · Aptitude 12.5% — the same split as the real 200-question paper, scaled to the length you pick.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {[20, 50, 100, 200].map((s) => <Chip key={s} active={mockSize === s} onClick={() => setMockSize(s)}>{s} questions</Chip>)}
          <Chip active={timed} onClick={() => setTimed(!timed)}>{timed ? `⏱ Timed (${Math.round(mockSize * 0.9)} min)` : 'Untimed'}</Chip>
        </div>
        <Button className="mt-4" onClick={async () => {
          setLoading(true)
          const items = await buildMock({ size: mockSize, lang: settings.langPaper, levels: settings.levels, seed: Date.now() % 1e9 })
          setLoading(false)
          setSession({ title: `Mock test · ${mockSize} Q`, items, exam: true, minutes: timed ? Math.round(mockSize * 0.9) : null, started: Date.now() })
        }}>Start mock test</Button>
      </Card>

      <SectionTitle>🎯 Unit practice (instant feedback)</SectionTitle>
      <Card className="p-5">
        <div className="flex flex-wrap gap-2">
          {units.filter((u) => u.id !== 'U2' || true).map((u) => (
            <Chip key={u.id} active={unitSel.includes(u.id)} onClick={() => setUnitSel(unitSel.includes(u.id) ? unitSel.filter((x) => x !== u.id) : [...unitSel, u.id])}>
              {unitLabel(u.id)} · {unitName(units, u.id, 'en').split(' ').slice(0, 3).join(' ')}
            </Chip>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {[10, 20, 50].map((x) => <Chip key={x} active={n === x} onClick={() => setN(x)}>{x} questions</Chip>)}
        </div>
        <Button className="mt-4" disabled={!unitSel.length} onClick={() => startPool(`Practice: ${unitSel.map(unitLabel).join(', ')}`, { units: unitSel, levels: settings.levels }, n, false)}>Start practice</Button>
      </Card>

      <SectionTitle>🧮 Aptitude drill (Unit 10)</SectionTitle>
      <Card className="p-5">
        <p className="text-sm text-slate-500">Fresh numbers every time, so you never run out. Pick topics or leave all off for a mix.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {APTITUDE_TOPICS.map((t) => (
            <Chip key={t.id} active={topics.includes(t.id)} onClick={() => setTopics(topics.includes(t.id) ? topics.filter((x) => x !== t.id) : [...topics, t.id])}>{t.label}</Chip>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => startApt(topics, 10)}>10 questions</Button>
          <Button variant="soft" onClick={() => startApt(topics, 25)}>25 questions</Button>
          <a href={href('lesson/seed-apt')} className="self-center text-sm font-semibold text-brand-700 underline dark:text-brand-300">Formula sheet</a>
        </div>
      </Card>

      <SectionTitle>🔁 Retry what you missed</SectionTitle>
      <Card className="p-5">
        <p className="text-sm text-slate-500">{missed} questions you last answered wrong.</p>
        <Button className="mt-3" variant="soft" disabled={!missed} onClick={async () => {
          setLoading(true)
          const wrong = new Set((await (await db()).getAll('answers')).filter((a) => !a.lastCorrect).map((a) => a.id))
          const chIds = [...new Set((await (await db()).getAll('answers')).filter((a) => !a.lastCorrect).map((a) => a.chapterId))]
          const pool = (await questionPool({ chapterIds: chIds, includeLow: true })).filter((x) => wrong.has(x.q.id))
          setLoading(false)
          setSession({ title: 'Missed questions', items: pool.slice(0, 50), exam: false, minutes: null, started: Date.now() })
        }}>Retry missed</Button>
      </Card>
    </div>
  )
}

function Runner({ session, onFinish, onQuit }: { session: Session; onFinish: (r: (QResult | null)[]) => void; onQuit: () => void }) {
  const [i, setIdx] = useState(0)
  const [dir, setDir] = useState<'next' | 'prev' | 'zoom'>('zoom')
  const setI = (n: number) => {
    setDir(n > i ? 'next' : n < i ? 'prev' : 'zoom')
    setIdx(n)
  }
  const [res, setRes] = useState<(QResult | null)[]>(() => session.items.map(() => null))
  const [now, setNow] = useState(Date.now())
  const finished = useRef(false)
  useEffect(() => {
    if (!session.minutes) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [session.minutes])
  const left = session.minutes ? Math.max(0, session.started + session.minutes * 60_000 - now) : null
  const finish = async () => {
    if (finished.current) return
    finished.current = true
    if (session.exam) {
      for (let k = 0; k < session.items.length; k++) {
        const r = res[k]
        const it = session.items[k]
        if (r && answerStatus(it.q) !== 'open') await recordAnswer(it, r.chosen, r.correct)
      }
    }
    onFinish(res)
  }
  useEffect(() => {
    if (left === 0) finish()
  }, [left])
  if (!session.items.length)
    return (
      <Empty title="No questions available here yet">
        Try another unit, or add your own questions in Import Studio. <button className="underline" onClick={onQuit}>Back</button>
      </Empty>
    )
  const it = session.items[i]
  const answered = res.filter(Boolean).length
  return (
    <div className="animate-in">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold">{session.title}</p>
          <p className="text-xs text-slate-500">{answered}/{session.items.length} answered{session.exam ? ' · answers shown after you submit' : ''}</p>
        </div>
        <div className="flex items-center gap-2">
          {left != null && <Pill tone={left < 60_000 ? 'rose' : 'brand'}>⏱ {Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}</Pill>}
          <Button variant="ghost" onClick={onQuit}>Quit</Button>
        </div>
      </div>
      <div className="stage"><div key={i} className={`anim-${dir}`}><Card className="p-5 sm:p-7">
        <QuestionCard
          key={it.q.id + i}
          item={it}
          index={i}
          total={session.items.length}
          exam={session.exam}
          initial={res[i]?.chosen ?? null}
          onDone={(r) => setRes((prev) => prev.map((x, k) => (k === i ? r : x)))}
        />
      </Card></div></div>
      {session.exam && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {session.items.map((_, k) => (
            <button key={k} onClick={() => setI(k)} className={cx('h-8 w-8 rounded-lg text-xs font-bold', k === i ? 'bg-brand-700 text-white' : res[k] ? 'bg-brand-100 text-brand-800 dark:bg-brand-900 dark:text-brand-100' : 'bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700')}>
              {k + 1}
            </button>
          ))}
        </div>
      )}
      <div className="sticky bottom-20 z-20 mt-4 flex gap-3 lg:bottom-4">
        <Button variant="outline" className="flex-1 bg-white dark:bg-slate-900" disabled={i === 0} onClick={() => setI(i - 1)}>← Back</Button>
        {i < session.items.length - 1 ? (
          <Button className="flex-[2]" onClick={() => setI(i + 1)}>Next →</Button>
        ) : (
          <Button className="flex-[2]" onClick={finish}>{session.exam ? 'Submit test' : 'Finish'}</Button>
        )}
      </div>
    </div>
  )
}

function Review({ session, results, onAgain }: { session: Session; results: (QResult | null)[]; onAgain: () => void }) {
  const { units } = useApp()
  const scored = session.items.map((it, k) => ({ it, r: results[k], st: answerStatus(it.q) }))
  const gradable = scored.filter((x) => x.st !== 'open')
  const correct = gradable.filter((x) => x.r?.correct).length
  const attempted = gradable.filter((x) => x.r).length
  const byUnit = useMemo(() => {
    const m = new Map<string, { c: number; t: number }>()
    for (const x of gradable) {
      const k = x.it.ch.tnpsc
      const v = m.get(k) || { c: 0, t: 0 }
      v.t++
      if (x.r?.correct) v.c++
      m.set(k, v)
    }
    return [...m.entries()]
  }, [results])
  const [filter, setFilter] = useState<'all' | 'wrong'>('wrong')
  const LET = 'ABCD'
  return (
    <div className="animate-in">
      <Card className="anim-zoom p-6 text-center">
        <p className="text-sm font-semibold text-slate-500">{session.title}</p>
        <p className="mt-2 text-5xl font-extrabold text-brand-700 dark:text-brand-300">{correct}<span className="text-2xl text-slate-400">/{gradable.length}</span></p>
        <p className="mt-1 text-sm text-slate-500">
          {attempted} attempted · accuracy {attempted ? Math.round((100 * correct) / attempted) : 0}%
          {scored.length - gradable.length > 0 && ` · ${scored.length - gradable.length} had no answer key (not counted)`}
        </p>
        {scored.some((x) => x.st === 'likely') && <p className="mt-1 text-xs text-amber-600">Questions marked “likely” were scored against the answer found in the lesson text — confirm them in the list below.</p>}
        <div className="mt-4 flex justify-center gap-2">
          <Button onClick={onAgain}>New quiz</Button>
          <Button variant="soft" onClick={() => go('revise')}>Revise mistakes</Button>
        </div>
      </Card>
      <SectionTitle>By unit</SectionTitle>
      <div className="grid gap-2 sm:grid-cols-2">
        {byUnit.map(([u, v]) => (
          <div key={u} className="flex items-center justify-between rounded-xl bg-white p-3 text-sm ring-1 ring-black/5 dark:bg-slate-900 dark:ring-white/10">
            <span className="min-w-0 truncate"><b>{unitLabel(u)}</b> · {unitName(units, u, 'en')}</span>
            <span className="ml-2 shrink-0 font-bold">{v.c}/{v.t}</span>
          </div>
        ))}
      </div>
      <SectionTitle right={<div className="flex gap-2"><Chip active={filter === 'wrong'} onClick={() => setFilter('wrong')}>Mistakes</Chip><Chip active={filter === 'all'} onClick={() => setFilter('all')}>All</Chip></div>}>Answers</SectionTitle>
      <div className="space-y-2">
        {scored
          .filter((x) => filter === 'all' || !x.r?.correct)
          .map(({ it, r, st }, k) => {
            const ci = correctIndex(it.q)
            return (
              <div key={k} className="break-words rounded-2xl bg-white p-4 text-sm ring-1 ring-black/5 dark:bg-slate-900 dark:ring-white/10">
                <p className="font-semibold"><Txt>{it.q.q}</Txt></p>
                <p className="mt-1 text-slate-600 dark:text-slate-300">Your answer: {r ? <Txt>{`${LET[r.chosen]}. ${it.q.options?.[r.chosen] ?? ''}`}</Txt> : '—'}</p>
                {ci != null && <p className={cx('mt-0.5 font-semibold', st === 'likely' ? 'text-amber-700' : 'text-emerald-700')}>{st === 'likely' ? 'Likely answer' : 'Answer'}: <Txt>{`${LET[ci]}. ${it.q.options?.[ci] ?? ''}`}</Txt></p>}
                {st === 'open' && <p className="mt-0.5 text-rose-600">No answer key — open it in practice mode to set one.</p>}
                {(it.q.explain || it.q.evidence) && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-950 dark:bg-amber-950/40 dark:text-amber-50"><Txt>{it.q.explain || it.q.evidence || ''}</Txt></p>}
                {it.ch.bookId !== 'seed' && <a href={href(`lesson/${it.ch.id}`)} className="mt-2 inline-block text-xs font-semibold text-brand-700 underline dark:text-brand-300"><Txt>{it.ch.title}</Txt></a>}
              </div>
            )
          })}
      </div>
    </div>
  )
}
