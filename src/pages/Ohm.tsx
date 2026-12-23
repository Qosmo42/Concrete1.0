import { useState } from 'react'
import { useI18n } from '../lib/i18n'
import { derived, solve, type Key, type System } from '../lib/ohm'

const num = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(',', '.')))
const fmt = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 1000) / 1000) : '—')

export default function Ohm() {
  const { t } = useI18n()
  const [sys, setSys] = useState<System>('single')
  const [f, setF] = useState({ U: '', I: '', P: '', Z: '' }); const [order, setOrder] = useState<Key[]>([]); const [cos, setCos] = useState('1'); const [kw, setKw] = useState(false)
  const three = sys !== 'single'

  // the two most recently edited fields are the inputs; the other two are computed
  const inputs = order.filter(k => f[k].trim() !== '').slice(-2)
  const edit = (k: Key, v: string) => { setF({ ...f, [k]: v }); setOrder([...order.filter(x => x !== k), ...(v.trim() === '' ? [] : [k])]) }
  const toNum = (k: Key) => { const n = num(f[k]); return n === undefined ? undefined : k === 'P' ? n * (kw ? 1000 : 1) : n }
  const known = Object.fromEntries(inputs.map(k => [k, toNum(k)])) as Partial<Record<Key, number>>
  const any = inputs.length > 0
  const hasNaN = Object.values(known).some(v => Number.isNaN(v))
  const c = num(cos) ?? NaN
  const res = hasNaN ? ({ ok: false, error: 'bad' } as const) : solve(sys, known, c)
  const d = res.ok ? derived(sys, res.v, c) : null
  const comp = (k: Key) => res.ok && res.computed.includes(k)
  const shown = (k: Key) => (comp(k) && res.ok ? fmt(k === 'P' && kw ? res.v.P / 1000 : res.v[k]) : f[k])

  const field = (k: Key, label: string, note?: string) => (
    <div key={k}>
      <label htmlFor={`o-${k}`}>{label}{comp(k) && <span className="ml-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] normal-case text-emerald-600 dark:text-emerald-400">{t.ohmComputed}</span>}</label>
      <div className="flex gap-2">
        <input id={`o-${k}`} inputMode="decimal" value={shown(k)} onChange={e => edit(k, e.target.value)}
          className={comp(k) ? '!border-emerald-500 !bg-emerald-500/10 font-bold' : ''} />
        {k === 'P' && <select aria-label="unit" className="!w-24 shrink-0" value={kw ? 'kW' : 'W'} onChange={e => { const v = e.target.value === 'kW'; if (f.P.trim() !== '' && !comp('P')) setF({ ...f, P: fmt(num(f.P)! * (kw ? 1 : 1) * (v === kw ? 1 : v ? 0.001 : 1000)) }); setKw(v) }}><option>W</option><option>kW</option></select>}
      </div>
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
    </div>
  )
  const Row = ({ l, v, u }: { l: string; v: string; u: string }) => <div className="flex justify-between border-b border-slate-100 py-1.5 text-sm dark:border-slate-800"><span className="text-slate-500">{l}</span><b className="tabular-nums">{v} {u}</b></div>
  const formulas = sys === 'single' ? ['U = R · I', 'P = U · I · cos φ'] : sys === 'delta' ? ['U_f = U,  I_f = I / √3', 'R_f = U_f / I_f = √3 · U / I', 'P = √3 · U · I · cos φ'] : ['U_f = U / √3,  I_f = I', 'R_f = U_f / I_f = U / (√3 · I)', 'P = √3 · U · I · cos φ = 3 · U_f · I_f · cos φ']

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div><label htmlFor="o-sys">{t.ohmSystem}</label>
          <select id="o-sys" value={sys} onChange={e => setSys(e.target.value as System)}><option value="single">{t.ohmSingle}</option><option value="delta">{t.ohmDelta}</option><option value="wye">{t.ohmWye}</option></select></div>
        <p className="text-sm text-slate-500">{t.ohmHint}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {field('U', t.ohmU, three ? t.ohmUnote3 : t.ohmUnote1)}
          {field('I', t.ohmI, three ? t.ohmInote3 : undefined)}
          {field('P', t.ohmP)}
          {field('Z', t.ohmZ, three ? t.ohmZnote3 : undefined)}
        </div>
        <div><label htmlFor="o-cos">{t.ohmCos}</label><input id="o-cos" inputMode="decimal" value={cos} onChange={e => setCos(e.target.value)} /></div>
        <button className="btn-ghost w-full" onClick={() => { setF({ U: '', I: '', P: '', Z: '' }); setOrder([]); setCos('1') }}>{t.ohmClear}</button>
        {any && !res.ok && <p role="alert" className="rounded-lg bg-amber-500/10 p-2 text-sm text-amber-700 dark:text-amber-400">{res.error === 'bad' ? t.ohmBad : t.ohmHint}</p>}
      </div>

      {res.ok && d && (
        <div className="card">
          <div className="h-sec">{t.ohmResult}</div>
          <Row l="U" v={fmt(res.v.U)} u="V" /><Row l="I" v={fmt(res.v.I)} u="A" />
          <Row l="P" v={fmt(res.v.P)} u="W" /><Row l="P" v={fmt(res.v.P / 1000)} u="kW" />
          <Row l={three ? 'R / Z (fază)' : 'R / Z'} v={fmt(res.v.Z)} u="Ω" />
          <Row l={t.ohmS} v={fmt(d.S)} u="VA" /><Row l={t.ohmQ} v={fmt(d.Q)} u="var" />
          {three && <><Row l={t.ohmUph} v={fmt(d.Uph)} u="V" /><Row l={t.ohmIph} v={fmt(d.Iph)} u="A" /></>}
          {sys === 'wye' && <Row l={t.ohmNeutral} v="0" u="A" />}
          {sys === 'delta' && <p className="mt-1 text-xs text-slate-500">{t.ohmNoNeutral}</p>}
        </div>)}

      <div className="card"><div className="h-sec">{t.ohmFormulas}</div>
        <ul className="space-y-1 font-mono text-sm">{formulas.map(x => <li key={x}>{x}</li>)}</ul>
        <p className="mt-2 text-xs text-slate-500">{t.ohmDisclaimer}</p></div>
    </div>
  )
}
