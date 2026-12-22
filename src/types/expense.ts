export type TabId = 'daily' | 'weekly' | 'monthly';

export interface Expense {
  id: string;
  name: string;
  amount: number; // PKR
  date: string; // YYYY-MM-DD (local date)
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

export interface ExpenseInput {
  name: string;
  amount: number;
  date: string;
}

export interface BalanceSummary {
  totalBudget: number;
  totalExpenses: number;
  todayExpenses: number;
  remainingBalance: number;
}

export interface DayGroup {
  date: string;
  label: string;
  items: Expense[];
  total: number;
}

export interface WeekGroup {
  start: string;
  end: string;
  label: string;
  items: Expense[];
  total: number;
  byDay: DayGroup[];
}

export interface MonthGroup {
  year: number;
  month: number;
  start: string;
  end: string;
  label: string;
  items: Expense[];
  total: number;
  byDay: DayGroup[];
}

export interface ValidationResult<T> {
  ok: boolean;
  data?: T;
  errors: Record<string, string>;
}
