export function formatINR(amount: number, locale = 'en-IN'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export const REFERENCE_RATES_FROM_INR: Record<string, { label: string; symbol: string; rateFromInr: number }> = {
  INR: { label: 'Indian Rupee', symbol: '₹', rateFromInr: 1 },
  USD: { label: 'US Dollar', symbol: '$', rateFromInr: 0.0119 },
  EUR: { label: 'Euro', symbol: '€', rateFromInr: 0.0110 },
  GBP: { label: 'British Pound', symbol: '£', rateFromInr: 0.0094 },
  AED: { label: 'UAE Dirham', symbol: 'د.إ', rateFromInr: 0.0437 },
  SGD: { label: 'Singapore Dollar', symbol: 'S$', rateFromInr: 0.0159 },
  JPY: { label: 'Japanese Yen', symbol: '¥', rateFromInr: 1.82 },
  AUD: { label: 'Australian Dollar', symbol: 'A$', rateFromInr: 0.0181 },
  CAD: { label: 'Canadian Dollar', symbol: 'C$', rateFromInr: 0.0165 },
};

export function convertCurrency(amount: number, from: string, to: string): number {
  const f = REFERENCE_RATES_FROM_INR[from];
  const t = REFERENCE_RATES_FROM_INR[to];
  if (!f || !t || !Number.isFinite(amount)) return 0;
  const inInr = amount / f.rateFromInr;
  return inInr * t.rateFromInr;
}
