import type { Currency } from './appTypes'
const codes: Record<Currency, { code: string; locale: string }> = { '₹': { code: 'INR', locale: 'en-IN' }, '$': { code: 'USD', locale: 'en-US' }, '£': { code: 'GBP', locale: 'en-GB' }, '€': { code: 'EUR', locale: 'en-IE' } }
export function formatMoney(value: number, currency: Currency) {
  try { return new Intl.NumberFormat(codes[currency].locale, { style: 'currency', currency: codes[currency].code, maximumFractionDigits: 0 }).format(value) }
  catch { return `${currency}${Math.round(value).toLocaleString()}` }
}
export function shortLabel(label: string, max = 48) {
  const first = label.split(',')[0]?.trim() || label
  return first.length > max ? `${first.slice(0, max - 1)}…` : first
}
export function minutes(seconds: number) { return Math.round(seconds / 60) }
export function aqiTone(aqi: number | null | undefined) { return aqi == null ? 'slate' : aqi <= 50 ? 'emerald' : aqi <= 100 ? 'amber' : 'crimson' }
export const toneClass = {
  emerald: { text: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200', solid: 'bg-emerald-600', soft: 'bg-emerald-100 text-emerald-800', bar: 'bg-emerald-500' },
  amber: { text: 'text-amber-800', bg: 'bg-amber-50', border: 'border-amber-200', solid: 'bg-amber-500', soft: 'bg-amber-100 text-amber-800', bar: 'bg-amber-500' },
  crimson: { text: 'text-rose-700', bg: 'bg-rose-50', border: 'border-rose-200', solid: 'bg-rose-600', soft: 'bg-rose-100 text-rose-800', bar: 'bg-rose-500' },
  slate: { text: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200', solid: 'bg-slate-500', soft: 'bg-slate-100 text-slate-700', bar: 'bg-slate-400' }
} as const
