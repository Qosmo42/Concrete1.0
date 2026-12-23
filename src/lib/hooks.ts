import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { entriesBetween, recentChantiers, openEntryToday } from './db'
import { fmtDate } from './time'

export function useNow(ms = 30000) {
  const [n, setN] = useState(() => new Date())
  useEffect(() => { const i = setInterval(() => setN(new Date()), ms); return () => clearInterval(i) }, [ms])
  return n
}
export const nowMin = (d: Date) => d.getHours() * 60 + d.getMinutes()
export const useEntries = (from: string, to: string) => useLiveQuery(() => entriesBetween(from, to), [from, to])
export const useRecent = () => useLiveQuery(() => recentChantiers(), [], [] as string[])
export const useOpenEntry = () => useLiveQuery(() => openEntryToday(), [])
export const useToday = () => fmtDate(useNow(60000))
