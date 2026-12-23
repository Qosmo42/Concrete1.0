import { Table } from '@/models/types';

export const TABLES: Table[] = [
  { number: 1, seats: 2 },
  { number: 2, seats: 2 },
  { number: 3, seats: 4 },
  { number: 4, seats: 4 },
  { number: 5, seats: 6 },
  { number: 6, seats: 8 },
];

export const BOOKING_DATES: string[] = [
  'Thu, Dec 24',
  'Fri, Dec 25',
  'Sat, Dec 26',
  'Sun, Dec 27',
];

export const BOOKING_TIMES: string[] = [
  '17:00',
  '18:00',
  '19:00',
  '20:00',
  '21:00',
];

export interface OccupiedSlot {
  tableNumber: number;
  date: string;
  time: string;
}

/**
 * Other guests' existing reservations at Silk Road Kitchen.
 * - Friday 19:00 has Table #3 booked, leaving Table #4 (4 seats) free.
 * - Friday 20:00 and Saturday 19:00 have all 4–8 seat tables booked so guests
 *   can see the "no free table" alternative time suggestions in action.
 */
export const SEEDED_OCCUPANCY: OccupiedSlot[] = [
  // Friday 19:00 — busy, Table #4 still available for 4 guests
  { tableNumber: 3, date: 'Fri, Dec 25', time: '19:00' },

  // Friday 20:00 — peak hour, all tables for 4+ guests are full
  { tableNumber: 3, date: 'Fri, Dec 25', time: '20:00' },
  { tableNumber: 4, date: 'Fri, Dec 25', time: '20:00' },
  { tableNumber: 5, date: 'Fri, Dec 25', time: '20:00' },
  { tableNumber: 6, date: 'Fri, Dec 25', time: '20:00' },

  // Saturday 19:00 — peak hour, all tables for 4+ guests are full
  { tableNumber: 3, date: 'Sat, Dec 26', time: '19:00' },
  { tableNumber: 4, date: 'Sat, Dec 26', time: '19:00' },
  { tableNumber: 5, date: 'Sat, Dec 26', time: '19:00' },
  { tableNumber: 6, date: 'Sat, Dec 26', time: '19:00' },
];
