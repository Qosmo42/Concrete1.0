// Shared booking rules from specs/tech-stack.md.

// Asia/Tashkent is UTC+5 all year (no daylight saving time).
export const TASHKENT_UTC_OFFSET_MINUTES = 5 * 60;

export const FIRST_CONFIRMATION_NUMBER = 1042;
export const RESERVATION_MINUTES = 120;
export const PRE_ORDER_CUTOFF_MINUTES = 120;

export const BOOKING_DAYS_AHEAD = 14;
export const MIN_GUESTS = 1;
export const MAX_GUESTS = 8;

// Dinner slots, every 30 minutes from 18:00 to 21:30.
export const DINNER_SLOTS = [
  '18:00',
  '18:30',
  '19:00',
  '19:30',
  '20:00',
  '20:30',
  '21:00',
  '21:30',
];
