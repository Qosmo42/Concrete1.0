export const UNITS = [1, 10, 100, 500, 1000, 10000] as const

export type Unit = (typeof UNITS)[number]
export type UnitSetting = Unit | 'auto'

/** over: 多めに集めて余りを出す / under: 少なめに集めて不足を出す */
export type Rounding = 'over' | 'under'

export type SplitInput = {
  total: number
  /** 先頭のグループほど多く払う */
  counts: number[]
  /** 固定した1人あたりの支払額。固定していないグループはnull */
  fixed?: (number | null)[]
  /** 0 = 完全平等, 1 = 固定していない先頭のグループのみ支払い */
  slope: number
  unit: UnitSetting
  rounding: Rounding
}

export type SplitResult = {
  /** 1人あたりの支払額 */
  amounts: number[]
  /** 1人あたりの支払額の、最大額に対する比率（0〜1） */
  shares: number[]
  unit: Unit
  /** 集金額 − 合計金額 */
  diff: number
}

const EPSILON = 1e-9

const sum = (values: number[]) => values.reduce((total, v) => total + v, 0)

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

/** 傾斜を上げると、中央で末尾のグループが0になり、最後は先頭だけが残る */
function weightsOf(size: number, slope: number): number[] {
  if (size <= 2) return [1, 1 - slope].slice(0, size)
  const last = size - 1
  const steepness = slope <= 0.5 ? slope * 2 : 1 + (slope * 2 - 1) * (last - 1)
  return Array.from({ length: size }, (_, i) =>
    Math.max(0, 1 - (steepness * i) / last),
  )
}

type Payer = { count: number; fixed: number | null }

/** 上下のグループの固定額に挟まれた、払える額の範囲 */
type Range = { min: number; max: number }

const rangesOf = (payers: Payer[]): Range[] =>
  payers.map((_, i) => ({
    min: Math.max(0, ...payers.slice(i + 1).map((p) => p.fixed ?? 0)),
    max: Math.min(...payers.slice(0, i).map((p) => p.fixed ?? Infinity)),
  }))

/** 固定額を差し引いた残りを、固定していないグループだけで傾斜に沿って分ける */
function idealsOf(
  payers: Payer[],
  ranges: Range[],
  total: number,
  slope: number,
): number[] {
  const free = payers.flatMap((p, i) => (p.fixed === null ? [i] : []))
  const remaining = total - sum(payers.map((p) => (p.fixed ?? 0) * p.count))
  const weights = weightsOf(free.length, slope)
  const weightSum = sum(free.map((i, k) => weights[k] * payers[i].count))
  const raw = weights.map((w) => (remaining * w) / weightSum)

  // 範囲からはみ出すときは、全員に同じ額を足し引きして残りに合わせる
  const shifted = (shift: number) =>
    free.map((i, k) => clamp(raw[k] + shift, ranges[i].min, ranges[i].max))
  const collected = (amounts: number[]) =>
    sum(amounts.map((a, k) => a * payers[free[k]].count))

  let amounts = shifted(0)
  if (amounts.some((a, k) => a !== raw[k])) {
    const gaps = free.map((i, k) => ranges[i].min - raw[k])
    let low = Math.min(...gaps)
    let high = Math.max(...gaps) + Math.max(remaining, 0)
    for (let step = 0; step < 100; step++) {
      const middle = (low + high) / 2
      if (collected(shifted(middle)) < remaining) low = middle
      else high = middle
    }
    amounts = shifted(high)
  }

  const ideals = payers.map((p) => p.fixed ?? 0)
  free.forEach((i, k) => (ideals[i] = amounts[k]))
  return ideals
}

type Tier = {
  ideal: number
  count: number
  size: number
  fixed: boolean
  range: Range
}

/** 理想額が同じグループをまとめ、丸めで支払額がずれないようにする */
function toTiers(payers: Payer[], ideals: number[], ranges: Range[]): Tier[] {
  const tiers: Tier[] = []
  payers.forEach(({ count, fixed }, i) => {
    const prev = tiers.at(-1)
    if (
      prev &&
      !prev.fixed &&
      fixed === null &&
      Math.abs(prev.ideal - ideals[i]) < EPSILON
    ) {
      prev.count += count
      prev.size += 1
    } else {
      tiers.push({
        ideal: ideals[i],
        count,
        size: 1,
        fixed: fixed !== null,
        range: ranges[i],
      })
    }
  })
  return tiers
}

type Rank = [disorder: number, wrongDirection: number, cost: number]

const isBetter = ([a0, a1, a2]: Rank, [b0, b1, b2]: Rank) =>
  a0 !== b0 ? a0 < b0 : a1 !== b1 ? a1 < b1 : a2 < b2 - EPSILON

/**
 * 切り上げと切り下げの全組み合わせから、理想額とのずれと端数が最小のものを選ぶ。
 * 固定額のせいで守れない条件があれば、できるだけ守れているものを選ぶ
 */
function roundTiers(
  tiers: Tier[],
  total: number,
  unit: number,
  rounding: Rounding,
): { amounts: number[]; diff: number } {
  const sign = rounding === 'over' ? 1 : -1
  const candidates = tiers.map(({ ideal, fixed, range }) => {
    if (fixed) return [ideal]
    const floor = Math.floor(ideal / unit + EPSILON) * unit
    const ceil = Math.ceil(ideal / unit - EPSILON) * unit
    return [
      ...new Set([floor, ceil].map((a) => clamp(a, range.min, range.max))),
    ]
  })
  let best = {
    amounts: [] as number[],
    diff: 0,
    rank: [Infinity, Infinity, Infinity] as Rank,
  }

  const search = (
    amounts: number[],
    sum: number,
    deviation: number,
    disorder: number,
  ) => {
    const i = amounts.length
    if (i === tiers.length) {
      const diff = sum - total
      const rank: Rank = [
        disorder,
        diff * sign < 0 ? 1 : 0,
        deviation + Math.abs(diff) / unit,
      ]
      if (isBetter(rank, best.rank)) best = { amounts, diff, rank }
      return
    }
    const { ideal, count } = tiers[i]
    for (const amount of candidates[i]) {
      search(
        [...amounts, amount],
        sum + amount * count,
        deviation + count * ((amount - ideal) / unit) ** 2,
        // 下のグループが上のグループより多く払うことはない
        disorder + (i > 0 && amount > amounts[i - 1] ? 1 : 0),
      )
    }
  }
  search([], 0, 0, 0)

  return {
    amounts: tiers.flatMap(({ size }, i) =>
      Array<number>(size).fill(best.amounts[i]),
    ),
    diff: best.diff,
  }
}

function baseUnit(average: number): Unit {
  if (average >= 50000) return 10000
  if (average >= 2000) return 1000
  if (average >= 1000) return 500
  if (average >= 200) return 100
  if (average >= 20) return 10
  return 1
}

/** 平均額に見合う単位。全員の額がその倍数になるよう、固定額の刻みより粗くはしない */
const autoUnit = (average: number, fixed: number[]): Unit =>
  UNITS.findLast(
    (unit) => unit <= baseUnit(average) && fixed.every((f) => f % unit === 0),
  ) ?? 1

export function split(input: SplitInput): SplitResult {
  const { total, counts, rounding } = input
  const people = sum(counts)
  const zeros = counts.map(() => 0)
  if (total <= 0 || people === 0) {
    const unit = input.unit === 'auto' ? 1000 : input.unit
    return { amounts: zeros, shares: zeros, unit, diff: 0 }
  }

  const active = counts.flatMap((count, i) => (count > 0 ? [i] : []))
  const payers = active.map((i) => ({
    count: counts[i],
    fixed: input.fixed?.[i] ?? null,
  }))
  const fixedAmounts = payers.flatMap((p) =>
    p.fixed === null ? [] : [p.fixed],
  )
  const ranges = rangesOf(payers)
  const ideals = idealsOf(payers, ranges, total, input.slope)
  const tiers = toTiers(payers, ideals, ranges)

  let unit =
    input.unit === 'auto' ? autoUnit(total / people, fixedAmounts) : input.unit
  let rounded = roundTiers(tiers, total, unit, rounding)
  if (input.unit === 'auto') {
    // 固定額のせいで合計に合わない分は、単位を細かくしても縮まらない
    const excess = Math.round(
      sum(ideals.map((a, i) => a * payers[i].count)) - total,
    )
    // 全員同額だとグループ間で端数を吸収できないので、許容幅を狭くする
    const tolerance = total * (tiers.length === 1 ? 0.05 : 0.1)
    while (Math.abs(rounded.diff - excess) > tolerance && unit > 1) {
      unit = UNITS[UNITS.indexOf(unit) - 1]
      rounded = roundTiers(tiers, total, unit, rounding)
    }
    // 丸めた結果がたまたま粗い単位の倍数にそろっていれば、実際の刻みとしてそちらを示す
    if (rounded.amounts.some((a) => a > 0)) {
      unit = UNITS.findLast((u) => rounded.amounts.every((a) => a % u === 0))!
    }
  }

  const amounts = [...zeros]
  active.forEach((index, i) => (amounts[index] = rounded.amounts[i]))
  const top = Math.max(...amounts)
  const shares = amounts.map((a) => (top > 0 ? a / top : 0))
  return { amounts, shares, unit, diff: rounded.diff }
}
