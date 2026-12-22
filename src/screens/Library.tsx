import { useEffect, useMemo, useState } from 'react'
import { Chip, Empty, Pill, Ring, Txt, cx } from '../components/ui'
import { db } from '../lib/db'
import { chapterLabel } from '../lib/data'
import { go, href } from '../lib/router'
import { searchChapters } from '../lib/search'
import { unitLabel, unitName, useApp } from '../lib/store'
import type { ChapterMeta, Progress, Unit } from '../lib/types'

const TYPES = [
  { k: 'table', l: '📊 Tables' },
  { k: 'timeline', l: '🕰 Timelines' },
  { k: 'glossary', l: '🔤 Glossary' },
  { k: 'box', l: '💡 Do-you-know' },
  { k: 'mcq', l: '🎯 Has MCQs' },
] as const

const PAPERS: { id: 'lang' | 'gs' | 'apt'; title: string; ta: string; grad: string }[] = [
  { id: 'lang', title: 'Language paper', ta: 'மொழிப் பாடம்', grad: 'from-brand-600 to-brand-800' },
  { id: 'gs', title: 'General Studies', ta: 'பொது அறிவு', grad: 'from-sky-500 to-blue-700' },
  { id: 'apt', title: 'Aptitude & Mental Ability', ta: 'திறனறிவு', grad: 'from-amber-500 to-orange-600' },
]

export function Library({ query }: { query: URLSearchParams }) {
  const { chapters, units, settings, version } = useApp()
  const [q, setQ] = useState(query.get('q') || '')
  const [unit, setUnit] = useState<string>(query.get('unit') || '')
  const [part, setPart] = useState<string>(query.get('part') || '')
  const [cls, setCls] = useState<number | null>(null)
  const [type, setType] = useState<string>('')
  const [pri, setPri] = useState<'core' | 'all'>('core')
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [progress, setProgress] = useState<Map<string, Progress>>(new Map())

  useEffect(() => {
    setQ(query.get('q') || '')
    setUnit(query.get('unit') || '')
    setPart(query.get('part') || '')
  }, [query.toString()])
  useEffect(() => {
    ;(async () => setProgress(new Map((await (await db()).getAll('progress')).map((p) => [p.chapterId, p]))))()
  }, [version])

  const filtered = useMemo(() => {
    let list = chapters.filter((c) => c.levels.some((l) => settings.levels.includes(l)))
    if (pri === 'core') list = list.filter((c) => c.priority === 'core' || c.user || c.bookId === 'seed')
    if (unit) list = list.filter((c) => c.tnpsc === unit)
    if (part) list = list.filter((c) => c.part === part)
    if (cls) list = list.filter((c) => c.class === cls)
    if (type) list = list.filter((c) => (type === 'mcq' ? c.counts.mcq > 0 : (c.counts as any)[type] > 0))
    if (q.trim().length > 1) return searchChapters(q, list, units).map((h) => h.ch)
    return list
  }, [chapters, settings.levels, pri, unit, part, cls, type, q, units])

  const searching = q.trim().length > 1
  const byUnit = useMemo(() => {
    const m = new Map<string, ChapterMeta[]>()
    for (const c of filtered) {
      if (!m.has(c.tnpsc)) m.set(c.tnpsc, [])
      m.get(c.tnpsc)!.push(c)
    }
    if (!searching)
      for (const xs of m.values())
        xs.sort((a, b) => (a.bookId === 'seed' ? -1 : 0) - (b.bookId === 'seed' ? -1 : 0) || a.class - b.class || (a.term || 0) - (b.term || 0) || a.pages[0] - b.pages[0])
    return m
  }, [filtered, searching])

  // open the unit you came for (or everything when filtering/searching)
  useEffect(() => {
    if (unit) setOpen(new Set([unit]))
  }, [unit])
  const isOpen = (id: string) => open.has(id) || searching || !!cls || !!type || byUnit.size === 1
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })

  const unitPct = (id: string) => {
    const xs = chapters.filter((c) => c.tnpsc === id && c.priority === 'core')
    return xs.length ? (100 * xs.filter((c) => progress.get(c.id)?.done).length) / xs.length : 0
  }
  const langUnit = units.find((u) => u.id === unit && u.paper === 'lang')

  return (
    <div className="animate-in">
      <h1 className="text-2xl font-extrabold tracking-tight">Library <span className="font-tamil text-lg text-slate-400">நூலகம்</span></h1>
      <p className="text-sm text-slate-500">Paper → Unit → Class → Lesson. Tap a unit to open it.</p>
      <form onSubmit={(e) => { e.preventDefault(); go('library', { q, unit, part }) }} className="mt-4">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search lessons, headings, glossary terms…"
          className="w-full rounded-2xl border border-slate-200 bg-white/90 px-4 py-3 text-sm shadow-sm dark:border-white/10 dark:bg-slate-900/80"
        />
      </form>

      <div className="mt-3 flex gap-2 overflow-x-auto pb-1 scrollbar-none">
        <Chip active={!unit} onClick={() => go('library', { q })}>All units</Chip>
        {units.map((u) => (
          <Chip key={u.id} active={unit === u.id} onClick={() => go('library', { q, unit: unit === u.id ? undefined : u.id })}>{unitLabel(u.id)}</Chip>
        ))}
      </div>
      {langUnit && (
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          <Chip active={!part} onClick={() => setPart('')}>All parts</Chip>
          {Object.entries(langUnit.parts || {}).map(([p, l]) => (
            <Chip key={p} active={part === p} onClick={() => setPart(part === p ? '' : p)}>Part {p} · <span className="font-tamil">{l}</span></Chip>
          ))}
        </div>
      )}
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1 scrollbar-none">
        <Chip active={cls == null} onClick={() => setCls(null)}>All classes</Chip>
        {[6, 7, 8, 9, 10, 11, 12].map((n) => (
          <Chip key={n} active={cls === n} onClick={() => setCls(cls === n ? null : n)}>Class {n}</Chip>
        ))}
      </div>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1 scrollbar-none">
        {TYPES.map((t) => (
          <Chip key={t.k} active={type === t.k} onClick={() => setType(type === t.k ? '' : t.k)}>{t.l}</Chip>
        ))}
        <Chip active={pri === 'all'} onClick={() => setPri(pri === 'all' ? 'core' : 'all')}>{pri === 'all' ? 'Showing omit/extra too' : 'Show omit/extra'}</Chip>
      </div>

      {!filtered.length && <div className="mt-6"><Empty title="No lessons match">Clear a filter or try a different word.</Empty></div>}

      {searching ? (
        <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-2">
          <p className="text-xs text-slate-500">{filtered.length} results, best first</p>
          {filtered.map((c) => <Row key={c.id} c={c} p={progress.get(c.id)} q={q} />)}
        </div>
      ) : (
        PAPERS.map((paper) => {
          const us = units.filter((u) => u.paper === paper.id && byUnit.has(u.id))
          if (!us.length) return null
          return (
            <section key={paper.id} className="mt-6">
              <div className={cx('mb-3 flex items-center justify-between rounded-2xl bg-gradient-to-r px-4 py-3 text-white shadow-card', paper.grad)}>
                <p className="font-extrabold">{paper.title} <span className="font-tamil text-sm font-semibold text-white/80">· {paper.ta}</span></p>
                <span className="text-xs font-semibold text-white/80">{us.reduce((s, u) => s + (byUnit.get(u.id)?.length || 0), 0)} lessons</span>
              </div>
              <div className="space-y-3">
                {us.map((u) => (
                  <UnitBlock key={u.id} u={u} xs={byUnit.get(u.id)!} open={isOpen(u.id)} onToggle={() => toggle(u.id)} pct={unitPct(u.id)} progress={progress} name={unitName(units, u.id, settings.uiLang)} />
                ))}
              </div>
            </section>
          )
        })
      )}
    </div>
  )
}

function UnitBlock({ u, xs, open, onToggle, pct, progress, name }: { u: Unit; xs: ChapterMeta[]; open: boolean; onToggle: () => void; pct: number; progress: Map<string, Progress>; name: string }) {
  const byClass = useMemo(() => {
    const m = new Map<string, ChapterMeta[]>()
    for (const c of xs) {
      const k = c.bookId === 'seed' ? 'Starter' : c.user ? 'Your notes' : `Class ${c.class}`
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(c)
    }
    return [...m.entries()]
  }, [xs])
  return (
    <div className="overflow-hidden rounded-2xl bg-white/95 shadow-card ring-1 ring-black/5 dark:bg-slate-900/80 dark:ring-white/10">
      <button onClick={onToggle} className="flex w-full items-center gap-3 p-4 text-left transition active:scale-[0.99]">
        <div className="text-brand-700 dark:text-brand-300"><Ring value={pct} size={44} stroke={5} tone="#8b5cf6" /></div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-brand-700 dark:text-brand-300">{unitLabel(u.id)}</p>
          <p className="truncate font-bold"><Txt>{name}</Txt></p>
          <p className="text-xs text-slate-500">{xs.length} lessons · {byClass.map(([k]) => k.replace('Class ', '')).join(', ')}</p>
        </div>
        <span className={cx('text-xl text-slate-400 transition-transform duration-300', open && 'rotate-90')}>›</span>
      </button>
      {open && (
        <div className="animate-in border-t border-slate-100 px-3 pb-3 dark:border-white/10">
          {byClass.map(([k, list]) => (
            <div key={k} className="mt-3">
              <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">{k}</p>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
                {list.map((c) => <Row key={c.id} c={c} p={progress.get(c.id)} />)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Row({ c, p, q }: { c: ChapterMeta; p?: Progress; q?: string }) {
  const pct = p ? Math.round((100 * (p.seen + 1)) / Math.max(1, p.total)) : 0
  return (
    <a href={href(`lesson/${c.id}`, q ? { find: q } : undefined)} className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 transition hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] dark:bg-white/5">
      <div className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold', p?.done ? 'bg-emerald-500 text-white' : 'bg-white text-brand-800 shadow-sm dark:bg-brand-950 dark:text-brand-200')}>
        {p?.done ? '✓' : c.bookId === 'seed' ? '★' : c.term ? `T${c.term}` : c.class || '•'}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold"><Txt>{c.title}</Txt></p>
        <p className="truncate text-[11px] text-slate-500">
          {q ? `${chapterLabel(c)} · ` : ''}{c.part ? `Part ${c.part}` : c.area}{c.genre ? ` · ${c.genre}` : ''}{c.unitTitle ? ` · ${c.unitTitle}` : ''}
        </p>
        <div className="mt-1 flex flex-wrap gap-1">
          {c.priority !== 'core' && <Pill tone="rose">{c.priority === 'low' ? 'omit' : 'extra'}</Pill>}
          {c.counts.table > 0 && <Pill tone="sky">{c.counts.table} tables</Pill>}
          {c.counts.timeline > 0 && <Pill>timeline</Pill>}
          {c.counts.mcq > 0 && <Pill tone="emerald">{c.counts.mcq} MCQs</Pill>}
          {p && !p.done && <Pill tone="amber">{pct}%</Pill>}
        </div>
      </div>
    </a>
  )
}
