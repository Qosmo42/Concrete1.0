import { useEffect, useState } from 'react'
import { BlockView } from '../components/BlockView'
import { QuestionCard, type QResult } from '../components/QuestionCard'
import { Button, Card, Empty, Pill, SectionTitle, Spinner, Txt } from '../components/ui'
import { chapterLabel, loadChapter } from '../lib/data'
import { db } from '../lib/db'
import { href } from '../lib/router'
import { dueItems, gradeItem, srsCounts } from '../lib/srs'
import { useApp } from '../lib/store'
import type { Block, ChapterMeta, Question, SrsItem } from '../lib/types'

type Loaded = { it: SrsItem; ch: ChapterMeta; q?: Question; b?: Block }

export function Revise() {
  const { chapters, settings, bump } = useApp()
  const [queue, setQueue] = useState<Loaded[] | null>(null)
  const [k, setK] = useState(0)
  const [reveal, setReveal] = useState(false)
  const [qres, setQres] = useState<QResult | null>(null)
  const [counts, setCounts] = useState({ total: 0, due: 0 })
  const [marks, setMarks] = useState<{ ch: ChapterMeta; b: Block }[]>([])

  const load = async () => {
    const items = await dueItems(100)
    const byId = new Map(chapters.map((c) => [c.id, c]))
    const out: Loaded[] = []
    for (const it of items) {
      const ch = byId.get(it.chapterId)
      if (!ch) continue
      const data = await loadChapter(ch)
      if (it.kind === 'q') {
        const q = data.quiz.find((x) => x.id === it.ref)
        if (q) out.push({ it, ch, q })
      } else {
        const b = data.blocks.find((x) => x.id === it.ref.split('#')[0])
        if (b) out.push({ it, ch, b })
      }
    }
    setQueue(out)
    setK(0)
    setCounts(await srsCounts())
    const bms = await (await db()).getAll('bookmarks')
    const ms: { ch: ChapterMeta; b: Block }[] = []
    for (const m of bms.slice(-30).reverse()) {
      const ch = byId.get(m.chapterId)
      if (!ch) continue
      const b = (await loadChapter(ch)).blocks.find((x) => x.id === m.id)
      if (b) ms.push({ ch, b })
    }
    setMarks(ms)
  }
  useEffect(() => {
    load()
  }, [])

  if (!queue) return <Spinner label="Preparing your revision…" />
  const cur = queue[k]
  const grade = async (g: 0 | 1 | 2 | 3) => {
    await gradeItem(cur.it, g)
    setReveal(false)
    setQres(null)
    setK(k + 1)
    bump()
  }
  return (
    <div className="animate-in">
      <h1 className="text-2xl font-extrabold tracking-tight">Revise</h1>
      <p className="text-sm text-slate-500">Spaced repetition: missed MCQs, bookmarked cards and tables you got wrong come back just before you would forget them.</p>
      <div className="mt-3 flex gap-2">
        <Pill tone="amber">{Math.max(0, queue.length - k)} due now</Pill>
        <Pill>{counts.total} in deck</Pill>
      </div>
      <div className="mt-4">
        {!cur ? (
          <Empty title="All caught up 🎉">
            Nothing is due. Bookmark cards in lessons (☆) or take a quiz — mistakes are added here automatically.
          </Empty>
        ) : (
          <Card className="p-5 sm:p-7">
            <p className="mb-3 text-xs text-slate-500">
              <a className="underline" href={href(`lesson/${cur.ch.id}`)}><Txt>{cur.ch.title}</Txt></a> · {chapterLabel(cur.ch)}
            </p>
            {cur.q && (
              <>
                <QuestionCard key={cur.it.id} item={{ q: cur.q, ch: cur.ch }} onDone={setQres} />
                {qres && (
                  <div className="mt-4 flex gap-2">
                    <Button onClick={() => grade(qres.correct === false ? 0 : 2)}>Next →</Button>
                  </div>
                )}
              </>
            )}
            {cur.b && (
              <>
                {!reveal ? (
                  <div className="text-center">
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Recall</p>
                    <p className="mt-2 text-lg font-bold">
                      <Txt>{('heading' in cur.b && cur.b.heading) || cur.ch.title}</Txt>
                    </p>
                    <p className="mt-1 text-sm text-slate-500">Say the key points to yourself, then reveal.</p>
                    <Button className="mt-4" onClick={() => setReveal(true)}>Reveal</Button>
                  </div>
                ) : (
                  <>
                    <BlockView b={cur.b} settings={settings} compact />
                    <div className="mt-5 grid grid-cols-4 gap-2">
                      <Button variant="danger" onClick={() => grade(0)}>Again</Button>
                      <Button variant="outline" onClick={() => grade(1)}>Hard</Button>
                      <Button variant="soft" onClick={() => grade(2)}>Good</Button>
                      <Button onClick={() => grade(3)}>Easy</Button>
                    </div>
                  </>
                )}
              </>
            )}
          </Card>
        )}
      </div>

      <SectionTitle>Bookmarks</SectionTitle>
      {!marks.length && <Empty title="No bookmarks yet">Tap ☆ on any card while studying.</Empty>}
      <div className="grid gap-2 sm:grid-cols-2">
        {marks.map(({ ch, b }) => (
          <a key={b.id} href={href(`lesson/${ch.id}`)} className="rounded-2xl bg-white p-4 text-sm shadow-card ring-1 ring-black/5 hover:ring-brand-300 dark:bg-slate-900 dark:ring-white/10">
            <Pill tone={b.type === 'box' ? 'amber' : b.type === 'table' ? 'sky' : 'slate'}>{b.type}</Pill>
            <p className="mt-2 line-clamp-3"><Txt>{'text' in b ? b.text : 'heading' in b ? b.heading : ch.title}</Txt></p>
            <p className="mt-1 truncate text-xs text-slate-500">{ch.title}</p>
          </a>
        ))}
      </div>
    </div>
  )
}
