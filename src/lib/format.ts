import { brand } from '@/brand/brand'

const money = new Intl.NumberFormat(brand.locale, {
  style: 'currency',
  currency: brand.currency,
  maximumFractionDigits: 0,
})

export const formatMoney = (value: number) => money.format(Math.round(value))

export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat(brand.locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  )

export const uid = (prefix = '') =>
  prefix +
  (crypto.randomUUID?.().replace(/-/g, '').slice(0, 10) ??
    Math.random().toString(36).slice(2, 12))

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
