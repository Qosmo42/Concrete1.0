import { useEffect, useMemo, useState } from 'react'
import { TableView } from '../components/TableView'
import { Button, Card, Chip, Empty, Pill, Spinner, Txt, cx } from '../components/ui'
import { chapterLabel, loadChapter } from '../lib/data'
import { tableQuiz, shuffle, type TableQuiz } from '../lib/quiz'
import { rng } from '../lib/aptitude'
import { href } from '../lib/router'
import { addToSrs } from '../lib/srs'
import { unitLabel, useApp } from '../lib/store'
import type { TableBlock } from '../lib/types'
import { db } from '../lib/db'

interface TableRef {
  id: string
  chapterId: string
  heading: string
  columns: string[]
  rows: number
  preview: string[][]
}

let indexP: Promise<TableRef[]> | null = null
function tableIndex() {
  if (!indexP)
    indexP = fetch(`${import.meta.env.BASE_URL}data/tables.json`).then((r) => (r.ok ? r.json() : [])).catch(() => [])
  return indexP
}

export function Tables({ query }: { query: URLSearchParams }) {
  const { chapters, units } = useApp()
  const [all, setAll] = useState<TableRef[] | null>(null)
  const [user, setUser] = useState<TableRef[]>([])
  const [q, setQ] = useState(query.get('q') || '')
  const [unit, setUnit] = useState('')
  useEffect(() => {
    tableIndex().then(setAll)
    ;(async () => {
      const us = await (await db()).getAll('user')
      const refs: TableRef[] = []
      for (const u of us)
        for (const b of u.data.blocks)
          if (b.type === 'table') refs.push({ id: b.id, chapterId: u.meta.id, heading: b.heading, columns: b.columns, rows: b.rows.length, preview: b.rows.slice(0, 2) })
      setUser(refs)
    })()
  }, [])
  const byId = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters])
  const list = useMemo(() => {
    let xs = [...user, ...(all || [])].filter((t) => byId.has(t.chapterId))
    if (unit) xs = xs.filter((t) => byId.get(t.chapterId)!.tnpsc === unit)
    if (q.trim()) {
      const s = q.toLowerCase()
      xs = xs.filter((t) => [t.heading, ...t.columns, ...t.preview.flat(), byId.get(t.chapterId)!.title].join(' ').toLowerCase().includes(s))
    }
    return xs
  }, [all, user, unit, q, byId])
  if (!all) return <Spinner label="Loading tables…" />
  return (
    <div className="animate-in">
      <h1 className="text-2xl font-extrabold tracking-tight">Table Hub</h1>
      <p className="text-sm text-slate-500">Every table from your books, sortable and searchable. Open one to turn it into a match-the-following quiz or flashcards.</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tables (e.g. shortcut, soil, dynasty, Article)…" className="mt-4 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-900" />
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1 scrollbar-none">
        <Chip active={!unit} onClick={() => setUnit('')}>All</Chip>
        {units.map((u) => (
          <Chip key={u.id} active={unit === u.id} onClick={() => setUnit(unit === u.id ? '' : u.id)}>{unitLabel(u.id)}</Chip>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-500">{list.length} tables</p>
      <div className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
        {list.slice(0, 300).map((t) => {
          const c = byId.get(t.chapterId)!
          return (
            <a key={t.id} href={href(`table/${t.id}`)} className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-black/5 hover:ring-brand-300 dark:bg-slate-900 dark:ring-white/10">
              <div className="flex items-center gap-2">
                <Pill tone="brand">{unitLabel(c.tnpsc)}</Pill>
                <span className="truncate text-xs text-slate-500">{chapterLabel(c)}</span>
              </div>
              <p className="mt-2 line-clamp-1 text-sm font-semibold"><Txt>{t.heading || c.title}</Txt></p>
              <div className="mt-2 flex flex-wrap gap-1">
                {t.columns.slice(0, 5).map((col, i) => <Pill key={i}>{col.slice(0, 24) || '—'}</Pill>)}
              </div>
              <p className="mt-2 text-xs text-slate-500">{t.rows} rows</p>
            </a>
          )
        })}
      </div>
      {!list.length && <Empty title="No tables match" />}
    </div>
  )
}

export function TableDetail({ blockId }: { blockId: string }) {
  const { chapters } = useApp()
  const chapterId = blockId.split(':')[0]
  const ch = chapters.find((c) => c.id === chapterId)
  const [t, setT] = useState<TableBlock | null>(null)
  const [mode, setMode] = useState<'table' | 'match' | 'cards'>('table')
  const [colA, setColA] = useState(0)
  const [colB, setColB] = useState(1)
  useEffect(() => {
    if (!ch) return
    loadChapter(ch).then((d) => {
      const b = d.blocks.find((x) => x.id === blockId)
      if (b && b.type === 'table') setT(b)
    })
  }, [blockId, ch?.id])
  if (!ch) return <Empty title="Table not found" />
  if (!t) return <Spinner />
  return (
    <div className="animate-in">
      <a href={href(`lesson/${ch.id}`)} className="text-sm font-semibold text-brand-700 dark:text-brand-300">← <Txt>{ch.title}</Txt></a>
      <h1 className="mt-1 text-xl font-extrabold"><Txt>{t.heading || 'Table'}</Txt></h1>
      <p className="text-xs text-slate-500">{chapterLabel(ch)}{t.page ? ` · page ${t.page}` : ''}</p>
      <div className="mt-4 flex gap-2">
        <Chip active={mode === 'table'} onClick={() => setMode('table')}>Table</Chip>
        <Chip active={mode === 'match'} onClick={() => setMode('match')}>Match the following</Chip>
        <Chip active={mode === 'cards'} onClick={() => setMode('cards')}>Flashcards</Chip>
      </div>
      {mode !== 'table' && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-500">Ask</span>
          <select value={colA} onChange={(e) => setColA(+e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900">
            {t.columns.map((c, i) => <option key={i} value={i}>{c || `Column ${i + 1}`}</option>)}
          </select>
          <span className="text-slate-500">→ answer</span>
          <select value={colB} onChange={(e) => setColB(+e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900">
            {t.columns.map((c, i) => <option key={i} value={i}>{c || `Column ${i + 1}`}</option>)}
          </select>
        </div>
      )}
      <Card className="mt-4 p-4">
        {mode === 'table' && <TableView t={t} />}
        {mode === 'match' && <MatchGame t={t} colA={colA} colB={colB} chapterId={ch.id} />}
        {mode === 'cards' && <Flashcards t={t} colA={colA} colB={colB} />}
      </Card>
    </div>
  )
}

function MatchGame({ t, colA, colB, chapterId }: { t: TableBlock; colA: number; colB: number; chapterId: string }) {
  const [seed, setSeed] = useState(() => Date.now() % 100000)
  const quiz: TableQuiz | null = useMemo(() => tableQuiz(t, seed, 5, colA, colB), [t, seed, colA, colB])
  const right = useMemo(() => (quiz ? shuffle(quiz.pairs.map((p) => p.b), rng(seed + 1)) : []), [quiz, seed])
  const [pick, setPick] = useState<number | null>(null)
  const [links, setLinks] = useState<Record<number, string>>({})
  const [checked, setChecked] = useState(false)
  useEffect(() => { setLinks({}); setChecked(false); setPick(null) }, [seed, colA, colB])
  if (!quiz) return <Empty title="These columns can't make a quiz">Choose two columns that both have text in most rows.</Empty>
  const score = quiz.pairs.filter((p, i) => links[i] === p.b).length
  return (
    <div>
      <p className="mb-3 text-sm text-slate-500">Tap an item on the left, then its match on the right.</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          {quiz.pairs.map((p, i) => (
            <button key={i} onClick={() => !checked && setPick(i)} className={cx('w-full rounded-xl p-3 text-left text-sm ring-1', pick === i ? 'bg-brand-50 ring-brand-500' : 'ring-slate-200 dark:ring-slate-700', checked && (links[i] === p.b ? 'bg-emerald-50 ring-emerald-500 dark:bg-emerald-950' : 'bg-rose-50 ring-rose-500 dark:bg-rose-950'))}>
              <Txt>{p.a}</Txt>
              {links[i] && <p className="mt-1 text-xs text-brand-700 dark:text-brand-300">→ <Txt>{links[i]}</Txt></p>}
              {checked && links[i] !== p.b && <p className="mt-1 text-xs font-semibold text-emerald-700">✓ <Txt>{p.b}</Txt></p>}
            </button>
          ))}
        </div>
        <div className="space-y-2">
          {right.map((b, k) => {
            const used = Object.values(links).includes(b)
            return (
              <button key={k} disabled={checked} onClick={() => { if (pick != null) { setLinks({ ...links, [pick]: b }); setPick(null) } }} className={cx('w-full rounded-xl p-3 text-left text-sm ring-1 ring-slate-200 dark:ring-slate-700', used ? 'opacity-50' : 'hover:ring-brand-400')}>
                <Txt>{b}</Txt>
              </button>
            )
          })}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!checked ? (
          <Button disabled={Object.keys(links).length < quiz.pairs.length} onClick={async () => {
            setChecked(true)
            if (score < quiz.pairs.length) await addToSrs('block', t.id, chapterId)
          }}>Check</Button>
        ) : (
          <>
            <p className="font-bold">{score} / {quiz.pairs.length} correct{score < quiz.pairs.length ? ' — table added to Revise' : ' 🎉'}</p>
            <Button variant="soft" onClick={() => setSeed(seed + 7)}>New round</Button>
          </>
        )}
      </div>
    </div>
  )
}

function Flashcards({ t, colA, colB }: { t: TableBlock; colA: number; colB: number }) {
  const rows = useMemo(() => t.rows.filter((r) => (r[colA] || '').trim() && (r[colB] || '').trim()), [t, colA, colB])
  const [k, setK] = useState(0)
  const [flip, setFlip] = useState(false)
  if (!rows.length) return <Empty title="No rows for these columns" />
  const r = rows[k % rows.length]
  return (
    <div className="text-center">
      <button onClick={() => setFlip(!flip)} className="flex min-h-[180px] w-full flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-brand-50 to-sky-50 p-6 text-lg font-semibold ring-1 ring-brand-100 dark:from-brand-950 dark:to-slate-900 dark:ring-brand-900">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-400">{flip ? t.columns[colB] : t.columns[colA]}</p>
        <p className="mt-2"><Txt>{flip ? r[colB] : r[colA]}</Txt></p>
        <p className="mt-4 text-xs text-slate-400">tap to flip</p>
      </button>
      <div className="mt-3 flex justify-center gap-2">
        <Button variant="outline" onClick={() => { setK((k - 1 + rows.length) % rows.length); setFlip(false) }}>←</Button>
        <span className="self-center text-sm text-slate-500">{(k % rows.length) + 1}/{rows.length}</span>
        <Button variant="outline" onClick={() => { setK(k + 1); setFlip(false) }}>→</Button>
      </div>
    </div>
  )
}
