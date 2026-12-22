import { useEffect, useMemo, useState } from 'react'
import { Bar, Button, Modal, Pill, Ring, SectionTitle, Tile, Txt, cx } from '../components/ui'
import { activity, db } from '../lib/db'
import { chapterLabel } from '../lib/data'
import { unitStats } from '../lib/quiz'
import { go, href } from '../lib/router'
import { searchChapters } from '../lib/search'
import { srsCounts } from '../lib/srs'
import { unitLabel, unitName, useApp } from '../lib/store'
import type { ChapterMeta, Progress } from '../lib/types'
import { STARTER_LINKS } from '../seed/starter'

function greeting() {
  const h = new Date().getHours()
  if (h < 5) return { en: 'Burning the midnight oil', ta: 'இரவு வணக்கம்', icon: '🌙' }
  if (h < 12) return { en: 'Good morning', ta: 'காலை வணக்கம்', icon: '🌅' }
  if (h < 16) return { en: 'Good afternoon', ta: 'மதிய வணக்கம்', icon: '☀️' }
  if (h < 20) return { en: 'Good evening', ta: 'மாலை வணக்கம்', icon: '🌇' }
  return { en: 'Good night', ta: 'இரவு வணக்கம்', icon: '🌙' }
}

const UNIT_ICON: Record<string, string> = {
  GT: 'அ', GE: 'Aa', U1: '🔬', U2: '📰', U3: '🗺️', U4: '🏛️', U5: '⚖️', U6: '💹', U7: '🇮🇳', U8: '🛕', U9: '🏗️', U10: '🧮',
}

export function Home() {
  const { chapters, units, settings, setSettings, catalog, version } = useApp()
  const [q, setQ] = useState('')
  const [progress, setProgress] = useState<Progress[]>([])
  const [due, setDue] = useState({ total: 0, due: 0 })
  const [act, setAct] = useState({ today: 0, streak: 0, week: [0, 0, 0, 0, 0, 0, 0] })
  const [stats, setStats] = useState<Map<string, { attempts: number; correct: number; done: number; total: number }>>(new Map())
  const [nameOpen, setNameOpen] = useState(false)
  const [nameDraft, setNameDraft] = useState(settings.name || '')

  useEffect(() => {
    ;(async () => {
      setProgress(await (await db()).getAll('progress'))
      setDue(await srsCounts())
      setStats(await unitStats())
      setAct(await activity())
    })()
  }, [version])

  const inLevel = (c: ChapterMeta) => c.levels.some((l) => settings.levels.includes(l))
  const hits = useMemo(() => (q.trim().length > 1 ? searchChapters(q, chapters.filter(inLevel), units).slice(0, 8) : []), [q, chapters, units, settings.levels])
  const byId = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters])
  const resume = [...progress].filter((p) => !p.done && byId.has(p.chapterId)).sort((a, b) => b.last - a.last)[0]
  const resumeCh = resume ? byId.get(resume.chapterId) : undefined
  const g = greeting()
  const goal = settings.dailyGoal || 30
  const doneCount = progress.filter((p) => p.done).length

  const daily = useMemo(() => {
    const done = new Set(progress.filter((p) => p.done).map((p) => p.chapterId))
    const order = units
      .filter((u) => u.id !== 'U2' && (u.paper !== 'lang' || u.id === settings.langPaper))
      .map((u) => {
        const s = stats.get(u.id)
        const cover = s && s.total ? s.done / s.total : 0
        const acc = s && s.attempts ? s.correct / s.attempts : 0.5
        return { u, score: cover * 0.6 + acc * 0.4 }
      })
      .sort((a, b) => a.score - b.score)
    const out: ChapterMeta[] = []
    for (const { u } of order) {
      const next = chapters
        .filter((c) => c.tnpsc === u.id && c.priority === 'core' && inLevel(c) && !done.has(c.id) && c.bookId !== 'seed')
        .sort((a, b) => a.class - b.class || (a.term || 0) - (b.term || 0) || a.pages[0] - b.pages[0])[0]
      if (next) out.push(next)
      if (out.length >= 4) break
    }
    return out
  }, [chapters, units, stats, progress, settings])

  const SECTIONS: { title: string; sub: string; icon: string; href: string; grad: string; badge?: string }[] = [
    { title: 'Library', sub: 'All 736 lessons by unit & class', icon: '📚', href: href('library'), grad: 'from-violet-600 to-indigo-700' },
    { title: 'Quiz Arena', sub: 'Practice by unit or lesson', icon: '🎯', href: href('quiz'), grad: 'from-emerald-500 to-teal-700' },
    { title: 'Mock test', sub: '200-Q pattern, timed', icon: '📝', href: href('quiz', { mode: 'mock' }), grad: 'from-sky-500 to-blue-700' },
    { title: 'Revise', sub: 'Spaced repetition', icon: '🔁', href: href('revise'), grad: 'from-amber-500 to-orange-600', badge: due.due ? `${due.due} due` : undefined },
    { title: 'Table Hub', sub: 'Sort, search, quiz tables', icon: '📊', href: href('tables'), grad: 'from-cyan-500 to-sky-700' },
    { title: 'Aptitude drill', sub: 'Unlimited calculated Qs', icon: '🧮', href: href('quiz', { mode: 'apt' }), grad: 'from-rose-500 to-pink-700' },
    { title: 'Formula sheet', sub: 'Unit 10 formulas', icon: '∑', href: href('lesson/seed-apt'), grad: 'from-fuchsia-500 to-purple-700' },
    { title: 'Current events', sub: 'Your monthly notes', icon: '📰', href: href('library', { unit: 'U2' }), grad: 'from-lime-500 to-green-700' },
    { title: 'Import Studio', sub: 'Add your own notes', icon: '📥', href: href('studio'), grad: 'from-slate-600 to-slate-800' },
    { title: 'Settings & Backup', sub: 'Theme, offline, move device', icon: '⚙️', href: href('more'), grad: 'from-zinc-500 to-zinc-700' },
  ]

  const langUnit = units.find((u) => u.id === settings.langPaper)
  const gsUnits = units.filter((u) => u.paper === 'gs')
  const ringOf = (id: string) => {
    const s = stats.get(id)
    return s && s.total ? (100 * s.done) / s.total : 0
  }
  const accOf = (id: string) => {
    const s = stats.get(id)
    return s && s.attempts ? Math.round((100 * s.correct) / s.attempts) : null
  }
  const bp = catalog!.blueprint
  const maxWeek = Math.max(1, ...act.week)

  return (
    <div className="animate-in">
      {/* greeting */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 via-brand-800 to-[#1b0b45] p-5 text-white shadow-card sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-amber-400/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 left-10 h-48 w-48 rounded-full bg-sky-400/20 blur-3xl" />
        <div className="relative flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-brand-200">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
            <h1 className="mt-1 text-2xl font-extrabold leading-tight tracking-tight sm:text-4xl">
              <span className="nudge mr-2 inline-block">{g.icon}</span>
              {g.en}{settings.name ? `, ${settings.name}` : ''}
            </h1>
            <p className="font-tamil text-lg text-brand-100">{g.ta}{settings.name ? `, ${settings.name}` : ''}!</p>
            <button onClick={() => { setNameDraft(settings.name || ''); setNameOpen(true) }} className="mt-1 text-xs font-semibold text-brand-200 underline">
              {settings.name ? 'Change name' : 'Add your name'}
            </button>
          </div>
          <div className="flex shrink-0 flex-col items-center gap-1 text-white">
            <Ring value={(100 * act.today) / goal} size={70} stroke={7} label={<span className="text-sm">{act.today}<span className="text-[10px] opacity-70">/{goal}</span></span>} />
            <span className="text-[11px] font-semibold text-brand-200">today's goal</span>
          </div>
        </div>
        <div className="relative mt-4 flex flex-wrap items-end gap-4">
          <div className="rounded-2xl bg-white/10 px-3 py-2 backdrop-blur">
            <p className="text-2xl font-extrabold">🔥 {act.streak}</p>
            <p className="text-[11px] text-brand-100">day streak</p>
          </div>
          <div className="rounded-2xl bg-white/10 px-3 py-2 backdrop-blur">
            <p className="text-2xl font-extrabold">✅ {doneCount}</p>
            <p className="text-[11px] text-brand-100">lessons done</p>
          </div>
          <div className="flex h-12 items-end gap-1 rounded-2xl bg-white/10 px-3 py-2 backdrop-blur" title="Last 7 days">
            {act.week.map((v, k) => (
              <div key={k} className={cx('w-2.5 rounded-sm', k === 6 ? 'bg-amber-300' : 'bg-white/70')} style={{ height: `${8 + (v / maxWeek) * 24}px` }} />
            ))}
          </div>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) go('library', { q }) }} className="relative mt-5">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder='Search: "shortcuts table", "Class 7 ICT", "திருக்குறள்"'
            className="w-full rounded-2xl border-0 bg-white px-4 py-3.5 pr-14 text-base text-slate-900 shadow-lg outline-none ring-2 ring-transparent placeholder:text-slate-400 focus:ring-amber-400 dark:bg-slate-900 dark:text-white"
          />
          <button className="btn3d absolute right-2 top-1/2 -translate-y-1/2 rounded-xl bg-amber-400 px-3 py-2 text-sm font-bold text-brand-950">Go</button>
        </form>
        {hits.length > 0 && (
          <div className="relative mt-2 overflow-hidden rounded-2xl bg-white text-slate-900 shadow-xl dark:bg-slate-900 dark:text-slate-100">
            {hits.map((h) => (
              <a key={h.ch.id} href={href(`lesson/${h.ch.id}`, { find: q })} className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 last:border-0 hover:bg-brand-50 dark:border-white/10 dark:hover:bg-white/5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold"><Txt>{h.ch.title}</Txt></p>
                  <p className="truncate text-xs text-slate-500">{chapterLabel(h.ch)}{h.why.length ? ` · ${h.why.join(' · ')}` : ''}</p>
                </div>
                <Pill tone="brand">{unitLabel(h.ch.tnpsc)}</Pill>
              </a>
            ))}
          </div>
        )}
      </div>

      {/* continue */}
      {resumeCh && (
        <Tile href={href(`lesson/${resumeCh.id}`, { i: resume!.seen })} className="rise mt-5 bg-white p-5 ring-1 ring-black/5 dark:bg-slate-900/80 dark:ring-white/10">
          <div className="flex items-center gap-4">
            <div className="pop flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-800 text-2xl text-white shadow-lg">▶</div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase tracking-wide text-brand-700 dark:text-brand-300">Continue where you left off</p>
              <p className="truncate font-bold"><Txt>{resumeCh.title}</Txt></p>
              <p className="truncate text-xs text-slate-500">{chapterLabel(resumeCh)} · card {resume!.seen + 1} of {resume!.total}</p>
              <div className="mt-2"><Bar value={(100 * (resume!.seen + 1)) / Math.max(1, resume!.total)} /></div>
            </div>
          </div>
        </Tile>
      )}

      {/* sections */}
      <SectionTitle>Go to</SectionTitle>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {SECTIONS.map((s, k) => (
          <Tile key={s.title} href={s.href} className={cx('rise bg-gradient-to-br p-4 text-white', s.grad)} style={{ animationDelay: `${k * 35}ms` }}>
            <div className="flex items-start justify-between">
              <span className="pop text-3xl drop-shadow">{s.icon}</span>
              {s.badge && <span className="rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-bold text-orange-700">{s.badge}</span>}
            </div>
            <p className="mt-3 font-extrabold leading-tight">{s.title}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-white/80">{s.sub}</p>
          </Tile>
        ))}
      </div>

      {/* study by paper */}
      <SectionTitle right={<a href={href('more')} className="text-xs font-semibold text-brand-700 dark:text-brand-300">Change paper</a>}>
        Study by paper · {bp.lang} + {bp.gs} + {bp.apt} questions
      </SectionTitle>
      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <div className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{langUnit?.name} · {bp.lang} Qs</p>
          {Object.entries(langUnit?.parts || {}).map(([p, label]) => {
            const n = chapters.filter((c) => c.tnpsc === settings.langPaper && c.part === p && inLevel(c)).length
            return (
              <Tile key={p} href={href('library', { unit: settings.langPaper, part: p })} className="bg-white p-4 ring-1 ring-black/5 dark:bg-slate-900/80 dark:ring-white/10">
                <div className="flex items-center gap-3">
                  <span className="pop flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-100 font-tamil text-lg font-extrabold text-brand-800 dark:bg-brand-900 dark:text-brand-100">{p}</span>
                  <div className="min-w-0">
                    <p className="truncate font-bold"><Txt>{label}</Txt></p>
                    <p className="text-xs text-slate-500">{n} lessons</p>
                  </div>
                </div>
              </Tile>
            )
          })}
          <Tile href={href('library', { unit: 'U10' })} className="bg-gradient-to-br from-amber-400 to-orange-500 p-4 text-brand-950">
            <div className="flex items-center gap-3">
              <Ring value={ringOf('U10')} size={46} stroke={5} tone="#4c1d95" />
              <div>
                <p className="font-extrabold">Unit 10 · Aptitude</p>
                <p className="text-xs">{bp.apt} questions · formulas + drills</p>
              </div>
            </div>
          </Tile>
        </div>
        <div>
          <p className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">General Studies · {bp.gs} Qs</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {gsUnits.map((u, k) => {
              const acc = accOf(u.id)
              return (
                <Tile key={u.id} href={href('library', { unit: u.id })} className="rise bg-white p-3 ring-1 ring-black/5 dark:bg-slate-900/80 dark:ring-white/10" style={{ animationDelay: `${k * 30}ms` }}>
                  <div className="flex items-center gap-3">
                    <div className="text-brand-700 dark:text-brand-300">
                      <Ring value={ringOf(u.id)} size={46} stroke={5} tone="#8b5cf6" label={<span className="pop text-lg">{UNIT_ICON[u.id]}</span>} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-brand-700 dark:text-brand-300">{unitLabel(u.id)}</p>
                      <p className="line-clamp-2 text-xs font-semibold leading-snug"><Txt>{unitName(units, u.id, settings.uiLang === 'ta' ? 'ta' : 'en')}</Txt></p>
                      {acc != null && <p className={cx('text-[10px] font-bold', acc >= 70 ? 'text-emerald-600' : acc >= 45 ? 'text-amber-600' : 'text-rose-600')}>{acc}% accuracy</p>}
                    </div>
                  </div>
                </Tile>
              )
            })}
          </div>
        </div>
      </div>

      {/* plan */}
      <SectionTitle right={<span className="text-xs text-slate-500">weakest units first</span>}>Today's plan</SectionTitle>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {daily.map((c, k) => (
          <Tile key={c.id} href={href(`lesson/${c.id}`)} className="rise bg-white p-4 ring-1 ring-black/5 dark:bg-slate-900/80 dark:ring-white/10" style={{ animationDelay: `${k * 50}ms` }}>
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{k + 1}</span>
              <Pill tone="brand">{unitLabel(c.tnpsc)}</Pill>
            </div>
            <p className="mt-2 line-clamp-2 font-semibold"><Txt>{c.title}</Txt></p>
            <p className="mt-1 text-xs text-slate-500">{chapterLabel(c)} · {c.counts.concept + c.counts.box} cards</p>
          </Tile>
        ))}
      </div>

      {STARTER_LINKS.length > 0 && (
        <>
          <SectionTitle>From your notebook</SectionTitle>
          <div className="flex gap-3 overflow-x-auto pb-3 scrollbar-none">
            {STARTER_LINKS.filter((s) => byId.has(s.chapterId)).map((s) => (
              <Tile key={s.label} href={href(`lesson/${s.chapterId}`, { find: s.find })} className="w-56 shrink-0 bg-white p-4 ring-1 ring-black/5 dark:bg-slate-900/80 dark:ring-white/10">
                <Pill tone="amber">{s.unit}</Pill>
                <p className="mt-2 text-sm font-semibold"><Txt>{s.label}</Txt></p>
                <p className="mt-1 truncate text-xs text-slate-500">{chapterLabel(byId.get(s.chapterId)!)}</p>
              </Tile>
            ))}
          </div>
        </>
      )}

      <Modal open={nameOpen} onClose={() => setNameOpen(false)} title="What should we call you?">
        <input autoFocus value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} placeholder="Your name" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-base dark:border-slate-700 dark:bg-slate-800" />
        <div className="mt-3 flex gap-2">
          <Button onClick={() => { setSettings({ name: nameDraft.trim().slice(0, 30) }); setNameOpen(false) }}>Save</Button>
          <Button variant="ghost" onClick={() => setNameOpen(false)}>Cancel</Button>
        </div>
        <p className="mt-2 text-xs text-slate-500">Saved only on this device.</p>
      </Modal>
    </div>
  )
}
