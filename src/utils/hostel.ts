import type {
  BalanceSummary,
  DayGroup,
  Expense,
  ExpenseInput,
  MonthGroup,
  ValidationResult,
  WeekGroup,
} from '../types/expense';

export const DEFAULT_BUDGET_PKR = 20000;
export const MAX_AMOUNT_PKR = 999_999_999;
export const MAX_NAME_LENGTH = 80;

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function roundAmount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Formats amounts in Pakistani Rupees (PKR / Rs), e.g. Rs 20,000, Rs 150, -Rs 500.
 */
export function formatPKR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const hasFraction = Math.abs(abs - Math.round(abs)) > 0.0001;
  const numStr = abs.toLocaleString('en-US', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  });
  return safe < 0 ? `-Rs ${numStr}` : `Rs ${numStr}`;
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function isValidDateStr(dateStr: string): boolean {
  if (typeof dateStr !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function parseDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatDateStr(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayStr(now: Date = new Date()): string {
  return formatDateStr(now);
}

export function addDays(dateStr: string, delta: number): string {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + delta);
  return formatDateStr(d);
}

export function addMonths(
  year: number,
  monthIndex: number,
  delta: number,
): { year: number; month: number } {
  const d = new Date(year, monthIndex + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function formatDisplayDate(dateStr: string): string {
  if (!isValidDateStr(dateStr)) return dateStr;
  const d = parseDateStr(dateStr);
  return `${SHORT_DAYS[d.getDay()]}, ${pad2(d.getDate())} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatShortDate(dateStr: string): string {
  if (!isValidDateStr(dateStr)) return dateStr;
  const d = parseDateStr(dateStr);
  return `${pad2(d.getDate())} ${SHORT_MONTHS[d.getMonth()]}`;
}

export function formatMonthYear(year: number, monthIndex: number): string {
  return `${MONTH_NAMES[monthIndex] ?? 'Month'} ${year}`;
}

export function getWeekRange(anchorDate: string): { start: string; end: string; label: string } {
  const d = parseDateStr(anchorDate);
  const dow = d.getDay(); // 0=Sun..6=Sat
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  const startDate = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffToMonday);
  const endDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + 6);
  const start = formatDateStr(startDate);
  const end = formatDateStr(endDate);
  return {
    start,
    end,
    label: `${formatShortDate(start)} – ${formatShortDate(end)}, ${endDate.getFullYear()}`,
  };
}

export function getMonthRange(
  year: number,
  monthIndex: number,
): { start: string; end: string; label: string } {
  const start = `${year}-${pad2(monthIndex + 1)}-01`;
  const end = `${year}-${pad2(monthIndex + 1)}-${pad2(getDaysInMonth(year, monthIndex))}`;
  return { start, end, label: formatMonthYear(year, monthIndex) };
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `exp_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function validateExpenseInput(raw: {
  name: unknown;
  amount: unknown;
  date: unknown;
}): ValidationResult<ExpenseInput> {
  const errors: Record<string, string> = {};

  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) {
    errors.name = 'Enter an expense name.';
  } else if (name.length > MAX_NAME_LENGTH) {
    errors.name = `Expense name must be ${MAX_NAME_LENGTH} characters or less.`;
  }

  const parsedAmount =
    typeof raw.amount === 'number'
      ? raw.amount
      : Number(String(raw.amount ?? '').replace(/,/g, '').trim());
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    errors.amount = 'Enter a valid amount greater than 0.';
  } else if (parsedAmount > MAX_AMOUNT_PKR) {
    errors.amount = 'Amount is too large.';
  }

  const date = typeof raw.date === 'string' ? raw.date.trim() : '';
  if (!isValidDateStr(date)) {
    errors.date = 'Select a valid date.';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: { name, amount: roundAmount(parsedAmount), date },
    errors: {},
  };
}

export function validateBudgetInput(raw: unknown): ValidationResult<number> {
  const num =
    typeof raw === 'number' ? raw : Number(String(raw ?? '').replace(/,/g, '').trim());
  if (!Number.isFinite(num) || num < 0) {
    return { ok: false, errors: { budget: 'Enter a valid budget amount (0 or greater).' } };
  }
  if (num > MAX_AMOUNT_PKR) {
    return { ok: false, errors: { budget: 'Budget amount is too large.' } };
  }
  return { ok: true, data: roundAmount(num), errors: {} };
}

export function sumExpenses(items: Expense[]): number {
  let total = 0;
  for (const item of items) {
    total += item.amount;
  }
  return roundAmount(total);
}

/**
 * Computes global balance summary from the single permanent expense list.
 */
export function computeBalances(
  expenses: Expense[],
  totalBudget: number,
  today: string = todayStr(),
): BalanceSummary {
  const safeBudget = Number.isFinite(totalBudget) && totalBudget > 0 ? roundAmount(totalBudget) : 0;
  const totalExpenses = sumExpenses(expenses);
  const todayExpenses = sumExpenses(expenses.filter((e) => e.date === today));
  const remainingBalance = roundAmount(safeBudget - totalExpenses);
  return {
    totalBudget: safeBudget,
    totalExpenses,
    todayExpenses,
    remainingBalance,
  };
}

function groupByDateDesc(items: Expense[]): DayGroup[] {
  const map = new Map<string, Expense[]>();
  for (const item of items) {
    const bucket = map.get(item.date);
    if (bucket) bucket.push(item);
    else map.set(item.date, [item]);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, dayItems]) => {
      const sorted = [...dayItems].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return {
        date,
        label: formatDisplayDate(date),
        items: sorted,
        total: sumExpenses(sorted),
      };
    });
}

/**
 * Daily view projection — filters single source of truth by exact date.
 */
export function getDailyExpenses(expenses: Expense[], date: string): DayGroup {
  const items = expenses
    .filter((e) => e.date === date)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    date,
    label: formatDisplayDate(date),
    items,
    total: sumExpenses(items),
  };
}

/**
 * Automatic Weekly grouping — dynamically includes all saved expenses inside the week
 * without copying, duplicating, or removing any daily record.
 */
export function getWeeklyExpenses(expenses: Expense[], anchorDate: string): WeekGroup {
  const range = getWeekRange(anchorDate);
  const items = expenses
    .filter((e) => e.date >= range.start && e.date <= range.end)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  return {
    start: range.start,
    end: range.end,
    label: range.label,
    items,
    total: sumExpenses(items),
    byDay: groupByDateDesc(items),
  };
}

/**
 * Automatic Monthly grouping — dynamically includes all saved expenses inside the calendar month
 * without copying, duplicating, or removing any daily or weekly record.
 */
export function getMonthlyExpenses(
  expenses: Expense[],
  year: number,
  month: number,
): MonthGroup {
  const range = getMonthRange(year, month);
  const items = expenses
    .filter((e) => e.date >= range.start && e.date <= range.end)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  return {
    year,
    month,
    start: range.start,
    end: range.end,
    label: range.label,
    items,
    total: sumExpenses(items),
    byDay: groupByDateDesc(items),
  };
}
