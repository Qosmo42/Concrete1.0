import { useEffect, useState } from 'react'
import { answerStatus, correctIndex, saveEdit, STATUS_LABEL } from '../lib/data'
import { recordAnswer, type QItem } from '../lib/quiz'
import { href } from '../lib/router'
import { Button, Pill, Txt, cx } from './ui'

export interface QResult {
  chosen: number
  correct: boolean | null // null = could not be scored (no key)
}

const LET = ['A', 'B', 'C', 'D', 'E', 'F']

export function QuestionCard({
  item, index, total, exam, onDone, initial,
}: {
  item: QItem
  index?: number
  total?: number
  exam?: boolean // exam mode: record choice, no feedback
  onDone?: (r: QResult) => void
  initial?: number | null
}) {
  const [q, setQ] = useState(item.q)
  const [chosen, setChosen] = useState<number | null>(initial ?? null)
  const [revealed, setRevealed] = useState(false)
  useEffect(() => {
    setQ(item.q)
    setChosen(initial ?? null)
    setRevealed(false)
  }, [item.q.id])

  const st = answerStatus(q)
  const right = correctIndex(q)

  const choose = async (i: number) => {
    if (revealed && !exam) return
    setChosen(i)
    if (exam) {
      onDone?.({ chosen: i, correct: right == null ? null : i === right })
      return
    }
    setRevealed(true)
    const correct = right == null ? null : i === right
    await recordAnswer({ ...item, q }, i, st === 'open' ? null : correct)
    onDone?.({ chosen: i, correct: st === 'open' ? null : correct })
  }

  const setKey = async (i: number) => {
    await saveEdit(q.id, { answer: i, answerSource: 'you' })
    setQ({ ...q, answer: i, answerSource: 'you' })
  }

  const showFeedback = revealed && !exam
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        {index != null && total != null && <Pill tone="brand">Q {index + 1} / {total}</Pill>}
        <Pill>{item.ch.bookId === 'seed' ? 'Aptitude' : `Class ${item.ch.class || '–'}${item.ch.term ? ` · T${item.ch.term}` : ''}`}</Pill>
        {q.source === 'generated' && <Pill tone="sky">From lesson text</Pill>}
        {q.source === 'aptitude' && <Pill tone="sky">Calculated</Pill>}
        {st === 'key' && <Pill tone="emerald">Textbook key</Pill>}
        {st === 'likely' && <Pill tone="amber">Likely answer</Pill>}
        {st === 'open' && <Pill tone="rose">No key</Pill>}
      </div>
      <p className="mb-4 whitespace-pre-line text-[16px] font-semibold leading-relaxed text-slate-900 dark:text-white">
        <Txt>{q.q}</Txt>
      </p>
      <div className="grid gap-2">
        {(q.options || []).map((o, i) => {
          const isRight = showFeedback && right === i && st !== 'open'
          const isWrong = showFeedback && chosen === i && right !== i && st !== 'open'
          return (
            <button
              key={i}
              onClick={() => choose(i)}
              className={cx(
                'flex items-start gap-3 rounded-xl px-4 py-3 text-left text-[15px] ring-1 transition',
                !showFeedback && chosen === i && 'bg-brand-50 ring-brand-500 dark:bg-brand-950',
                !showFeedback && chosen !== i && 'bg-white ring-slate-200 hover:ring-brand-400 dark:bg-slate-900 dark:ring-slate-700',
                isRight && 'bg-emerald-50 ring-2 ring-emerald-500 dark:bg-emerald-950',
                isWrong && 'bg-rose-50 ring-2 ring-rose-500 dark:bg-rose-950',
                showFeedback && !isRight && !isWrong && 'bg-white opacity-80 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700',
              )}
            >
              <span className={cx('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold', isRight ? 'bg-emerald-500 text-white' : isWrong ? 'bg-rose-500 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300')}>
                {LET[i]}
              </span>
              <Txt>{o}</Txt>
            </button>
          )
        })}
      </div>

      {showFeedback && (
        <div className="mt-4 space-y-3">
          {st !== 'open' && right != null && (
            <p className={cx('text-sm font-bold', chosen === right ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300')}>
              {chosen === right ? '✓ Correct' : `✗ Answer: ${LET[right]}. ${q.options?.[right] ?? ''}`}
            </p>
          )}
          <p className="text-xs text-slate-500">{q.source === 'aptitude' ? 'Calculated — the answer is exact' : STATUS_LABEL[st]}</p>
          {q.explain && <p className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800">{q.explain}</p>}
          {q.evidence && (
            <div className="rounded-xl bg-amber-50 p-3 text-sm leading-relaxed text-amber-950 dark:bg-amber-950/40 dark:text-amber-50">
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-amber-700">From the lesson</p>
              <Txt>{q.evidence}</Txt>
            </div>
          )}
          {st === 'likely' && (
            <div className="flex flex-wrap gap-2">
              <Button variant="soft" onClick={() => setKey(q.suggested!)}>✓ Confirm this answer</Button>
              <span className="self-center text-xs text-slate-500">or tap the correct option below to save it:</span>
            </div>
          )}
          {(st === 'open' || st === 'likely') && (
            <div className="flex flex-wrap gap-2">
              {(q.options || []).map((_, i) => (
                <Button key={i} variant="outline" className="px-3 py-1.5" onClick={() => setKey(i)}>
                  Save {LET[i]} as answer
                </Button>
              ))}
            </div>
          )}
          {st === 'user' && <p className="text-xs text-emerald-700">Saved — this question is now scored with your answer.</p>}
          {item.ch.bookId !== 'seed' && (
            <a className="inline-block text-sm font-semibold text-brand-700 underline dark:text-brand-300" href={href(`lesson/${item.ch.id}`)}>
              Open the lesson: {item.ch.title}
            </a>
          )}
        </div>
      )}
    </div>
  )
}
