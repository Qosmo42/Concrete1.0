import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export interface EmiResult {
  loanAmount: number;
  monthlyPayment: number;
  totalInterest: number;
  totalPayable: number;
}

export function calculateEmi(
  price: number,
  downPayment: number,
  annualRatePercent: number,
  months: number,
): EmiResult {
  const safePrice = Math.max(0, price);
  const safeDown = Math.min(safePrice, Math.max(0, downPayment));
  const loanAmount = Math.max(0, safePrice - safeDown);
  const safeMonths = Math.max(1, months);

  if (loanAmount === 0) {
    return { loanAmount: 0, monthlyPayment: 0, totalInterest: 0, totalPayable: 0 };
  }

  const monthlyRate = Math.max(0, annualRatePercent) / 100 / 12;
  let monthlyPayment: number;

  if (monthlyRate === 0) {
    monthlyPayment = loanAmount / safeMonths;
  } else {
    const factor = Math.pow(1 + monthlyRate, safeMonths);
    monthlyPayment = (loanAmount * monthlyRate * factor) / (factor - 1);
  }

  const totalPayable = monthlyPayment * safeMonths;
  const totalInterest = Math.max(0, totalPayable - loanAmount);

  return {
    loanAmount: Math.round(loanAmount),
    monthlyPayment: Math.round(monthlyPayment),
    totalInterest: Math.round(totalInterest),
    totalPayable: Math.round(totalPayable),
  };
}

export function getWhatsAppHref(message: string): string {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_WHATSAPP_NUMBER
      ? String(import.meta.env.VITE_WHATSAPP_NUMBER).replace(/\D/g, '')
      : '13105550194';
  const digits = configured || '13105550194';
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function getDefaultChatEndpoint(): string {
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_CHAT_ENDPOINT) {
    return String(import.meta.env.VITE_CHAT_ENDPOINT).trim();
  }
  return '';
}

function toCalendarStamp(date: string, slot: string, addHours = 0): string {
  const match = slot.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  let hours = 11;
  let minutes = 0;
  if (match) {
    hours = Number(match[1]) % 12;
    if (match[3].toUpperCase() === 'PM') hours += 12;
    minutes = Number(match[2]);
  }
  const [y, m, d] = date.split('-');
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${y}${m}${d}T${pad(hours + addHours)}${pad(minutes)}00`;
}

export function buildGoogleCalendarUrl(opts: {
  title: string;
  date: string;
  slot: string;
  details: string;
  location?: string;
}): string {
  const start = toCalendarStamp(opts.date, opts.slot, 0);
  const end = toCalendarStamp(opts.date, opts.slot, 1);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: opts.title,
    dates: `${start}/${end}`,
    details: opts.details,
    location: opts.location ?? '8420 Sunset Boulevard, West Hollywood, CA 90069',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadIcsFile(opts: {
  filename: string;
  title: string;
  date: string;
  slot: string;
  description: string;
  location?: string;
}): void {
  const start = toCalendarStamp(opts.date, opts.slot, 0);
  const end = toCalendarStamp(opts.date, opts.slot, 1);
  const location = opts.location ?? '8420 Sunset Boulevard, West Hollywood, CA 90069';
  const safeDesc = opts.description.replace(/\n/g, '\\n');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AutoVista Motors//Showroom Booking//EN',
    'BEGIN:VEVENT',
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${opts.title}`,
    `DESCRIPTION:${safeDesc}`,
    `LOCATION:${location}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = opts.filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
