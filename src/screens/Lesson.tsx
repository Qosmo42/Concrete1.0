import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BlockView } from '../components/BlockView'
import { QuestionCard } from '../components/QuestionCard'
import { Bar, Button, Card, Empty, Modal, Pill, Spinner, Txt, cx } from '../components/ui'
import { db, logActivity } from '../lib/db'
import { answerStatus, chapterLabel, invalidateEdits, loadChapter, saveEdit } from '../lib/data'
import { go, href } from '../lib/router'
import { glance, highlightParts, simplify, type GlossEntry } from '../lib/simplify'
import { addToSrs, removeFromSrs } from '../lib/srs'
import { unitLabel, useApp } from '../lib/store'
import type { Block, ChapterData, ChapterMeta, Question, Settings } from '../lib/types'

type Step = { kind: 'glance' } | { kind: 'block'; b: Block } | { kind: 'check'; q: Question } | { kind: 'end' }
type Anim = 'up' | 'down' | 'next' | 'prev' | 'zoom'

export function Lesson({ chapterId, query }: { chapterId: string; query: URLSearchParams }) {
  const { chapters, settings, setSettings, bump } = useApp()
  const ch = chapters.find((c) => c.id === chapterId)
  const [data, setData] = useState<ChapterData | null>(null)
  const [dataFor, setDataFor] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [i, setI] = useState(0)
  const [anim, setAnim] = useState<Anim>('zoom')
  const [outline, setOutline] = useState(false)
  const [editing, setEditing] = useState<Block | null>(null)
  const [marks, setMarks] = useState<Set<string>>(new Set())
  const [reload, setReload] = useState(0)
  const [hint, setHint] = useState(false)

  useEffect(() => {
    if (!ch) return
    setData(null)
    setDataFor(null)
    loadChapter(ch)
      .then((d) => {
        setData(d)
        setDataFor(ch.id)
      })
      .catch((e) => setErr(e.message))
    ;(async () => {
      setMarks(new Set((await (await db()).getAll('bookmarks')).map((b) => b.id)))
      const seen = await (await db()).get('kv', 'swipeHint')
      if (!seen) setHint(true)
    })()
  }, [ch?.id, reload])

  const gloss = useMemo<GlossEntry[]>(() => (data ? data.blocks.flatMap((b) => (b.type === 'glossary' ? b.pairs : [])) : []), [data])

  const steps = useMemo<Step[]>(() => {
    if (!data) return []
    const blocks = data.blocks.filter((b) => !b.hidden)
    const known = data.quiz.filter((q) => q.kind === 'mcq' && !q.hidden && ['key', 'gen', 'user', 'likely'].includes(answerStatus(q)))
    const used = new Set<string>()
    const out: Step[] = []
    if (blocks.filter((b) => b.type === 'concept').length >= 4) out.push({ kind: 'glance' })
    let since = 0
    let recent: string[] = []
    for (const b of blocks) {
      out.push({ kind: 'block', b })
      if (b.type === 'concept' || b.type === 'box') recent.push(b.text.slice(0, 2000))
      since++
      if (since >= 5 && known.length) {
        const txt = recent.join(' ')
        const q =
          known.find((x) => !used.has(x.id) && x.evidence && txt.includes(x.evidence.slice(0, 60))) ||
          known.find((x) => !used.has(x.id) && x.source === 'book')
        if (q) {
          used.add(q.id)
          out.push({ kind: 'check', q })
        }
        since = 0
        recent = []
      }
    }
    out.push({ kind: 'end' })
    return out
  }, [data])

  // start position: ?find=, ?i=, or saved progress
  useEffect(() => {
    if (!steps.length || !ch || dataFor !== ch.id) return
    let live = true
    setAnim('zoom')
    const find = query.get('find')?.toLowerCase().trim()
    if (find) {
      const words = find.split(/\s+/).filter((w) => w.length > 2)
      const has = (s: Step, all: boolean) =>
        s.kind === 'block' && words.length > 0 && (all ? words.every : words.some).call(words, (w: string) => JSON.stringify(s.b).toLowerCase().includes(w))
      const idx = steps.findIndex((s) => has(s, true))
      const idx2 = idx >= 0 ? idx : steps.findIndex((s) => has(s, false))
      if (idx2 >= 0) {
        setI(idx2)
        return
      }
    }
    const qi = query.get('i')
    if (qi) {
      setI(Math.min(+qi, steps.length - 1))
      return
    }
    ;(async () => {
      const p = await (await db()).get('progress', ch.id)
      if (!live) return
      setI(p && !p.done ? Math.min(p.seen, steps.length - 1) : 0)
    })()
    return () => {
      live = false
    }
  }, [steps.length, ch?.id, dataFor, query.toString()])

  const saveProgress = useCallback(
    async (n: number) => {
      if (!ch || !steps.length) return
      const d = await db()
      const prev = await d.get('progress', ch.id)
      const done = n >= steps.length - 1 || !!prev?.done
      await d.put('progress', { chapterId: ch.id, seen: n, total: steps.length, done, last: Date.now() })
      await logActivity()
      if (done && !prev?.done) bump()
    },
    [ch?.id, steps.length],
  )

  const move = useCallback(
    (d: number, how: Anim) => {
      setI((cur) => {
        const n = Math.max(0, Math.min(steps.length - 1, cur + d))
        if (n !== cur) {
          setAnim(how)
          saveProgress(n)
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }
        return n
      })
    },
    [steps.length, saveProgress],
  )

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'ArrowRight') move(1, 'next')
      if (e.key === 'ArrowLeft') move(-1, 'prev')
      if (e.key === 'ArrowDown' && e.altKey) move(1, 'up')
      if (e.key === 'ArrowUp' && e.altKey) move(-1, 'down')
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [move])

  // swipe: up = next card (flips up), down = previous card (flips down), left/right = page turn
  const touch = useRef<{ x: number; y: number; atTop: boolean; atBottom: boolean } | null>(null)
  const onTouchStart = (e: React.TouchEvent) => {
    const doc = document.documentElement
    touch.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      atTop: window.scrollY <= 4,
      atBottom: window.innerHeight + window.scrollY >= doc.scrollHeight - 6,
    }
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    const t = touch.current
    touch.current = null
    if (!t || (e.target as HTMLElement).closest('table,textarea,input,.katex-display')) return
    const dx = e.changedTouches[0].clientX - t.x
    const dy = e.changedTouches[0].clientY - t.y
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      move(dx < 0 ? 1 : -1, dx < 0 ? 'next' : 'prev')
      dismissHint()
    } else if (Math.abs(dy) > 70 && Math.abs(dy) > Math.abs(dx) * 1.5) {
      if (dy < 0 && t.atBottom) { move(1, 'up'); dismissHint() }
      if (dy > 0 && t.atTop) { move(-1, 'down'); dismissHint() }
    }
  }
  const dismissHint = async () => {
    if (!hint) return
    setHint(false)
    await (await db()).put('kv', true, 'swipeHint')
  }

  if (!ch) return <Empty title="Lesson not found">It may have been removed. Go back to the Library.</Empty>
  if (err) return <Empty title="Could not open this lesson">{err} — connect to the internet once, or use Settings → Download all books.</Empty>
  if (!data) return <Spinner label="Opening lesson…" />
  const step = steps[Math.min(i, steps.length - 1)]
  const nContent = steps.filter((s) => s.kind === 'block').length
  const simpleOn = settings.simple !== false

  const toggleMark = async (b: Block) => {
    const d = await db()
    if (marks.has(b.id)) {
      await d.delete('bookmarks', b.id)
      await removeFromSrs('block', b.id)
      marks.delete(b.id)
    } else {
      await d.put('bookmarks', { id: b.id, kind: 'block', chapterId: ch.id, added: Date.now() })
      await addToSrs('block', b.id, ch.id, false)
      marks.add(b.id)
    }
    setMarks(new Set(marks))
  }

  return (
    <div className="animate-in">
      <div className="mb-4">
        <a href={href('library', { unit: ch.tnpsc })} className="text-sm font-semibold text-brand-700 dark:text-brand-300">← {unitLabel(ch.tnpsc)}</a>
        <h1 className="mt-1 text-xl font-extrabold tracking-tight sm:text-2xl"><Txt>{ch.title}</Txt></h1>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{chapterLabel(ch)}</span>
          {ch.part && <Pill tone="brand">Part {ch.part}</Pill>}
          {ch.genre && <Pill>{ch.genre}</Pill>}
          {ch.priority !== 'core' && <Pill tone="rose">{ch.priority === 'low' ? 'omit / low priority' : 'extra'}</Pill>}
          {ch.pages[0] > 0 && <span>Book pages {ch.pages[0]}–{ch.pages[1]}</span>}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <div className="flex-1"><Bar value={(100 * (i + 1)) / steps.length} /></div>
          <span className="text-xs font-semibold text-slate-500">{i + 1}/{steps.length}</span>
          <div className="flex rounded-xl bg-slate-100 p-0.5 text-xs font-bold dark:bg-white/10" role="group" aria-label="Explanation style">
            <button onClick={() => setSettings({ simple: true })} className={cx('rounded-lg px-2.5 py-1 transition', simpleOn ? 'bg-white text-brand-800 shadow dark:bg-brand-700 dark:text-white' : 'text-slate-500')}>Simple</button>
            <button onClick={() => setSettings({ simple: false })} className={cx('rounded-lg px-2.5 py-1 transition', !simpleOn ? 'bg-white text-brand-800 shadow dark:bg-brand-700 dark:text-white' : 'text-slate-500')}>Book</button>
          </div>
          <button onClick={() => setOutline(!outline)} className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 ring-1 ring-brand-200 active:scale-95 dark:text-brand-300 dark:ring-brand-800">
            {outline ? 'Cards' : 'All'}
          </button>
        </div>
      </div>

      {outline ? (
        <div className="space-y-2">
          {steps.map((s, k) =>
            s.kind === 'block' ? (
              <button key={k} onClick={() => { setAnim('zoom'); setI(k); setOutline(false) }} className={cx('block w-full rounded-xl bg-white p-3 text-left text-sm ring-1 transition hover:translate-x-1 dark:bg-slate-900/80', k === i ? 'ring-brand-500' : 'ring-slate-200 dark:ring-white/10')}>
                <span className="mr-2 text-xs font-bold text-slate-400">{k + 1}</span>
                <Pill tone={s.b.type === 'box' ? 'amber' : s.b.type === 'table' ? 'sky' : 'slate'}>{s.b.type}</Pill>{' '}
                <Txt>{'heading' in s.b && s.b.heading ? s.b.heading : 'text' in s.b ? s.b.text.slice(0, 80) : s.b.type}</Txt>
              </button>
            ) : null,
          )}
        </div>
      ) : (
        <div className="stage" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <div key={`${i}-${anim}`} className={`anim-${anim}`}>
            <Card className="min-h-[46vh] p-5 sm:p-7">
              {step.kind === 'glance' && <Glance data={data} gloss={gloss} ch={ch} />}
              {step.kind === 'block' && (
                <div>
                  {simpleOn && (step.b.type === 'concept' || step.b.type === 'box') ? (
                    <SimpleCard b={step.b} gloss={gloss} settings={settings} />
                  ) : (
                    <BlockView b={step.b} settings={settings} />
                  )}
                  <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-white/10">
                    <Button variant="ghost" onClick={() => toggleMark(step.b)}>{marks.has(step.b.id) ? '★ Bookmarked' : '☆ Bookmark'}</Button>
                    {step.b.type === 'table' && <Button variant="soft" onClick={() => go(`table/${step.b.id}`)}>🎯 Quiz me from this table</Button>}
                    {(step.b.type === 'concept' || step.b.type === 'box') && <Button variant="ghost" onClick={() => setEditing(step.b)}>✎ Edit</Button>}
                    {step.b.page ? <span className="ml-auto self-center text-xs text-slate-400">p. {step.b.page}</span> : null}
                  </div>
                </div>
              )}
              {step.kind === 'check' && (
                <div>
                  <p className="mb-3 text-xs font-bold uppercase tracking-wide text-emerald-600">Quick check</p>
                  <QuestionCard item={{ q: step.q, ch }} />
                </div>
              )}
              {step.kind === 'end' && <LessonEnd ch={ch} data={data} nContent={nContent} />}
            </Card>
          </div>
          {hint && (
            <button onClick={dismissHint} className="mx-auto mt-3 flex items-center gap-2 rounded-full bg-brand-700/90 px-4 py-2 text-xs font-semibold text-white shadow-lg lg:hidden">
              <span className="nudge inline-block">⇅</span> Swipe up for next · down for previous · tap to hide
            </button>
          )}
        </div>
      )}

      <div className="sticky bottom-20 z-20 mt-4 flex gap-3 lg:bottom-4">
        <Button variant="outline" className="flex-1" disabled={i === 0} onClick={() => move(-1, 'prev')}>← Back</Button>
        <Button className="flex-[2]" disabled={i >= steps.length - 1} onClick={() => move(1, 'next')}>Next →</Button>
      </div>

      <EditBlock
        block={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          invalidateEdits()
          setReload((x) => x + 1)
        }}
      />
    </div>
  )
}

function Hl({ text, phrases }: { text: string; phrases: string[] }) {
  const parts = useMemo(() => highlightParts(text, phrases), [text, phrases.join('|')])
  return (
    <span className={cx(/[\u0B80-\u0BFF]/.test(text) && 'font-tamil leading-loose')}>
      {parts.map((p, k) => (p.k ? <mark key={k} className={p.k}>{p.t}</mark> : <span key={k}>{p.t}</span>))}
    </span>
  )
}

function SimpleCard({ b, gloss, settings }: { b: Extract<Block, { type: 'concept' | 'box' }>; gloss: GlossEntry[]; settings: Settings }) {
  const s = useMemo(() => simplify(b.text, gloss), [b.text, gloss])
  const isBox = b.type === 'box'
  const [book, setBook] = useState(false)
  return (
    <div>
      <p className={cx('mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide', isBox ? 'text-amber-600' : 'text-brand-700 dark:text-brand-300')}>
        <span>{isBox ? (b.kind === 'author' ? '✍️' : '💡') : '📘'}</span>
        <Txt>{b.heading || (isBox ? 'Do you know?' : 'Notes')}</Txt>
      </p>
      <div className={cx('rounded-2xl p-4', isBox ? 'bg-amber-50 dark:bg-amber-950/40' : 'bg-gradient-to-br from-brand-50 to-sky-50 dark:from-brand-950/60 dark:to-slate-900')}>
        <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">In one line</p>
        <p className="text-[17px] font-semibold leading-relaxed text-slate-900 dark:text-white"><Hl text={s.gist} phrases={s.highlights} /></p>
      </div>
      {s.points.length > 0 && (
        <ul className="mt-4 space-y-2.5">
          {s.points.map((p, k) => (
            <li key={k} className="rise flex gap-3 text-[15.5px] leading-relaxed text-slate-800 dark:text-slate-100" style={{ animationDelay: `${Math.min(k, 8) * 45}ms` }}>
              <span className="mt-1.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[10px] font-bold text-white">{k + 1}</span>
              <span><Hl text={p} phrases={s.highlights} /></span>
            </li>
          ))}
        </ul>
      )}
      {s.terms.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Words to know</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {s.terms.map((t) => (
              <div key={t.term} className="rounded-xl bg-white p-3 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10">
                <p className="text-sm font-bold text-brand-800 dark:text-brand-200">{t.term}</p>
                {t.def && settings.uiLang !== 'ta' && <p className="text-xs text-slate-600 dark:text-slate-300">{t.def}</p>}
                {t.ta && settings.uiLang !== 'en' && <p className="font-tamil text-sm text-sky-800 dark:text-sky-300">{t.ta}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
      {s.remember.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Remember</span>
          {s.remember.map((r) => <span key={r} className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold dark:bg-white/10">{r}</span>)}
        </div>
      )}
      <button onClick={() => setBook(!book)} className="mt-4 text-xs font-semibold text-brand-700 underline dark:text-brand-300">{book ? 'Hide' : 'Show'} the book's exact words</button>
      {book && <p className="mt-2 whitespace-pre-line rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-700 dark:bg-white/5 dark:text-slate-200"><Txt>{b.text}</Txt></p>}
    </div>
  )
}

function Glance({ data, gloss, ch }: { data: ChapterData; gloss: GlossEntry[]; ch: ChapterMeta }) {
  const g = useMemo(() => glance(data.blocks.filter((b) => !b.hidden) as any, gloss), [data, gloss])
  const c = ch.counts
  return (
    <div>
      <p className="mb-1 text-xs font-bold uppercase tracking-wide text-brand-700 dark:text-brand-300">Chapter at a glance</p>
      <h2 className="text-xl font-extrabold"><Txt>{ch.title}</Txt></h2>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        {[
          ['📘', c.concept + c.box, 'cards'],
          ['🎯', c.mcq, 'MCQs'],
          ['📊', c.table + c.timeline + c.glossary, 'tables & lists'],
        ].map(([ic, n, l]) => (
          <div key={l as string} className="rounded-xl bg-slate-50 p-3 dark:bg-white/5">
            <p className="text-lg">{ic}</p>
            <p className="text-lg font-extrabold">{n}</p>
            <p className="text-[11px] text-slate-500">{l}</p>
          </div>
        ))}
      </div>
      {g.roadmap.length > 0 && (
        <>
          <p className="mb-2 mt-5 text-[11px] font-bold uppercase tracking-wide text-slate-500">What you will learn</p>
          <ol className="relative ml-2 border-l-2 border-brand-200 dark:border-brand-800">
            {g.roadmap.map((r, k) => (
              <li key={k} className="rise relative mb-2 ml-4 text-sm" style={{ animationDelay: `${k * 40}ms` }}>
                <span className="absolute -left-[23px] top-1.5 h-3 w-3 rounded-full bg-brand-500 ring-2 ring-white dark:ring-slate-900" />
                <Txt>{r}</Txt>
              </li>
            ))}
          </ol>
        </>
      )}
      {g.defs.length > 0 && (
        <>
          <p className="mb-2 mt-5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Key definitions</p>
          <div className="space-y-2">
            {g.defs.map((d) => (
              <p key={d.term} className="rounded-xl bg-amber-50 p-3 text-sm dark:bg-amber-950/40"><b>{d.term}</b> — {d.def}</p>
            ))}
          </div>
        </>
      )}
      <p className="mt-5 text-center text-xs text-slate-400">Tap Next or swipe up to begin</p>
    </div>
  )
}

function LessonEnd({ ch, data, nContent }: { ch: ChapterMeta; data: ChapterData; nContent: number }) {
  const mcq = data.quiz.filter((q) => q.kind === 'mcq' && !q.hidden)
  const practice = data.quiz.filter((q) => q.kind !== 'mcq' && !q.hidden)
  const [show, setShow] = useState(false)
  return (
    <div className="text-center">
      <p className="spin-in text-5xl">🎉</p>
      <h2 className="mt-2 text-xl font-extrabold">Lesson complete</h2>
      <p className="text-sm text-slate-500">{nContent} cards studied · {mcq.length} MCQs · {practice.length} book-back practice items</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {mcq.length > 0 && <Button onClick={() => go('quiz', { chapter: ch.id })}>Quiz this lesson ({mcq.length})</Button>}
        {practice.length > 0 && <Button variant="soft" onClick={() => setShow(!show)}>Book-back practice</Button>}
        <Button variant="outline" onClick={() => go('library', { unit: ch.tnpsc })}>Next lesson</Button>
      </div>
      {show && (
        <div className="mt-5 space-y-2 text-left">
          <p className="text-xs text-slate-500">These come from the end of the chapter. The textbook gives no answers, so check yourself against the lesson.</p>
          {practice.slice(0, 60).map((q) => (
            <div key={q.id} className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5">
              <Pill tone={q.kind === 'fill' ? 'sky' : q.kind === 'tf' ? 'amber' : 'slate'}>{q.kind === 'fill' ? 'Fill in' : q.kind === 'tf' ? 'True/False' : q.kind === 'match' ? 'Match' : 'Answer'}</Pill>
              <p className="mt-1 whitespace-pre-line"><Txt>{q.kind === 'match' ? (q.lines || []).join('\n') : q.q}</Txt></p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function EditBlock({ block, onClose, onSaved }: { block: Block | null; onClose: () => void; onSaved: () => void }) {
  const [heading, setHeading] = useState('')
  const [text, setText] = useState('')
  useEffect(() => {
    if (block && (block.type === 'concept' || block.type === 'box')) {
      setHeading(block.heading)
      setText(block.text)
    }
  }, [block?.id])
  if (!block) return null
  return (
    <Modal open={!!block} onClose={onClose} title="Fix this card">
      <p className="mb-3 text-sm text-slate-500">Correct OCR mistakes or broken Tamil letters. Your fix is saved on this device and included in backups.</p>
      <label className="text-xs font-semibold text-slate-500">Heading</label>
      <input value={heading} onChange={(e) => setHeading(e.target.value)} className="mb-3 mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" />
      <label className="text-xs font-semibold text-slate-500">Text</label>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={9} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-tamil text-sm leading-relaxed dark:border-slate-700 dark:bg-slate-800" />
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={async () => { await saveEdit(block.id, { heading, text }); onSaved() }}>Save</Button>
        <Button variant="outline" onClick={async () => { await saveEdit(block.id, { hidden: true }); onSaved() }}>Hide this card</Button>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
    </Modal>
  )
}
