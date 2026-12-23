import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { itemsFor, lists } from './items'
import type { ItemKind } from './types'

export const useItems = (kind: ItemKind | null, date: string) => useLiveQuery(() => itemsFor(kind, date), [kind, date]) ?? []
export const usePrep = (date: string) => useLiveQuery(() => db.preps.get(date), [date])
export const useLists = (kind: ItemKind) => useLiveQuery(() => lists(kind), [kind]) ?? []
