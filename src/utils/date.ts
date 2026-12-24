import {
  BOOKING_DAYS_AHEAD,
  TASHKENT_UTC_OFFSET_MINUTES,
} from '@/constants/booking';

// Small date and time helpers. The app stores dates as YYYY-MM-DD and times as
// HH:mm in restaurant local time (Asia/Tashkent), so all date math happens in
// UTC to avoid phone time-zone surprises.

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export type DateOption = {
  date: string;
  weekday: string;
  day: string;
  month: string;
  fullLabel: string;
};

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function parseDateParts(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  return { year, month, day };
}

export function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function minutesToTime(totalMinutes: number): string {
  const minutesInDay = 24 * 60;
  const wrapped =
    ((totalMinutes % minutesInDay) + minutesInDay) % minutesInDay;
  const hours = Math.floor(wrapped / 60);
  const minutes = wrapped % 60;
  return `${pad2(hours)}:${pad2(minutes)}`;
}

export function addMinutesToTime(time: string, deltaMinutes: number): string {
  return minutesToTime(timeToMinutes(time) + deltaMinutes);
}

// Today's calendar date in Tashkent, formatted as YYYY-MM-DD.
export function getTodayInTashkent(now: Date = new Date()): string {
  const shifted = new Date(
    now.getTime() + TASHKENT_UTC_OFFSET_MINUTES * 60 * 1000,
  );
  return shifted.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const { year, month, day } = parseDateParts(date);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return next.toISOString().slice(0, 10);
}

export function formatBookingDate(date: string): string {
  const { year, month, day } = parseDateParts(date);
  const weekdayIndex = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return `${WEEKDAYS[weekdayIndex]}, ${MONTHS[month - 1]} ${day}`;
}

export function getUpcomingDates(
  count: number = BOOKING_DAYS_AHEAD,
  now: Date = new Date(),
): DateOption[] {
  const today = getTodayInTashkent(now);
  const options: DateOption[] = [];

  for (let index = 0; index < count; index += 1) {
    const date = addDays(today, index);
    const { year, month, day } = parseDateParts(date);
    const weekdayIndex = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const weekday = WEEKDAYS[weekdayIndex];
    const monthName = MONTHS[month - 1];

    options.push({
      date,
      weekday,
      day: String(day),
      month: monthName,
      fullLabel: `${weekday}, ${monthName} ${day}`,
    });
  }

  return options;
}

// The exact moment a booking starts, as a real Date (used for cutoff and Past).
export function getBookingStartDate(date: string, time: string): Date {
  const { year, month, day } = parseDateParts(date);
  const [hours, minutes] = time.split(':').map(Number);
  const utcMs =
    Date.UTC(year, month - 1, day, hours, minutes) -
    TASHKENT_UTC_OFFSET_MINUTES * 60 * 1000;
  return new Date(utcMs);
}

export function hasBookingPassed(
  date: string,
  time: string,
  now: Date = new Date(),
): boolean {
  return getBookingStartDate(date, time).getTime() < now.getTime();
}

export function formatSlot(date: string, time: string): string {
  return `${formatBookingDate(date)} · ${time}`;
}
