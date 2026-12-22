import { useEffect, useMemo, useState } from 'react'
import { BlockView } from '../components/BlockView'
import { Button, Card, Chip, Empty, Pill, SectionTitle, Txt } from '../components/ui'
import { db } from '../lib/db'
import { parseImport, type ParseResult } from '../lib/parser/importParser'
import { go, href } from '../lib/router'
import { unitLabel, useApp } from '../lib/store'
import type { Block, ChapterMeta, ExamLevel, Question, UnitId, UserChapter } from '../lib/types'

const AREAS = ['Tamil', 'English', 'History', 'Geography', 'Polity', 'Economics', 'Science', 'Mathematics', 'Current Events', 'ICT']
const AREA_UNIT: Record<string, UnitId> = {
  Tamil: 'GT', English: 'GE', History: 'U4', Geography: 'U3', Polity: 'U5', Economics: 'U6', Science: 'U1',
  Mathematics: 'U10', 'Current Events': 'U2', ICT: 'U1',
}

const SAMPLE = `# ICT – Tux Paint keyboard shortcuts
| Tool | Keyboard Shortcut |
|------|-------------------|
| New | Ctrl+N |
| Open | Ctrl+O |
| Save | Ctrl+S |
| Print | Ctrl+P |
| Quit | Esc |
| Undo | Ctrl+Z |
| Redo | Ctrl+Y |

# Free / Open Source vs Proprietary
Free and open source software can be used, studied, changed and shared freely. Examples: Linux, LibreOffice, GeoGebra, Tux Paint, Tux Math.

[DO YOU KNOW] Tux, the penguin mascot of Linux, also gives Tux Paint and Tux Math their names.

Open source ↔ கட்டற்ற மென்பொருள்

1. Which of these is free and open source software?
a) LibreOffice
b) A paid office suite
c) A trial antivirus
d) A licensed game
Answer: a`

export function Studio({ query }: { query: URLSearchParams }) {
  const { refresh, bump } = useApp()
  const [text, setText] = useState('')
  const [fname, setFname] = useState('notes.md')
  const [title, setTitle] = useState('')
  const [area, setArea] = useState('History')
  const [unit, setUnit] = useState<UnitId>('U4')
  const [cls, setCls] = useState<number>(0)
  const [term, setTerm] = useState<number>(0)
  const [levels, setLevels] = useState<ExamLevel[]>(['G1', 'G2', 'G4'])
  const [unitNo, setUnitNo] = useState('')
  const [sourceRef, setSourceRef] = useState('')
  const [fixTa, setFixTa] = useState(true)
  const [res, setRes] = useState<ParseResult | null>(null)
  const [saved, setSaved] = useState<UserChapter[]>([])
  const [editId, setEditId] = useState<string | null>(null)

  const loadSaved = async () => setSaved(await (await db()).getAll('user'))
  useEffect(() => {
    loadSaved()
  }, [])
  useEffect(() => {
    const id = query.get('edit')
    if (!id) return
    ;(async () => {
      const u = await (await db()).get('user', id)
      if (!u) return
      setEditId(id)
      setTitle(u.meta.title)
      setArea(u.meta.area)
      setUnit(u.meta.tnpsc)
      setCls(u.meta.class)
      setTerm(u.meta.term || 0)
      setLevels(u.meta.levels)
      setSourceRef(u.meta.sourceRef || '')
      setRes({ blocks: u.data.blocks, quiz: u.data.quiz, warnings: [] })
    })()
  }, [query.toString()])

  const separate = () => {
    const r = parseImport(text, fname, { fixTamilText: fixTa, idPrefix: `u${Date.now().toString(36)}` })
    setRes(r)
    if (!title) {
      const h = r.blocks.find((b) => 'heading' in b && b.heading) as any
      setTitle(h?.heading || fname.replace(/\.\w+$/, ''))
    }
  }

  const onFile = async (f: File) => {
    setFname(f.name)
    setText(await f.text())
    setRes(null)
  }

  const patchBlock = (id: string, p: Partial<Block>) => setRes((r) => (r ? { ...r, blocks: r.blocks.map((b) => (b.id === id ? ({ ...b, ...p } as Block) : b)) } : r))
  const dropBlock = (id: string) => setRes((r) => (r ? { ...r, blocks: r.blocks.filter((b) => b.id !== id) } : r))
  const patchQ = (id: string, p: Partial<Question>) => setRes((r) => (r ? { ...r, quiz: r.quiz.map((q) => (q.id === id ? { ...q, ...p } : q)) } : r))
  const dropQ = (id: string) => setRes((r) => (r ? { ...r, quiz: r.quiz.filter((q) => q.id !== id) } : r))

  const save = async () => {
    if (!res) return
    const id = editId || `user-${Date.now().toString(36)}`
    const blocks = res.blocks.map((b, i) => ({ ...b, id: `${id}:b${i}` })) as Block[]
    const quiz = res.quiz.map((q, i) => ({ ...q, id: `${id}:q${i}` }))
    const cnt = (t: string) => blocks.filter((b) => b.type === t).length
    const meta: ChapterMeta = {
      id, bookId: 'user', class: cls, term: term || null, subject: area, area, tnpsc: unit,
      part: null, priority: 'core', levels, title: title || 'My notes', num: unitNo ? +unitNo || null : null, genre: null,
      unitTitle: null, pages: [0, 0],
      counts: { concept: cnt('concept'), box: cnt('box'), table: cnt('table'), glossary: cnt('glossary'), timeline: cnt('timeline'),
        mcq: quiz.filter((q) => q.kind === 'mcq').length, scored: quiz.filter((q) => q.answer != null).length, practice: 0 },
      heads: [...new Set(blocks.map((b) => ('heading' in b ? b.heading : '')).filter(Boolean))].slice(0, 14),
      terms: blocks.flatMap((b) => (b.type === 'glossary' ? b.pairs.map((p) => p.en) : [])).slice(0, 40),
      user: true, sourceRef,
    }
    await (await db()).put('user', { meta, data: { blocks, quiz } }, id)
    await refresh()
    bump()
    await loadSaved()
    setRes(null)
    setText('')
    setEditId(null)
    go(`lesson/${id}`)
  }

  const summary = useMemo(() => {
    if (!res) return ''
    const c: Record<string, number> = {}
    for (const b of res.blocks) c[b.type] = (c[b.type] || 0) + 1
    if (res.quiz.length) c.quiz = res.quiz.length
    return Object.entries(c).map(([k, v]) => `${v} ${k}`).join(' · ')
  }, [res])

  return (
    <div className="animate-in">
      <h1 className="text-2xl font-extrabold tracking-tight">Import & Train Studio</h1>
      <p className="text-sm text-slate-500">Paste or upload your own notes (.md .txt .csv .json .html). They are split into lesson cards, tables, boxes, glossary, timelines and MCQs by fixed rules, entirely on this device — works offline.</p>

      <SectionTitle>1 · Your notes</SectionTitle>
      <Card className="p-4">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-800 dark:bg-brand-950 dark:text-brand-200">
            Upload file
            <input type="file" accept=".md,.txt,.csv,.tsv,.json,.html,.htm,text/*" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          <Button variant="ghost" onClick={() => { setText(SAMPLE); setFname('sample.md'); setTitle('ICT – software & shortcuts'); setArea('ICT'); setUnit('U1'); setCls(7) }}>Load example</Button>
          <span className="text-xs text-slate-500">{fname}</span>
        </div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} placeholder="Paste text here…" className="w-full rounded-xl border border-slate-200 p-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-800" />
        <details className="mt-2 text-xs text-slate-500">
          <summary className="cursor-pointer font-semibold">Formatting that is recognised</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li><code># Heading</code> starts a new topic; plain paragraphs become short concept cards.</li>
            <li>Markdown tables, CSV files or HTML tables become sortable tables you can quiz yourself on.</li>
            <li><code>[DO YOU KNOW] …</code>, <code>[NOTE]</code>, <code>[REMEMBER]</code>, <code>&gt; quote</code>, <code>தெரியுமா?</code>, <code>நூல் வெளி</code> become highlight boxes.</li>
            <li><code>Term ↔ பொருள்</code> (or <code>-</code>, <code>:</code>, <code>=</code>) with English on one side and Tamil on the other becomes a glossary.</li>
            <li>Lines starting with a year (<code>1857 – Revolt</code>) become a timeline.</li>
            <li><code>1. Question</code> followed by <code>a) b) c) d)</code> (or அ) ஆ) இ) ஈ)) and <code>Answer: b</code> becomes an MCQ. Assertion–Reason and statement questions work too.</li>
          </ul>
        </details>
      </Card>

      <SectionTitle>2 · Tags</SectionTitle>
      <Card className="grid gap-3 p-4 sm:grid-cols-2">
        <label className="text-sm">Title<input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" /></label>
        <label className="text-sm">Source (book / page)<input value={sourceRef} onChange={(e) => setSourceRef(e.target.value)} placeholder="e.g. Class 11 Economics p.48" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" /></label>
        <label className="text-sm">Subject
          <select value={area} onChange={(e) => { setArea(e.target.value); setUnit(AREA_UNIT[e.target.value]) }} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
            {AREAS.map((a) => <option key={a}>{a}</option>)}
          </select>
        </label>
        <label className="text-sm">TNPSC unit
          <select value={unit} onChange={(e) => setUnit(e.target.value as UnitId)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
            {(['GT', 'GE', 'U1', 'U2', 'U3', 'U4', 'U5', 'U6', 'U7', 'U8', 'U9', 'U10'] as UnitId[]).map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}
          </select>
        </label>
        <div className="text-sm">Class
          <div className="mt-1 flex flex-wrap gap-1">{[0, 6, 7, 8, 9, 10, 11, 12].map((c) => <Chip key={c} active={cls === c} onClick={() => setCls(c)}>{c || '—'}</Chip>)}</div>
        </div>
        <div className="text-sm">Term
          <div className="mt-1 flex flex-wrap gap-1">{[0, 1, 2, 3].map((x) => <Chip key={x} active={term === x} onClick={() => setTerm(x)}>{['—', 'I', 'II', 'III'][x]}</Chip>)}</div>
        </div>
        <div className="text-sm">Exam level
          <div className="mt-1 flex flex-wrap gap-1">{(['G1', 'G2', 'G4'] as ExamLevel[]).map((l) => <Chip key={l} active={levels.includes(l)} onClick={() => setLevels(levels.includes(l) ? levels.filter((x) => x !== l) : [...levels, l])}>Group {l.slice(1)}</Chip>)}</div>
        </div>
        <label className="text-sm">Unit no.<input value={unitNo} onChange={(e) => setUnitNo(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={fixTa} onChange={(e) => setFixTa(e.target.checked)} /> Repair broken Tamil letters from PDF copies</label>
      </Card>
      <div className="mt-4 flex gap-2">
        <Button disabled={!text.trim()} onClick={separate}>Separate into blocks →</Button>
        {res && <Button variant="soft" onClick={save}>💾 Save to my library</Button>}
      </div>

      {res && (
        <>
          <SectionTitle right={<Pill tone="brand">{summary}</Pill>}>3 · Preview & edit</SectionTitle>
          {res.warnings.map((w, i) => <p key={i} className="mb-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">{w}</p>)}
          <div className="space-y-3">
            {res.blocks.map((b) => (
              <Card key={b.id} className="p-4">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Pill tone={b.type === 'box' ? 'amber' : b.type === 'table' ? 'sky' : 'brand'}>{b.type}</Pill>
                  {(b.type === 'concept' || b.type === 'box') && (
                    <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => patchBlock(b.id, b.type === 'concept' ? ({ type: 'box', kind: 'info' } as any) : ({ type: 'concept' } as any))}>
                      Make {b.type === 'concept' ? 'box' : 'card'}
                    </Button>
                  )}
                  <Button variant="ghost" className="ml-auto px-2 py-1 text-xs text-rose-600" onClick={() => dropBlock(b.id)}>Delete</Button>
                </div>
                {b.type === 'concept' || b.type === 'box' ? (
                  <>
                    <input value={b.heading} onChange={(e) => patchBlock(b.id, { heading: e.target.value } as any)} className="mb-2 w-full rounded-lg border border-slate-200 px-2 py-1 text-sm font-semibold dark:border-slate-700 dark:bg-slate-800" />
                    <textarea value={b.text} onChange={(e) => patchBlock(b.id, { text: e.target.value } as any)} rows={3} className="w-full rounded-lg border border-slate-200 px-2 py-1 font-tamil text-sm dark:border-slate-700 dark:bg-slate-800" />
                  </>
                ) : (
                  <BlockView b={b} settings={{ uiLang: 'both', langPaper: 'GT', levels: [], dark: false, dailyGoal: 0, showLow: false }} compact />
                )}
              </Card>
            ))}
            {res.quiz.map((q) => (
              <Card key={q.id} className="p-4">
                <div className="mb-2 flex items-center gap-2">
                  <Pill tone="emerald">{q.kind}</Pill>
                  <Button variant="ghost" className="ml-auto px-2 py-1 text-xs text-rose-600" onClick={() => dropQ(q.id)}>Delete</Button>
                </div>
                <p className="text-sm font-semibold"><Txt>{q.q}</Txt></p>
                <div className="mt-2 grid gap-1">
                  {(q.options || []).map((o, i) => (
                    <button key={i} onClick={() => patchQ(q.id, { answer: i, answerSource: 'your notes' })} className={`rounded-lg px-3 py-1.5 text-left text-sm ring-1 ${q.answer === i ? 'bg-emerald-50 ring-emerald-500 dark:bg-emerald-950' : 'ring-slate-200 dark:ring-slate-700'}`}>
                      {'ABCD'[i]}. <Txt>{o}</Txt>
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-slate-500">{q.answer != null ? 'Correct answer marked in green — tap another option to change it.' : 'Tap the correct option to set the answer.'}</p>
              </Card>
            ))}
          </div>
        </>
      )}

      <SectionTitle>Your imported notes</SectionTitle>
      {!saved.length && <Empty title="Nothing imported yet">Load the example above to see how it works.</Empty>}
      <div className="grid gap-2">
        {saved.map((u) => (
          <div key={u.meta.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 ring-1 ring-black/5 dark:bg-slate-900 dark:ring-white/10">
            <a href={href(`lesson/${u.meta.id}`)} className="min-w-0 flex-1">
              <p className="truncate font-semibold"><Txt>{u.meta.title}</Txt></p>
              <p className="text-xs text-slate-500">{unitLabel(u.meta.tnpsc)} · {u.data.blocks.length} blocks · {u.data.quiz.length} questions</p>
            </a>
            <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => go('studio', { edit: u.meta.id })}>Edit</Button>
            <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => {
              const a = document.createElement('a')
              a.href = URL.createObjectURL(new Blob([JSON.stringify({ blocks: u.data.blocks, quiz: u.data.quiz }, null, 1)], { type: 'application/json' }))
              a.download = `${u.meta.title.replace(/[^\w\s-]/g, '').trim() || 'notes'}.json`
              a.click()
            }}>Export</Button>
            <Button variant="ghost" className="px-2 py-1 text-xs text-rose-600" onClick={async () => { await (await db()).delete('user', u.meta.id); await refresh(); bump(); loadSaved() }}>Delete</Button>
          </div>
        ))}
      </div>
    </div>
  )
}
