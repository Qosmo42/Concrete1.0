import { useMemo, useState } from 'react'
import type { TableBlock } from '../lib/types'
import { cx } from './ui'

const num = (s: string) => {
  const m = s.replace(/,/g, '').match(/^-?\d+(\.\d+)?/)
  return m ? parseFloat(m[0]) : null
}

export function TableView({ t, compact }: { t: TableBlock; compact?: boolean }) {
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null)
  const [q, setQ] = useState('')
  const rows = useMemo(() => {
    let r = t.rows
    if (q.trim()) {
      const s = q.toLowerCase()
      r = r.filter((row) => row.some((c) => c.toLowerCase().includes(s)))
    }
    if (sort) {
      r = [...r].sort((a, b) => {
        const x = a[sort.col] || ''
        const y = b[sort.col] || ''
        const nx = num(x)
        const ny = num(y)
        if (nx != null && ny != null) return (nx - ny) * sort.dir
        return x.localeCompare(y, undefined, { numeric: true }) * sort.dir
      })
    }
    return r
  }, [t.rows, q, sort])

  return (
    <div className="w-full">
      {!compact && t.rows.length > 6 && (
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter rows…"
          className="mb-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
        />
      )}
      <div className={cx('overflow-auto rounded-xl ring-1 ring-slate-200 dark:ring-slate-700', compact ? 'max-h-72' : 'max-h-[60vh]')}>
        <table className="min-w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10">
            <tr>
              {t.columns.map((c, i) => (
                <th
                  key={i}
                  onClick={() => setSort((s) => (s?.col === i ? { col: i, dir: s.dir === 1 ? -1 : 1 } : { col: i, dir: 1 }))}
                  className="cursor-pointer select-none whitespace-nowrap bg-brand-700 px-3 py-2 text-left font-semibold text-white first:rounded-tl-xl last:rounded-tr-xl"
                  title="Sort"
                >
                  <span className="font-tamil">{c || `Col ${i + 1}`}</span>
                  <span className="ml-1 text-white/70">{sort?.col === i ? (sort.dir === 1 ? '▲' : '▼') : '↕'}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => (
              <tr key={ri} className="odd:bg-white even:bg-brand-50/50 dark:odd:bg-slate-900 dark:even:bg-slate-800/60">
                {t.columns.map((_, ci) => (
                  <td key={ci} className="border-t border-slate-100 px-3 py-2 align-top dark:border-slate-800">
                    <span className="font-tamil">{row[ci] || ''}</span>
                  </td>
                ))}
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td className="px-3 py-4 text-slate-500" colSpan={t.columns.length}>
                  No rows match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
