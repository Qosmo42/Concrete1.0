import type { DayName } from '../types'

export const DAYS: { name: DayName; color: string; text: string }[] = [
  { name: 'Monday', color: '#E53935', text: '#ffffff' },
  { name: 'Tuesday', color: '#FB8C00', text: '#ffffff' },
  { name: 'Wednesday', color: '#FBC02D', text: '#1F2A44' },
  { name: 'Thursday', color: '#43A047', text: '#ffffff' },
  { name: 'Friday', color: '#1E88E5', text: '#ffffff' },
  { name: 'Saturday', color: '#8E24AA', text: '#ffffff' },
  { name: 'Sunday', color: '#EC407A', text: '#ffffff' },
]

export function todayName(): DayName {
  const index = new Date().getDay()
  const map: DayName[] = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ]
  return map[index] ?? 'Monday'
}
