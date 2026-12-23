import { SALON_HOURS, type GalleryCategory, type GalleryItem } from '../data/salonData';

export interface OpenStatus {
  isOpen: boolean;
  label: string;
  detail: string;
  currentDayIndex: number;
  hasHolidayWarning: boolean;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function format12h(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${hour12}:00 ${suffix}` : `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/**
 * Returns local weekday index (0=Sun..6=Sat) and minutes past midnight
 * in South Africa Standard Time (Africa/Johannesburg, UTC+2).
 */
export function getJohannesburgParts(date: Date): { dayIndex: number; minutes: number } {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Johannesburg',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const wd = parts.find((p) => p.type === 'weekday')?.value ?? 'Tue';
  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return {
    dayIndex: weekdayMap[wd] ?? 2,
    minutes: hour * 60 + minute,
  };
}

export function getSalonOpenStatus(date: Date = new Date()): OpenStatus {
  const { dayIndex, minutes } = getJohannesburgParts(date);
  const today = SALON_HOURS.find((h) => h.dayIndex === dayIndex) ?? SALON_HOURS[2];

  if (today.open && today.close) {
    const openMin = parseMinutes(today.open);
    const closeMin = parseMinutes(today.close);
    if (minutes >= openMin && minutes < closeMin) {
      return {
        isOpen: true,
        label: 'Open now',
        detail: `Closes at ${format12h(today.close)} today`,
        currentDayIndex: dayIndex,
        hasHolidayWarning: Boolean(today.confirmNote),
      };
    }
    if (minutes < openMin) {
      return {
        isOpen: false,
        label: 'Closed now',
        detail: `Opens at ${format12h(today.open)} today`,
        currentDayIndex: dayIndex,
        hasHolidayWarning: Boolean(today.confirmNote),
      };
    }
  }

  for (let offset = 1; offset <= 7; offset += 1) {
    const nextIdx = (dayIndex + offset) % 7;
    const nextEntry = SALON_HOURS.find((h) => h.dayIndex === nextIdx);
    if (nextEntry?.open) {
      const when = offset === 1 ? 'tomorrow' : WEEKDAYS[nextIdx];
      return {
        isOpen: false,
        label: 'Closed now',
        detail: `Opens ${format12h(nextEntry.open)} ${when}`,
        currentDayIndex: dayIndex,
        hasHolidayWarning: Boolean(nextEntry.confirmNote),
      };
    }
  }

  return {
    isOpen: false,
    label: 'Call to confirm',
    detail: 'Opens 8:00 am Tuesday',
    currentDayIndex: dayIndex,
    hasHolidayWarning: true,
  };
}

export function getAvailableCategories(items: GalleryItem[]): GalleryCategory[] {
  const ordered: Exclude<GalleryCategory, 'All'>[] = ['Nails & Toes', 'Hair', 'Lashes'];
  const present = ordered.filter((cat) => items.some((item) => item.category === cat));
  return ['All', ...present];
}

export function getCategoryCounts(items: GalleryItem[]): Record<GalleryCategory, number> {
  return {
    All: items.length,
    'Nails & Toes': items.filter((i) => i.category === 'Nails & Toes').length,
    Hair: items.filter((i) => i.category === 'Hair').length,
    Lashes: items.filter((i) => i.category === 'Lashes').length,
  };
}

export function filterGalleryItems(items: GalleryItem[], category: GalleryCategory): GalleryItem[] {
  if (category === 'All') {
    return items;
  }
  return items.filter((item) => item.category === category);
}

export function wrapLightboxIndex(current: number, delta: number, total: number): number {
  if (total <= 0) return 0;
  return (current + delta + total) % total;
}

export interface BookingInput {
  name: string;
  service: string;
  preferredDay: string;
  preferredTime: string;
  note: string;
}

export interface BookingValidationResult {
  valid: boolean;
  errors: Partial<Record<'name' | 'service' | 'preferredDay', string>>;
  message: string;
  whatsappUrl: string;
}

export function buildWhatsAppBooking(
  input: BookingInput,
  whatsappNumber = '27731728925'
): BookingValidationResult {
  const errors: Partial<Record<'name' | 'service' | 'preferredDay', string>> = {};
  const trimmedName = input.name.trim();
  const trimmedService = input.service.trim();
  const trimmedDay = input.preferredDay.trim();
  const trimmedTime = input.preferredTime.trim();
  const trimmedNote = input.note.trim();

  if (!trimmedName) {
    errors.name = 'Please enter your name.';
  }
  if (!trimmedService) {
    errors.service = 'Please choose a service.';
  }
  if (!trimmedDay) {
    errors.preferredDay = 'Please choose a preferred day.';
  }

  const valid = Object.keys(errors).length === 0;
  if (!valid) {
    return { valid: false, errors, message: '', whatsappUrl: '' };
  }

  const lines = [
    `Hi Anisa's Salon! My name is ${trimmedName}.`,
    `I'd like to enquire about booking: ${trimmedService}.`,
    `Preferred day: ${trimmedDay}${trimmedTime ? ` (${trimmedTime})` : ''}.`,
  ];

  if (trimmedNote) {
    lines.push(`Details: ${trimmedNote}`);
  }
  lines.push('Could you please confirm availability and pricing? Thank you!');

  const message = lines.join('\n');
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
  return { valid: true, errors: {}, message, whatsappUrl };
}
