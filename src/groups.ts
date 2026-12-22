export type Group = {
  id: number
  name: string
  count: number
  /** 固定した1人あたりの支払額 */
  fixed?: number
}

export const MAX_GROUPS = 10
export const MAX_COUNT = 999

export const PRESETS = [
  {
    id: 'company',
    label: '会社',
    groups: ['管理職', '一般社員', 'インターン'],
  },
  {
    id: 'lab',
    label: '研究室',
    groups: ['教員・ポスドク', '大学院生', '学部生'],
  },
  {
    id: 'circle',
    label: 'サークル',
    groups: ['OB・OG', '現メンバー', '新入生'],
  },
] as const

export type Preset = (typeof PRESETS)[number]

export const groupsOf = (preset: Preset): Group[] =>
  preset.groups.map((name, i) => ({ id: i + 1, name, count: 1 }))

export const defaultLabel = (index: number) => `グループ${index + 1}`

export const groupLabel = (group: Group, index: number) =>
  group.name.trim() || defaultLabel(index)
