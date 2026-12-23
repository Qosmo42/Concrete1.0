import { useMemo, useState } from 'react'
import { Briefcase, ChevronDown, Clock3, Eye, EyeOff, Globe2, GraduationCap, Layers3, Moon, Pause, Plane, Play, Shield, Sun, TrendingUp, Users, Volume2, Wallet, Wind } from 'lucide-react'
import type { Listing } from '../services/listings'
import type { AirQualityHourly } from '../services/types'
import type { CitySafetyReport, SafetyBar } from '../services/safety'
import { US_STATE_INTEL, affordabilityForSalary, hourlyIndexForHour, themeForHour, type HeatmapKind, type USStateIntel } from '../data/usStateIntel'
import { formatMoney } from '../format'

export type CompareTarget = { label: string; intel: USStateIntel; lat?: number; lng?: number }

type Props = {
  variant: 'floating' | 'inline'
  stateIntel: USStateIntel
  areaLabel: string
  selectedListing: Listing | null
  salary: number
  onSalary: (value: number) => void
  activeHour: number
  onHour: (value: number) => void
  playing: boolean
  onTogglePlay: () => void
  autoTheme: boolean
  onAutoTheme: () => void
  heatmap: HeatmapKind
  onHeatmap: (kind: HeatmapKind) => void
  airHourly: AirQualityHourly | null
  airLoading: boolean
  safety: CitySafetyReport | null
  safetyLoading: boolean
  noiseCount: number
  compareTarget: CompareTarget | null
  compareAqi: number | null
  compareLoading: boolean
  onCompareSelect: (target: { kind: 'state'; state: USStateIntel } | { kind: 'city'; city: 'sf' | 'nyc' }) => void
  onClearCompare: () => void
  onFlyToB: () => void
  hidden?: boolean
  onHide?: () => void
}

const HEAT_OPTIONS: { key: HeatmapKind; label: string; short: string }[] = [
  { key: 'walkability', label: 'Walkability Heat', short: 'Walk' },
  { key: 'noise', label: 'Noise & Traffic Heat', short: 'Noise' },
  { key: 'safety', label: 'Safety Incident Heat', short: 'Safety' },
  { key: 'off', label: 'Off · clean 3D pins', short: 'Off' }
]

function timeLabel(hour: number) { return `${String(hour).padStart(2, '0')}:00` }

function RentTrendChart({ intel }: { intel: USStateIntel }) {
  const values = intel.rentTrend5Yr.map(point => point.oneBed)
  const min = Math.min(...values), max = Math.max(...values), range = Math.max(1, max - min)
  const points = values.map((value, index) => ({ x: 10 + index * 50, y: 64 - ((value - min) / range) * 48, value, year: intel.rentTrend5Yr[index].year }))
  const line = points.map(point => `${point.x},${point.y}`).join(' ')
  const area = `${points[0].x},70 ${line} ${points[points.length - 1].x},70`
  return <div>
    <svg viewBox="0 0 220 82" className="h-[88px] w-full overflow-visible" role="img" aria-label={`${intel.name} 5-year one-bedroom HUD rent trend, ${values[0]} to ${values[values.length - 1]} dollars`}>
      {[18, 42, 66].map(y => <line key={y} x1="4" y1={y} x2="214" y2={y} stroke="currentColor" strokeOpacity=".09" strokeWidth=".5" />)}
      <polygon points={area} fill="#10b981" fillOpacity=".11" />
      <polyline points={line} fill="none" stroke="#059669" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      {points.map(point => <g key={point.year}><circle cx={point.x} cy={point.y} r="3.2" fill="#fff" stroke="#059669" strokeWidth="1.8" /><text x={point.x} y="79" textAnchor="middle" fontSize="7.5" fill="currentColor" opacity=".65">{String(point.year).slice(2)}</text></g>)}
    </svg>
    <div className="mt-0.5 flex items-center justify-between text-[10px] font-semibold text-slate-500 tabular-nums"><span>2021 · {formatMoney(values[0], '$')}</span><span className="font-extrabold text-emerald-700">+{intel.rentTrendDeltaPct.toFixed(1)}% in 5 yrs</span><span>2025 · {formatMoney(values[values.length - 1], '$')}</span></div>
  </div>
}

function CostGauge({ intel }: { intel: USStateIntel }) {
  const min = 84, max = 124
  const position = Math.max(0, Math.min(100, ((intel.costOfLivingIndex - min) / (max - min)) * 100))
  const usPosition = ((100 - min) / (max - min)) * 100
  const delta = intel.costOfLivingIndex - 100
  return <div>
    <div className="flex items-baseline justify-between"><span className="text-[11px] font-bold text-slate-500">BEA cost of living</span><span className="text-[22px] font-black leading-none text-ink tabular-nums">{intel.costOfLivingIndex.toFixed(1)}<span className="ml-1.5 text-[10px] font-bold text-slate-500">US = 100</span></span></div>
    <div className="relative mt-3 h-2 rounded-full bg-slate-200">
      <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-emerald-400 to-amber-400" style={{ width: `${position}%` }} />
      <span className="absolute top-[-4px] h-4 w-[2px] rounded bg-slate-500" style={{ left: `${usPosition}%` }} title="U.S. average = 100" />
      <span className="absolute top-[-5px] h-[18px] w-[18px] -translate-x-1/2 rounded-full border-[3px] border-white bg-ink shadow" style={{ left: `${position}%` }} />
    </div>
    <div className="mt-1.5 flex justify-between text-[10px] font-semibold text-slate-500"><span>84</span><span className={delta <= 0 ? 'text-emerald-700' : 'text-amber-800'}>{delta <= 0 ? `${Math.abs(delta).toFixed(1)}% below` : `${delta.toFixed(1)}% above`} U.S. avg</span><span>124</span></div>
  </div>
}

function Donut({ intel }: { intel: USStateIntel }) {
  const r = 25, c = 2 * Math.PI * r, renter = Math.max(0, Math.min(100, intel.renterSharePct))
  return <div className="flex items-center gap-3.5 rounded-xl bg-slate-50/90 p-2.5 ring-1 ring-black/[0.04]">
    <div className="relative h-[68px] w-[68px] shrink-0">
      <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90" role="img" aria-label={`${renter.toFixed(1)} percent renters, ${(100 - renter).toFixed(1)} percent owners`}>
        <circle cx="32" cy="32" r={r} fill="none" stroke="#E2E8F0" strokeWidth="6.5" />
        <circle cx="32" cy="32" r={r} fill="none" stroke="#059669" strokeWidth="6.5" strokeLinecap="round" strokeDasharray={`${c * renter / 100} ${c}`} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-none">
        <span className="text-[14px] font-black tracking-tight text-ink tabular-nums">{renter.toFixed(0)}%</span>
        <span className="mt-0.5 text-[7.5px] font-extrabold uppercase tracking-[0.08em] text-slate-500">rent</span>
      </div>
    </div>
    <div className="min-w-0 flex-1 space-y-1.5 text-[11px] text-slate-600">
      <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 font-semibold"><i className="h-2 w-2 rounded-full bg-emerald-600"/>Renters</span><b className="tabular-nums text-ink">{renter.toFixed(1)}%</b></div>
      <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 font-semibold"><i className="h-2 w-2 rounded-full bg-slate-300"/>Owners</span><b className="tabular-nums text-ink">{(100 - renter).toFixed(1)}%</b></div>
    </div>
  </div>
}

function AirChart({ hourly, activeHour }: { hourly: AirQualityHourly | null; activeHour: number }) {
  if (!hourly) return <div className="mt-2 grid h-[94px] place-items-center rounded-xl bg-slate-50 text-[10px] font-semibold text-slate-500 ring-1 ring-black/[0.04]">Hourly Open-Meteo feed unavailable — no fake curve.</div>
  const index = hourlyIndexForHour(activeHour, hourly.time)
  const series = [
    { values: hourly.usAqi, color: '#059669', label: 'AQI' },
    { values: hourly.pm25, color: '#64748B', label: 'PM2.5' },
    { values: hourly.uvIndex, color: '#D97706', label: 'UV' },
    { values: hourly.temperatureC, color: '#2563EB', label: 'Temp' }
  ].filter(item => item.values.length > 0)
  const x = (i: number, length: number) => (i / Math.max(1, length - 1)) * 100
  const pathFor = (values: number[]) => {
    const max = Math.max(...values, 1), min = Math.min(...values, 0), range = Math.max(1, max - min)
    return values.map((value, i) => `${x(i, values.length).toFixed(2)},${(38 - ((value - min) / range) * 32).toFixed(2)}`).join(' ')
  }
  const active = Math.min(index, Math.max(0, hourly.time.length - 1))
  const activeX = x(active, hourly.time.length)
  const read = (values: number[]) => values[active] ?? values[0] ?? null
  const fmt = (value: number | null, unit = '') => value == null ? '—' : `${Math.round(value)}${unit}`
  return <div>
    <svg viewBox="0 0 100 44" preserveAspectRatio="none" className="h-[98px] w-full overflow-visible" role="img" aria-label="24-hour live Open-Meteo AQI, PM2.5, UV and temperature curves">
      {[6, 22, 38].map(y => <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="currentColor" strokeOpacity=".08" strokeWidth=".35" />)}
      <line x1={activeX} y1="0" x2={activeX} y2="40" stroke="#0F172A" strokeWidth=".7" strokeDasharray="1.6 1.2" strokeOpacity=".55" />
      {series.map((item, idx) => <polyline key={item.label} points={pathFor(item.values)} fill="none" stroke={item.color} strokeWidth={idx === 0 ? 1.7 : 1} strokeOpacity={idx === 0 ? 1 : .7} strokeLinecap="round" strokeLinejoin="round" />)}
      <circle cx={activeX} cy={38 - ((Math.max(0, read(hourly.usAqi) ?? 0) - Math.min(...hourly.usAqi, 0)) / Math.max(1, Math.max(...hourly.usAqi, 1) - Math.min(...hourly.usAqi, 0))) * 32} r="1.5" fill="#059669" stroke="#fff" strokeWidth=".7" />
    </svg>
    <div className="mt-1 flex items-center justify-between text-[9px] font-semibold text-slate-500"><span>00:00</span><span className="rounded-full bg-ink px-2 py-0.5 text-[9px] font-extrabold text-white tabular-nums">{timeLabel(activeHour)}</span><span>23:00</span></div>
    <div className="mt-2 grid grid-cols-4 gap-1 text-center">
      {[['AQI', fmt(read(hourly.usAqi)), '#059669'], ['PM2.5', fmt(read(hourly.pm25)), '#64748B'], ['UV', fmt(read(hourly.uvIndex)), '#D97706'], ['Temp', fmt(read(hourly.temperatureC), '°'), '#2563EB']].map(([label, value, color]) => <div key={label} className="rounded-lg bg-slate-50 px-1 py-1.5 ring-1 ring-black/[0.04]"><div className="text-[8px] font-extrabold uppercase tracking-wide text-slate-500">{label}</div><div className="mt-0.5 text-[12px] font-black tabular-nums" style={{ color }}>{value}</div></div>)}
    </div>
  </div>
}

function Bar({ item, max, total, color = '#475569' }: { item: SafetyBar; max: number; total?: number; color?: string }) {
  const pct = total && total > 0 ? Math.round((item.count / total) * 100) : null
  return <div><div className="flex items-baseline justify-between gap-2 text-[10.5px] font-semibold text-slate-700"><span className="truncate" title={item.label}>{item.label}</span><span className="shrink-0 tabular-nums"><b className="text-ink">{item.count.toLocaleString()}</b>{pct != null && <span className="ml-1 text-[9px] font-bold text-slate-400">{pct}%</span>}</span></div><svg viewBox="0 0 100 5" preserveAspectRatio="none" aria-hidden className="mt-1 h-[5px] w-full"><rect width="100" height="5" rx="2.5" fill="#E2E8F0"/><rect width={Math.max(3, item.count / Math.max(1, max) * 100)} height="5" rx="2.5" fill={color}/></svg></div>
}

function SafetyCard({ safety, loading }: { safety: CitySafetyReport | null; loading: boolean }) {
  if (loading && !safety) return <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-500"><Shield size={12} className="animate-pulse text-emerald-700"/>Checking official police open data…</div>
  if (!safety) return <div className="text-[10px] leading-snug text-slate-500">Official safety feed unavailable right now — no numbers are invented.</div>
  const cats = safety.categories.slice(0, 5)
  const bias = (safety.live ? safety.bias : Object.entries(safety.baseline?.biasCategories ?? {}).filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([label, count]) => ({ label, count }))).slice(0, 4)
  const biasTotal = safety.baseline?.reportedHateIncidents ?? bias.reduce((sum, item) => sum + item.count, 0)
  return <div className="space-y-3">
    <div className="flex items-center justify-between gap-2 text-[10.5px]"><span className="inline-flex min-w-0 items-center gap-1.5 truncate font-bold text-ink"><Shield size={12} className="shrink-0 text-emerald-700"/>{safety.sourceLabel}</span><a href={safety.sourceUrl} target="_blank" rel="noreferrer" className="shrink-0 text-[9.5px] font-bold text-emerald-700 underline">{safety.asOf}</a></div>
    {safety.baseline && <div className="grid grid-cols-3 gap-1.5 text-center">
      <div className="rounded-xl bg-slate-50 px-1.5 py-2 ring-1 ring-black/[0.04]"><div className="text-[8.5px] font-extrabold uppercase tracking-wide text-slate-500">Violent</div><div className="mt-0.5 text-[14px] font-black text-ink tabular-nums">{safety.baseline.violentPer100k}</div><div className="text-[8px] font-semibold text-slate-400">per 100k</div></div>
      <div className="rounded-xl bg-slate-50 px-1.5 py-2 ring-1 ring-black/[0.04]"><div className="text-[8.5px] font-extrabold uppercase tracking-wide text-slate-500">Property</div><div className="mt-0.5 text-[14px] font-black text-ink tabular-nums">{safety.baseline.propertyPer100k.toLocaleString()}</div><div className="text-[8px] font-semibold text-slate-400">per 100k</div></div>
      <div className="rounded-xl bg-rose-50/70 px-1.5 py-2 ring-1 ring-rose-200/60"><div className="text-[8.5px] font-extrabold uppercase tracking-wide text-rose-700">Hate</div><div className="mt-0.5 text-[14px] font-black text-rose-800 tabular-nums">{safety.baseline.reportedHateIncidents.toLocaleString()}</div><div className="text-[8px] font-semibold text-rose-600/80">reported</div></div>
    </div>}
    {safety.live && cats.length > 0 && <div className="rounded-xl bg-slate-50/70 p-2.5 ring-1 ring-black/[0.04]"><div className="mb-2 text-[9px] font-extrabold uppercase tracking-[0.08em] text-slate-500">Nearby reported incidents</div><div className="space-y-2">{cats.map(item => <Bar key={item.label} item={item} max={Math.max(1, ...cats.map(cat => cat.count))} />)}</div></div>}
    {bias.length > 0 && <div className="rounded-xl bg-slate-50/70 p-2.5 ring-1 ring-black/[0.04]"><div className="mb-2 text-[9px] font-extrabold uppercase tracking-[0.08em] text-slate-500">{safety.live ? `Reported bias motivations${safety.borough ? ` · ${safety.borough}` : ''}` : 'Hate-crime bias breakdown'}</div><div className="space-y-2">{bias.map(item => <Bar key={item.label} item={item} max={Math.max(1, ...bias.map(cat => cat.count))} total={biasTotal} color="#E11D48" />)}</div></div>}
    <div className="text-[8.5px] leading-snug text-slate-500">Official reported records only · FBI UCR/Hate Crime 2024 · <a className="underline" href="https://cde.ucr.cjis.gov/" target="_blank" rel="noreferrer">cde.ucr.cjis.gov</a></div>
  </div>
}

function CompareCard({ stateIntel, areaLabel, compareTarget, aqiA, compareAqi, compareLoading, onCompareSelect, onClearCompare, onFlyToB }: {
  stateIntel: USStateIntel; areaLabel: string; compareTarget: CompareTarget | null; aqiA: number | null; compareAqi: number | null; compareLoading: boolean
  onCompareSelect: Props['onCompareSelect']; onClearCompare: () => void; onFlyToB: () => void
}) {
  const [open, setOpen] = useState(false)
  const choose = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const code = event.target.value
    if (!code) return
    const state = US_STATE_INTEL_FOR_SELECT.find(item => item.code === code)
    if (state) { onCompareSelect({ kind: 'state', state }); setOpen(false) }
  }
  const b = compareTarget
  return <div className="border-t border-slate-200/80 pt-3">
    <div className="flex items-center justify-between gap-2"><div><div className="text-[11px] font-extrabold text-ink">Compare with another U.S. place</div><div className="text-[9px] text-slate-500">Cost · rent trend · live AQI · FBI safety</div></div><button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} className="inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-slate-800">Compare With…<ChevronDown size={11}/></button></div>
    {open && <div className="mt-2 rounded-xl bg-slate-50 p-2 ring-1 ring-black/[0.05]"><div className="flex gap-1.5"><button type="button" onClick={() => { onCompareSelect({ kind: 'city', city: 'sf' }); setOpen(false) }} className="rounded-full bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 ring-1 ring-black/[0.06] hover:bg-emerald-50">San Francisco</button><button type="button" onClick={() => { onCompareSelect({ kind: 'city', city: 'nyc' }); setOpen(false) }} className="rounded-full bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700 ring-1 ring-black/[0.06] hover:bg-emerald-50">New York City</button></div><select aria-label="Compare with a U.S. state" defaultValue="" onChange={choose} className="mt-2 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-bold text-ink outline-none"><option value="" disabled>Pick any U.S. state or DC…</option>{US_STATE_INTEL_FOR_SELECT.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</select></div>}
    {b && <div className="mt-2.5 rounded-xl bg-white p-2.5 ring-1 ring-black/[0.05]">
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="truncate text-[11px] font-extrabold text-ink">{areaLabel.split(/[·,/]/)[0].trim()} <span className="text-slate-400">vs</span> {b.label}</div><div className="text-[9px] text-slate-500">Head-to-head delta card</div></div><button type="button" onClick={onClearCompare} aria-label="Clear comparison" className="text-[10px] font-bold text-slate-500 hover:text-ink">Clear</button></div>
      <div className="mt-2 grid grid-cols-2 gap-1.5 text-[10px] tabular-nums">
        <div className="rounded-lg bg-slate-50 p-2"><div className="text-[8px] font-bold uppercase tracking-wide text-slate-500">Cost of living</div><div className="mt-0.5 font-black text-ink">{b.intel.costOfLivingIndex - stateIntel.costOfLivingIndex >= 0 ? '+' : ''}{(b.intel.costOfLivingIndex - stateIntel.costOfLivingIndex).toFixed(1)} pts</div></div>
        <div className="rounded-lg bg-slate-50 p-2"><div className="text-[8px] font-bold uppercase tracking-wide text-slate-500">5-yr rent</div><div className="mt-0.5 font-black text-ink">{b.intel.rentTrendDeltaPct >= stateIntel.rentTrendDeltaPct ? '+' : ''}{(b.intel.rentTrendDeltaPct - stateIntel.rentTrendDeltaPct).toFixed(1)} pts</div></div>
        <div className="rounded-lg bg-slate-50 p-2"><div className="text-[8px] font-bold uppercase tracking-wide text-slate-500">1BR rent savings</div><div className="mt-0.5 font-black text-emerald-700">{formatMoney(stateIntel.hudRents.oneBed - b.intel.hudRents.oneBed, '$')}/mo</div></div>
        <div className="rounded-lg bg-slate-50 p-2"><div className="text-[8px] font-bold uppercase tracking-wide text-slate-500">Live AQI</div><div className="mt-0.5 font-black text-ink">{aqiA != null ? aqiA : '—'} <span className="text-slate-400">vs</span> {compareLoading ? '…' : compareAqi ?? '—'}</div></div>
        <div className="col-span-2 rounded-lg bg-slate-50 p-2"><div className="text-[8px] font-bold uppercase tracking-wide text-slate-500">Safety · FBI violent /100k</div><div className="mt-0.5 font-black text-ink">{safetyBaseline(stateIntel.code)?.violentPer100k ?? '—'} <span className="text-slate-400">vs</span> {safetyBaseline(b.intel.code)?.violentPer100k ?? '—'}</div></div>
      </div>
      <button type="button" onClick={onFlyToB} className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 py-2 text-[10.5px] font-bold text-white hover:bg-emerald-800"><Plane size={12}/>Fly to B ✈</button>
    </div>}
  </div>
}

// Imported lazily below to keep the compare select independent from the mutable compare state.
import { FBI_STATE_SAFETY } from '../data/fbiStateSafety'
const US_STATE_INTEL_FOR_SELECT = US_STATE_INTEL
function safetyBaseline(code: string) { return FBI_STATE_SAFETY.find(row => row.code === code) }

export default function SpatialHud(props: Props) {
  const { variant, stateIntel, areaLabel, selectedListing, salary, onSalary, activeHour, onHour, playing, onTogglePlay, autoTheme, onAutoTheme, heatmap, onHeatmap, airHourly, airLoading, safety, safetyLoading, noiseCount, compareTarget, compareAqi, compareLoading, onCompareSelect, onClearCompare, onFlyToB, hidden, onHide } = props
  const [activeTab, setActiveTab] = useState<'cost' | 'people' | 'air' | 'safety'>('cost')
  const afford = affordabilityForSalary(salary, stateIntel.hudRents.oneBed)
  const selectedRent = selectedListing?.monthlyPrice ?? stateIntel.hudRents.oneBed
  const selectedAfford = affordabilityForSalary(salary, selectedRent)
  const hourTone = themeForHour(activeHour) === 'night' ? 'night' : 'day'
  const activeAqi = airHourly?.usAqi[hourlyIndexForHour(activeHour, airHourly.time)] ?? null

  const heatBar = <div className="flex flex-wrap items-center gap-1">
    <span className="inline-flex items-center gap-1 px-2 text-[10px] font-extrabold uppercase tracking-[0.08em] text-slate-500"><Layers3 size={12} className="text-emerald-700"/>Heat</span>
    {HEAT_OPTIONS.map(item => <button type="button" key={item.key} onClick={() => onHeatmap(item.key)} aria-pressed={heatmap === item.key} title={`${item.label} WebGL heatmap`} className={`rounded-full px-2.5 py-1.5 text-[10px] font-bold transition ${heatmap === item.key ? 'bg-ink text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-ink'}`}>{item.short}</button>)}
  </div>

  const scrubber = <div className="ceramic mx-auto flex items-center gap-2 rounded-full px-2.5 py-1.5" title="Scrub across 24 hours to see how live AQI, temperature, and street activity change through the day">
    <span className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-slate-500">24h Air</span>
    <button type="button" onClick={onTogglePlay} aria-label={playing ? 'Pause 24-hour air & activity preview' : 'Play 24-hour air & activity preview'} className="grid h-8 w-8 place-items-center rounded-full bg-ink text-white hover:bg-slate-800">{playing ? <Pause size={13}/> : <Play size={13}/>}</button>
    <label htmlFor={`day-scrubber-${variant}`} className="sr-only">24-hour preview hour</label>
    <input id={`day-scrubber-${variant}`} type="range" min={6} max={23} step={1} value={activeHour} onChange={event => onHour(Number(event.target.value))} className="h-2 w-32 accent-emerald-600" aria-valuetext={timeLabel(activeHour)}/>
    <span className="w-11 text-center text-[11px] font-black text-ink tabular-nums">{timeLabel(activeHour)}</span>
  </div>

  const costCard = <section className="ceramic-card rounded-[18px] p-3.5">
    <div className="flex items-center justify-between"><div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.1em] text-emerald-700"><TrendingUp size={13}/>Cost of living &amp; 5-yr rent</div><span className="rounded-full bg-slate-100 px-2 py-1 text-[9px] font-bold text-slate-500">BEA · HUD</span></div>
    <div className="mt-1 text-[16px] font-extrabold tracking-[-0.025em] text-ink">{stateIntel.name}</div>
    <div className="mt-2"><RentTrendChart intel={stateIntel}/></div>
    <div className="mt-3 border-t border-slate-200/80 pt-3"><CostGauge intel={stateIntel}/></div>
    <div className="mt-3 border-t border-slate-200/80 pt-3">
      <div className="flex items-center justify-between gap-2"><label htmlFor={`salary-${variant}`} className="flex items-center gap-1.5 text-[11px] font-extrabold text-ink"><Wallet size={13} className="text-emerald-700"/>Your annual salary</label><span className="text-[13px] font-black text-ink tabular-nums">{formatMoney(salary, '$')}</span></div>
      <input id={`salary-${variant}`} type="range" min={40000} max={250000} step={5000} value={salary} onChange={event => onSalary(Number(event.target.value))} className="mt-2 h-2 w-full accent-emerald-600" aria-valuetext={formatMoney(salary, '$')}/>
      <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-white p-2.5 ring-1 ring-black/[0.05]">
        <div><div className="text-[9px] font-bold uppercase tracking-wide text-slate-500">30% rent rule · FY27 1BR {formatMoney(stateIntel.hudRents.oneBed, '$')}</div><div className={`mt-0.5 text-[15px] font-black ${afford.status === 'comfortable' ? 'text-emerald-700' : afford.status === 'stretched' ? 'text-amber-800' : 'text-rose-700'}`}>{afford.label}</div><div className="text-[9px] text-slate-500">Budget {formatMoney(afford.affordableRent, '$')}/mo · rent uses {afford.rentToIncomePct.toFixed(0)}% of income</div></div>
        <div className="text-right text-[9px] text-slate-500 tabular-nums"><div>Selected home</div><div className="font-bold text-ink">{formatMoney(selectedRent, '$')}</div><div className={selectedAfford.status === 'comfortable' ? 'text-emerald-700' : selectedAfford.status === 'stretched' ? 'text-amber-800' : 'text-rose-700'}>{selectedAfford.label}</div></div>
      </div>
    </div>
  </section>

  const whoCard = <section className="ceramic-card space-y-3 rounded-[18px] p-3.5">
    <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.1em] text-emerald-700"><Users size={13}/>Who lives here</div><span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-bold text-slate-500">ACS 2023</span></div>
    <Donut intel={stateIntel}/>
    <div className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2.5 ring-1 ring-black/[0.05]">
      <div className="text-[10px] font-bold text-slate-500">Median household income</div>
      <div className="text-right"><span className="text-[15px] font-black text-ink tabular-nums">{formatMoney(stateIntel.medianHouseholdIncome, '$')}</span><span className="ml-1 text-[9.5px] font-semibold text-slate-400">/ yr</span></div>
    </div>
    <div className="grid grid-cols-3 gap-1.5 text-center">
      <div className="rounded-xl bg-white p-2 ring-1 ring-black/[0.04]"><Clock3 size={12} className="mx-auto text-slate-500"/><div className="mt-1 text-[13.5px] font-black text-ink tabular-nums">{stateIntel.medianAge.toFixed(1)}</div><div className="text-[8.5px] font-bold text-slate-500">Median age</div></div>
      <div className="rounded-xl bg-white p-2 ring-1 ring-black/[0.04]"><GraduationCap size={12} className="mx-auto text-slate-500"/><div className="mt-1 text-[13.5px] font-black text-ink tabular-nums">{stateIntel.collegeGradPct.toFixed(1)}%</div><div className="text-[8.5px] font-bold text-slate-500">College</div></div>
      <div className="rounded-xl bg-white p-2 ring-1 ring-black/[0.04]"><Globe2 size={12} className="mx-auto text-slate-500"/><div className="mt-1 text-[13.5px] font-black text-ink tabular-nums">{stateIntel.foreignBornPct.toFixed(1)}%</div><div className="text-[8.5px] font-bold text-slate-500">Foreign-born</div></div>
    </div>
    <div className="rounded-xl bg-slate-50/70 p-2.5 ring-1 ring-black/[0.04]">
      <div className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.08em] text-slate-500"><Briefcase size={11}/>Top 3 industries · BEA 2024</div>
      <ol className="mt-2 space-y-1.5">
        {stateIntel.topIndustries.map((item, idx) => <li key={item} className="flex items-center gap-2 text-[10.5px] font-semibold text-ink"><span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-emerald-100 text-[9px] font-black text-emerald-800">{idx + 1}</span><span className="truncate" title={item}>{item}</span></li>)}
      </ol>
    </div>
    <CompareCard stateIntel={stateIntel} areaLabel={areaLabel} compareTarget={compareTarget} aqiA={airHourly?.usAqi[hourlyIndexForHour(activeHour, airHourly.time)] ?? null} compareAqi={compareAqi} compareLoading={compareLoading} onCompareSelect={onCompareSelect} onClearCompare={onClearCompare} onFlyToB={onFlyToB}/>
  </section>

  const airCard = <section className="ceramic-card rounded-[18px] p-3.5"><div className="flex items-center justify-between"><div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.1em] text-emerald-700"><Wind size={13}/>24h live air &amp; noise</div><span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-bold text-slate-500">Open-Meteo</span></div>{airLoading && !airHourly ? <div className="mt-2 grid h-[94px] place-items-center rounded-xl bg-slate-50 text-[10px] font-semibold text-slate-500 ring-1 ring-black/[0.04]">Loading hourly live air…</div> : <AirChart hourly={airHourly} activeHour={activeHour}/>}<div className="mt-2 flex items-center justify-between border-t border-slate-200/80 pt-2 text-[10px] font-semibold text-slate-600"><span className="inline-flex items-center gap-1.5"><Volume2 size={12} className="text-rose-600"/>250m noise sources</span><b className="tabular-nums text-ink">{noiseCount}</b></div></section>
  const safetyCard = <section className="ceramic-card rounded-[18px] p-3.5"><div className="flex items-center justify-between gap-2"><div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.1em] text-emerald-700"><Shield size={13}/>Safety &amp; hate-crime</div><span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-bold text-slate-500">Official data</span></div><div className="mt-2.5"><SafetyCard safety={safety} loading={safetyLoading}/></div></section>

  if (variant === 'floating' && hidden) return <div className="pointer-events-auto absolute right-4 top-[72px] z-40 hidden min-[1180px]:block"><button type="button" onClick={onHide} className="ceramic inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[11px] font-bold text-slate-700"><Eye size={13}/>Show HUD</button></div>

  const hudTabs: { key: 'cost' | 'people' | 'air' | 'safety'; label: string }[] = [
    { key: 'cost', label: 'Cost' },
    { key: 'people', label: 'People' },
    { key: 'air', label: 'Air' },
    { key: 'safety', label: 'Safety' }
  ]

  if (variant === 'floating') return <>
    {/* Ultra-slim bottom-center control bar so the entire middle 3D map stays 100% unobstructed */}
    <aside aria-label="24-hour time scrubber and heatmap bar" className="pointer-events-auto absolute bottom-4 left-[372px] right-[352px] z-30 hidden justify-center min-[1180px]:flex">
      <div className="ceramic flex max-w-full flex-wrap items-center justify-center gap-2 rounded-full px-3 py-1.5">
        <div className="flex items-center gap-1.5" title="Scrub across 24 hours to see how live AQI, temperature, and street activity change through the day">
          <span className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-slate-500">24h Air</span>
          <button type="button" onClick={onTogglePlay} aria-label={playing ? 'Pause 24-hour air & activity preview' : 'Play 24-hour air & activity preview'} className="grid h-7 w-7 place-items-center rounded-full bg-ink text-white hover:bg-slate-800">{playing ? <Pause size={12}/> : <Play size={12}/>}</button>
          <label htmlFor={`day-scrubber-${variant}`} className="sr-only">24-hour preview hour</label>
          <input id={`day-scrubber-${variant}`} type="range" min={6} max={23} step={1} value={activeHour} onChange={event => onHour(Number(event.target.value))} className="h-1.5 w-24 accent-emerald-600" aria-valuetext={timeLabel(activeHour)}/>
          <span className="w-11 text-center text-[11px] font-black text-ink tabular-nums">{timeLabel(activeHour)}</span>
        </div>
        <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" aria-hidden />
        {heatBar}
        <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" aria-hidden />
        <button type="button" onClick={onHide} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-100 hover:text-ink"><EyeOff size={12}/>Hide</button>
      </div>
    </aside>

    {/* Compact single-card Right HUD Rail — leaves center 55-60% of the 3D map wide open */}
    <aside aria-label="Spatial street intelligence HUD" className="pointer-events-auto absolute top-[72px] right-4 z-30 hidden max-h-[calc(100vh-156px)] w-[332px] flex-col gap-2.5 overflow-y-auto pr-0.5 min-[1180px]:flex">
      <div className="ceramic grid grid-cols-4 gap-1 rounded-2xl p-1" role="tablist" aria-label="Spatial HUD panels">
        {hudTabs.map(tab => (
          <button key={tab.key} type="button" role="tab" aria-selected={activeTab === tab.key} onClick={() => setActiveTab(tab.key)} className={`rounded-xl py-1.5 text-[11px] font-extrabold transition ${activeTab === tab.key ? 'bg-ink text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-ink'}`}>
            {tab.label}
          </button>
        ))}
      </div>
      {activeTab === 'cost' && costCard}
      {activeTab === 'people' && whoCard}
      {activeTab === 'air' && airCard}
      {activeTab === 'safety' && safetyCard}
      <div className="ceramic flex items-center justify-between gap-2 rounded-2xl px-3 py-2 text-[10px] font-bold text-slate-600 tabular-nums">
        <span>1BR <b className="text-ink">{formatMoney(stateIntel.hudRents.oneBed, '$')}</b></span>
        <span>AQI <b className="text-emerald-700">{activeAqi != null ? Math.round(activeAqi) : '—'}</b></span>
        <span>Renters <b className="text-ink">{stateIntel.renterSharePct.toFixed(0)}%</b></span>
      </div>
    </aside>
  </>

  return <aside aria-label="Spatial street intelligence HUD" className="space-y-3">
    <div className="ceramic-card rounded-[18px] p-3">{heatBar}</div>
    <div className="grid gap-3">{costCard}{whoCard}{airCard}{safetyCard}</div>
    <div className="flex justify-center">{scrubber}</div>
  </aside>
}
