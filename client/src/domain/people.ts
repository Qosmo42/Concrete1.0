export type Classification = 'L0' | 'L1' | 'L2' | 'L3'

export type Person = {
  id: string
  display_name: string
  organization: string | null
  title: string | null
  notes: string | null
  project_id: string | null
  classification: Classification
  row_version: number
  deleted_at: string | null
}

export type PersonPage = { items: Person[]; next_cursor: string | null }

export function mergeById<T extends { id: string }>(current: T[], incoming: T[]) {
  return [...new Map([...current, ...incoming].map((item) => [item.id, item])).values()]
}
