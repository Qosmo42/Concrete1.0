export type TxType = 'income' | 'expense';

export interface User {
  id: number;
  username: string;
  nickname: string;
  created_at: string;
}

export interface Transaction {
  id: number;
  type: TxType;
  /** 金额统一以“分”为单位的整数，规避浮点误差 */
  amount_cents: number;
  category: string;
  note: string;
  occurred_at: string;
  created_at?: string;
}

export type TransactionInput = Omit<Transaction, 'id' | 'created_at'>;

export interface TxQuery {
  from?: string;
  to?: string;
  type?: TxType;
  category?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface TxListResponse {
  items: Transaction[];
  total: number;
  page: number;
  pageSize: number;
  sum: { income: number; expense: number };
}

export interface Budget {
  id: number;
  month: string;
  category: string;
  limit_cents: number;
  spent_cents: number;
}

export interface Category {
  id: number;
  type: TxType;
  name: string;
  color: string;
}

export interface Totals {
  income: number;
  expense: number;
  count: number;
}

export interface Summary {
  month: string;
  current: Totals;
  previous: Totals;
  trend: { month: string; income: number; expense: number }[];
  byCategory: { category: string; amount_cents: number; count: number }[];
  daily: { date: string; amount_cents: number }[];
  budget: { limit_cents: number; spent_cents: number };
  recent: Transaction[];
}

export type Period = 'week' | 'month' | 'year';

export interface Report {
  period: Period;
  range: { from: string; to: string };
  totals: Totals;
  days: number;
  dailyAvgExpense: number;
  top5: { category: string; amount_cents: number; count: number }[];
  topTransactions: Transaction[];
  series: { key: string; income: number; expense: number }[];
  weekday: { weekday: number; amount_cents: number }[];
  heatmap: { year: number; data: { date: string; amount_cents: number }[] };
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: { path: string; message: string }[] };
}
