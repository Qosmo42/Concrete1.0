import { MAX_COUNT, MAX_GROUPS, type Group } from './groups.ts'
import { UNITS, type Rounding, type UnitSetting } from './split.ts'

export type Preferences = {
  /** 0〜100 */
  slope: number
  unit: UnitSetting
  rounding: Rounding
}

export const MAX_TOTAL = 99999999

const DEFAULT_PREFERENCES: Preferences = {
  slope: 30,
  unit: 'auto',
  rounding: 'over',
}

const isIntegerIn = (
  value: unknown,
  min: number,
  max: number,
): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max

function isPreferences(value: unknown): value is Preferences {
  if (typeof value !== 'object' || value === null) return false
  const { slope, unit, rounding } = value as Preferences
  return (
    isIntegerIn(slope, 0, 100) &&
    (unit === 'auto' || UNITS.includes(unit)) &&
    (rounding === 'over' || rounding === 'under')
  )
}

const isGroups = (value: unknown): value is Group[] =>
  Array.isArray(value) &&
  value.length <= MAX_GROUPS &&
  value.every(
    (group) =>
      Number.isInteger(group?.id) &&
      typeof group.name === 'string' &&
      isIntegerIn(group.count, 0, MAX_COUNT) &&
      (group.fixed === undefined || isIntegerIn(group.fixed, 0, MAX_TOTAL)),
  ) &&
  new Set(value.map((group) => group.id)).size === value.length

// ストレージが使えない環境では、保存せずに動かす
function read(getStorage: () => Storage, key: string): unknown {
  try {
    return JSON.parse(getStorage().getItem(key) ?? 'null')
  } catch {
    return null
  }
}

function write(getStorage: () => Storage, key: string, value: unknown) {
  try {
    getStorage().setItem(key, JSON.stringify(value))
  } catch {
    return
  }
}

const PREFERENCES_KEY = 'keisha:preferences'

export function loadPreferences(): Preferences {
  const saved = read(() => localStorage, PREFERENCES_KEY)
  return isPreferences(saved) ? saved : DEFAULT_PREFERENCES
}

export const savePreferences = (preferences: Preferences) =>
  write(() => localStorage, PREFERENCES_KEY, preferences)

// 金額とグループは会ごとに変わるので、タブを開いている間だけ覚えておく
const TOTAL_KEY = 'keisha:total'
const GROUPS_KEY = 'keisha:groups'

export function loadTotal(): number {
  const saved = read(() => sessionStorage, TOTAL_KEY)
  return isIntegerIn(saved, 0, MAX_TOTAL) ? saved : 0
}

export const saveTotal = (total: number) =>
  write(() => sessionStorage, TOTAL_KEY, total)

export function loadGroups(): Group[] {
  const saved = read(() => sessionStorage, GROUPS_KEY)
  return isGroups(saved) ? saved : []
}

export const saveGroups = (groups: Group[]) =>
  write(() => sessionStorage, GROUPS_KEY, groups)
