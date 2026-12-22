import { useState } from 'react'
import type { Block, Settings } from '../lib/types'
import { TableView } from './TableView'
import { Tex } from './Formula'
import { Pill, Txt, cx } from './ui'

export function BlockView({ b, settings, compact }: { b: Block; settings: Settings; compact?: boolean }) {
  switch (b.type) {
    case 'concept':
      return (
        <div>
          {b.heading && <p className="mb-2 text-xs font-bold uppercase tracking-wide text-brand-700 dark:text-brand-300"><Txt>{b.heading}</Txt></p>}
          <p className={cx('whitespace-pre-line text-[15.5px] leading-relaxed text-slate-800 dark:text-slate-100', compact && 'line-clamp-6')}>
            <Txt>{b.text}</Txt>
          </p>
        </div>
      )
    case 'box':
      return (
        <div className="rounded-2xl border-l-4 border-amber-400 bg-amber-50 p-4 dark:bg-amber-950/40">
          <p className="mb-1 flex items-center gap-2 text-sm font-bold text-amber-800 dark:text-amber-200">
            <span>{b.kind === 'author' ? '✍️' : '💡'}</span>
            <Txt>{b.heading || (b.kind === 'author' ? 'நூல் வெளி' : 'Do you know?')}</Txt>
          </p>
          <p className="text-[15px] leading-relaxed text-amber-950 dark:text-amber-50"><Txt>{b.text}</Txt></p>
        </div>
      )
    case 'table':
      return (
        <div>
          {b.heading && <p className="mb-2 text-sm font-bold"><Txt>{b.heading}</Txt></p>}
          <TableView t={b} compact={compact} />
        </div>
      )
    case 'glossary':
      return <Glossary b={b} settings={settings} compact={compact} />
    case 'timeline':
      return (
        <ol className={cx('relative ml-3 border-l-2 border-brand-200 dark:border-brand-800', compact && 'max-h-80 overflow-auto')}>
          {b.events.map((e, i) => (
            <li key={i} className="mb-4 ml-5">
              <span className="absolute -left-[9px] mt-1 h-4 w-4 rounded-full border-2 border-white bg-brand-600 dark:border-slate-900" />
              <p className="text-sm font-extrabold text-brand-700 dark:text-brand-300">{e.label}</p>
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200"><Txt>{e.text}</Txt></p>
            </li>
          ))}
        </ol>
      )
    case 'formula':
      return (
        <div>
          <p className="mb-3 text-sm font-bold text-brand-800 dark:text-brand-200">{b.heading}</p>
          <div className="space-y-3">
            {b.items.map((it, i) => (
              <div key={i} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                <p className="mb-1 text-xs font-semibold text-slate-500">{it.name}</p>
                <div className="overflow-x-auto text-base"><Tex tex={it.tex} block /></div>
                {it.note && <p className="mt-1 text-xs text-slate-500">{it.note}</p>}
              </div>
            ))}
          </div>
        </div>
      )
  }
}

function Glossary({ b, settings, compact }: { b: Extract<Block, { type: 'glossary' }>; settings: Settings; compact?: boolean }) {
  const [flip, setFlip] = useState<number | null>(null)
  const mode = settings.uiLang
  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <Pill tone="sky">{b.pairs.length} terms</Pill>
        <span className="text-xs text-slate-500">Tap a term to flip</span>
      </div>
      <div className={cx('grid gap-2 sm:grid-cols-2', compact && 'max-h-80 overflow-auto')}>
        {b.pairs.map((p, i) => {
          const showTa = mode === 'ta' ? flip !== i : mode === 'en' ? flip === i : true
          const showEn = mode === 'en' ? flip !== i : mode === 'ta' ? flip === i : true
          return (
            <button key={i} onClick={() => setFlip(flip === i ? null : i)} className="rounded-xl bg-sky-50 p-3 text-left ring-1 ring-sky-100 transition hover:ring-sky-300 dark:bg-sky-950/40 dark:ring-sky-900">
              {showEn && <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{p.en}</p>}
              {showTa && p.ta && <p className="font-tamil text-sm text-sky-900 dark:text-sky-200">{p.ta}</p>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
