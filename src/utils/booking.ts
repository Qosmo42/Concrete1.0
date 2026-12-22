export interface CalendarCell {
  date: Date;
  day: number;
  inCurrentMonth: boolean;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/** Smooth cubic ease-in-out used for slide wipe and shared-element flight */
export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Returns YYYY-MM-DD key in local time */
export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isSameDay(a: Date | null, b: Date | null): boolean {
  if (!a || !b) return false;
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function isBeforeDay(a: Date, b: Date): boolean {
  return startOfDay(a).getTime() < startOfDay(b).getTime();
}

export function isBetweenDates(
  target: Date,
  start: Date | null,
  end: Date | null
): boolean {
  if (!start || !end) return false;
  const t = startOfDay(target).getTime();
  const s = startOfDay(start).getTime();
  const e = startOfDay(end).getTime();
  return t > s && t < e;
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const FULL_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function formatShortDate(date: Date | null, fallback = "Add date"): string {
  if (!date) return fallback;
  return `${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}`;
}

export function formatDetailDate(date: Date): string {
  return `${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

export function formatMonthYear(year: number, monthIndex: number): string {
  return `${FULL_MONTHS[monthIndex]} ${year}`;
}

/** Builds a Monday-first 7-column calendar grid for a given year & 0-indexed month */
export function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  // JS getDay(): 0=Sun, 1=Mon...6=Sat -> Monday-first offset: Mon=0...Sun=6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const cells: CalendarCell[] = [];

  // Leading days from previous month
  for (let i = startOffset - 1; i >= 0; i--) {
    const d = new Date(year, monthIndex, -i);
    cells.push({ date: d, day: d.getDate(), inCurrentMonth: false });
  }

  // Current month days
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      date: new Date(year, monthIndex, day),
      day,
      inCurrentMonth: true,
    });
  }

  // Trailing days to complete full 7-column rows (either 35 or 42 cells)
  const remainder = cells.length % 7;
  if (remainder !== 0) {
    const needed = 7 - remainder;
    for (let day = 1; day <= needed; day++) {
      cells.push({
        date: new Date(year, monthIndex + 1, day),
        day,
        inCurrentMonth: false,
      });
    }
  }

  return cells;
}

export function formatGuestsLabel(adults: number, children: number): string {
  const total = Math.max(0, adults + children);
  if (total === 0) return "Add guests";
  return total === 1 ? "1 guest" : `${total} guests`;
}

export function calculateDays(
  checkIn: Date | null,
  checkOut: Date | null
): number {
  if (!checkIn || !checkOut) return 5;
  const diffMs = startOfDay(checkOut).getTime() - startOfDay(checkIn).getTime();
  const days = Math.round(diffMs / (1000 * 60 * 60 * 24));
  return Math.max(1, days);
}

export type CurrencyCode = "INR" | "USD";

export const USD_TO_INR_RATE = 84;
export const CLEANING_FEE_USD = 30;
export const GST_RATE = 0.12;
export const VALID_PROMO_CODE = "BANGKOK10";

export function convertPrice(usdAmount: number, currency: CurrencyCode): number {
  return currency === "INR" ? Math.round(usdAmount * USD_TO_INR_RATE) : Math.round(usdAmount);
}

export function formatCurrency(usdAmount: number, currency: CurrencyCode = "INR"): string {
  const value = convertPrice(usdAmount, currency);
  if (currency === "INR") {
    return `₹${value.toLocaleString("en-IN")}`;
  }
  return `$${value.toLocaleString("en-US")}`;
}

export interface PriceBreakdown {
  dailyUsd: number;
  days: number;
  baseSubtotalUsd: number;
  longStayDiscountUsd: number;
  promoDiscountUsd: number;
  cleaningFeeUsd: number;
  taxUsd: number;
  totalUsd: number;
}

export function calculatePriceBreakdown(
  dailyUsd: number,
  days: number,
  promoCode?: string
): PriceBreakdown {
  const safeDays = Math.max(1, days);
  const baseSubtotalUsd = dailyUsd * safeDays;
  const longStayDiscountUsd = safeDays >= 5 ? Math.round(baseSubtotalUsd * 0.08) : 0;
  const normalizedPromo = (promoCode ?? "").trim().toUpperCase();
  const promoDiscountUsd =
    normalizedPromo === VALID_PROMO_CODE
      ? Math.round((baseSubtotalUsd - longStayDiscountUsd) * 0.1)
      : 0;
  const cleaningFeeUsd = CLEANING_FEE_USD;
  const taxableUsd = Math.max(
    0,
    baseSubtotalUsd - longStayDiscountUsd - promoDiscountUsd + cleaningFeeUsd
  );
  const taxUsd = Math.round(taxableUsd * GST_RATE);
  const totalUsd = taxableUsd + taxUsd;

  return {
    dailyUsd,
    days: safeDays,
    baseSubtotalUsd,
    longStayDiscountUsd,
    promoDiscountUsd,
    cleaningFeeUsd,
    taxUsd,
    totalUsd,
  };
}

export type PriceTierFilter = "all" | "budget" | "mid" | "luxury";
export type SortOption = "recommended" | "price-asc" | "price-desc" | "rating-desc";

export interface FilterCriteria {
  category: string;
  destination: string;
  priceTier: PriceTierFilter;
  sortBy: SortOption;
}

export function matchesPriceTier(usdDaily: number, tier: PriceTierFilter): boolean {
  const inr = usdDaily * USD_TO_INR_RATE;
  switch (tier) {
    case "budget":
      return inr < 15000;
    case "mid":
      return inr >= 15000 && inr <= 100000;
    case "luxury":
      return inr > 100000;
    case "all":
    default:
      return true;
  }
}

export function generateBookingRef(propertyId: string, seed = Date.now()): string {
  const code = propertyId.slice(0, 3).toUpperCase().replace(/[^A-Z]/g, "K");
  const num = String(Math.abs(seed) % 9000 + 1000);
  return `MTG-${code}-${num}`;
}

export function parseDateInputValue(value: string): Date | null {
  if (!value) return null;
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export interface WipeState {
  opaqueStopPct: number;
  midStopPct: number;
  transparentStopPct: number;
  mistLeftPct: number;
  mistOpacity: number;
  incomingScale: number;
  incomingShiftXPct: number;
  outgoingScale: number;
  outgoingShiftXPct: number;
}

/**
 * Computes exact right-to-left soft misty wipe geometry for eased progress `p` (0..1)
 * and linear progress `t` (0..1).
 */
export function computeWipeState(t: number): WipeState {
  const clampedT = clamp(t, 0, 1);
  const p = easeInOutCubic(clampedT);
  const transparentStopPct = p * 135;
  const opaqueStopPct = transparentStopPct - 35;
  const midStopPct = (opaqueStopPct + transparentStopPct) / 2;

  // Mist band is 34vw wide and rides along the wipe edge from right to left
  const edgeFromRightPct = midStopPct;
  const mistLeftPct = 100 - edgeFromRightPct - 17;
  const mistOpacity = Math.sin(Math.PI * clampedT) * 0.95;

  return {
    opaqueStopPct,
    midStopPct,
    transparentStopPct,
    mistLeftPct,
    mistOpacity,
    incomingScale: 1.12 - 0.08 * p,
    incomingShiftXPct: 2 * (1 - p),
    outgoingScale: 1.04 + 0.05 * p,
    outgoingShiftXPct: -2 * p,
  };
}

export interface RailItemGeometry {
  index: number;
  size: number;
  top: number;
  left: number;
  centerY: number;
  active: boolean;
}

export interface RailGeometry {
  activeSize: number;
  inactiveSize: number;
  gap: number;
  centerX: number;
  activeCenterY: number;
  innerRingRadius: number;
  outerRingRadius: number;
  connectorWidth: number;
  connectorLeft: number;
  captionRightEdge: number;
  barHeight: number;
  items: RailItemGeometry[];
}

/**
 * Computes exact pixel geometry for the concentric-ring thumbnail rail
 * given viewport dimensions and which thumbnail index (0=top, 1=mid, 2=bottom) is active.
 */
export function computeRailGeometry(
  vw: number,
  vh: number,
  activeThumbIndex: number
): RailGeometry {
  const activeSize = clamp(vw * 0.113, 96, 190);
  const inactiveSize = clamp(vw * 0.054, 46, 92);
  const gap = Math.max(8, vw * 0.009);
  const centerX = vw * 0.855;
  const heroHeight = Math.max(680, vh);
  let cursorY = 74 + heroHeight * 0.085;

  const items: RailItemGeometry[] = [];
  let activeCenterY = cursorY + activeSize / 2;

  for (let i = 0; i < 3; i++) {
    const active = i === activeThumbIndex;
    const size = active ? activeSize : inactiveSize;
    const centerY = cursorY + size / 2;
    if (active) {
      activeCenterY = centerY;
    }
    items.push({
      index: i,
      size,
      top: cursorY,
      left: centerX - size / 2,
      centerY,
      active,
    });
    cursorY += size + gap;
  }

  const innerRingRadius = activeSize / 2 + vw * 0.05;
  const outerRingRadius = activeSize / 2 + vw * 0.108;
  const connectorWidth = Math.max(40, vw * 0.047);
  const connectorGap = vw * 0.008;
  const activeLeftEdge = centerX - activeSize / 2;
  const connectorRightEdge = activeLeftEdge - connectorGap;
  const connectorLeft = connectorRightEdge - connectorWidth;
  const captionRightEdge = connectorLeft - Math.max(16, vw * 0.015);
  const barHeight = Math.max(84, vw * 0.065);

  return {
    activeSize,
    inactiveSize,
    gap,
    centerX,
    activeCenterY,
    innerRingRadius,
    outerRingRadius,
    connectorWidth,
    connectorLeft,
    captionRightEdge,
    barHeight,
    items,
  };
}
