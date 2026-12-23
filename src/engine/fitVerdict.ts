import type { LivabilityResult, Weights } from './livability'
import type { AirQuality } from '../services/types'
import { affordabilityForSalary } from '../data/usStateIntel'
import { formatMoney } from '../format'

export type FitVerdictTone = 'emerald' | 'amber' | 'crimson'

export type FitVerdict = {
  tone: FitVerdictTone
  badge: string
  headline: string
  summary: string
  reasons: { kind: 'pro' | 'con'; text: string }[]
}

const PRIORITY_NAMES: Record<keyof Weights, string> = {
  quietSleep: 'Quiet Sleep',
  walkability: 'Walkability',
  cleanAir: 'Clean Air',
  dining: 'Cafés & Dining'
}

const COMPONENT_TO_KEY: Record<string, keyof Weights> = {
  'Quiet sleep': 'quietSleep',
  Walkability: 'walkability',
  'Clean air': 'cleanAir',
  'Dining & cafés': 'dining'
}

export function buildFitVerdict(args: {
  areaName: string
  result: LivabilityResult | null
  weights: Weights
  air: AirQuality | null
  noiseCount: number
  monthlyRent: number | null
  salary: number
  budgetInput: string
}): FitVerdict | null {
  const { areaName, result, weights, air, noiseCount, monthlyRent, salary, budgetInput } = args
  if (!result) return null

  const activeKeys = (Object.keys(weights) as (keyof Weights)[]).filter(k => weights[k] >= 6)
  const chosenLabels = activeKeys.map(k => PRIORITY_NAMES[k])
  const prioritizedComponents = result.components.filter(c => {
    const key = COMPONENT_TO_KEY[c.label]
    return key ? weights[key] >= 6 : false
  })

  const wins = prioritizedComponents.filter(c => c.score >= 70)
  const misses = prioritizedComponents.filter(c => c.score < 50)
  const reasons: { kind: 'pro' | 'con'; text: string }[] = []

  for (const w of wins.slice(0, 2)) {
    reasons.push({ kind: 'pro', text: `${w.label} scores ${w.score}/100 (${w.citation}).` })
  }
  for (const m of misses.slice(0, 2)) {
    reasons.push({ kind: 'con', text: `${m.label} lags at ${m.score}/100 (${m.citation}).` })
  }

  const parsedBudget = budgetInput ? Number(budgetInput) : null
  let budgetMiss = false
  if (monthlyRent != null) {
    if (parsedBudget && parsedBudget > 0) {
      if (monthlyRent <= parsedBudget) {
        reasons.push({ kind: 'pro', text: `At ${formatMoney(monthlyRent, '$')}/mo, it fits inside your ${formatMoney(parsedBudget, '$')}/mo budget.` })
      } else {
        budgetMiss = true
        reasons.push({ kind: 'con', text: `At ${formatMoney(monthlyRent, '$')}/mo, it runs ${formatMoney(monthlyRent - parsedBudget, '$')}/mo over your budget.` })
      }
    } else if (salary > 0) {
      const aff = affordabilityForSalary(salary, monthlyRent)
      if (aff.status === 'comfortable') {
        reasons.push({ kind: 'pro', text: `${formatMoney(monthlyRent, '$')}/mo is comfortable on a ${formatMoney(salary, '$')} salary (${aff.rentToIncomePct.toFixed(0)}% of income).` })
      } else if (aff.status === 'burdened') {
        budgetMiss = true
        reasons.push({ kind: 'con', text: `${formatMoney(monthlyRent, '$')}/mo takes ${aff.rentToIncomePct.toFixed(0)}% of a ${formatMoney(salary, '$')} salary (above the 30% rule).` })
      }
    }
  }

  if (reasons.length === 0) {
    if (air) reasons.push({ kind: air.aqi <= 75 ? 'pro' : 'con', text: `Live US AQI is ${air.aqi} with ${noiseCount} mapped noise source${noiseCount === 1 ? '' : 's'} within 250m.` })
  }

  const shortPlace = areaName.split(/[·,/]/)[0].trim() || 'This area'
  const filterPhrase = chosenLabels.length
    ? `based on your focus on ${chosenLabels.slice(0, 3).join(', ')}`
    : 'based on balanced street priorities'

  if (result.score >= 72 && misses.length === 0 && !budgetMiss) {
    return {
      tone: 'emerald',
      badge: 'Strong Fit',
      headline: `Yes — ${shortPlace} fits your priorities well.`,
      summary: `${shortPlace} scores ${result.score}/100 ${filterPhrase}, with no major red flags on the factors you picked.`,
      reasons: reasons.slice(0, 3)
    }
  }

  if (result.score < 52 || misses.length >= 2 || (misses.length >= 1 && budgetMiss)) {
    return {
      tone: 'crimson',
      badge: 'Weak Fit',
      headline: `Probably not the right match for you.`,
      summary: `${shortPlace} scores ${result.score}/100 ${filterPhrase}. It misses on key priorities you selected — compare nearby pockets before committing.`,
      reasons: reasons.slice(0, 3)
    }
  }

  return {
    tone: 'amber',
    badge: 'Mixed Fit',
    headline: `${shortPlace} could work — with trade-offs.`,
    summary: `${shortPlace} scores ${result.score}/100 ${filterPhrase}. It delivers on some of your filters, but inspect the trade-offs below before signing.`,
    reasons: reasons.slice(0, 3)
  }
}
