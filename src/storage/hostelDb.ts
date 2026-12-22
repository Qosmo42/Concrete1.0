import type { Expense } from '../types/expense';
import { addDays, addMonths, DEFAULT_BUDGET_PKR, formatDateStr, parseDateStr, todayStr } from '../utils/hostel';

const DB_NAME = 'dwm_hesab_hostel_db';
const DB_VERSION = 1;
const STORE_EXPENSES = 'expenses';
const STORE_KV = 'kv';

const LS_EXPENSES = 'dwm_hesab_hostel_expenses_v1';
const LS_BUDGET = 'dwm_hesab_hostel_budget_v1';
const LS_SEEDED = 'dwm_hesab_hostel_seeded_v1';

export interface HostelState {
  expenses: Expense[];
  totalBudget: number;
}

function buildSampleHostelExpenses(anchorDate: string = todayStr()): Expense[] {
  const anchor = parseDateStr(anchorDate);
  const prevMonth = addMonths(anchor.getFullYear(), anchor.getMonth(), -1);
  const nowIso = new Date().toISOString();

  const make = (id: string, name: string, amount: number, date: string): Expense => ({
    id,
    name,
    amount,
    date,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const clampDay = (year: number, monthIndex: number, day: number): string =>
    formatDateStr(new Date(year, monthIndex, Math.min(day, 28)));

  return [
    // Today (exact hostel examples)
    make('hostel_1', 'Breakfast', 150, anchorDate),
    make('hostel_2', 'Lunch', 200, anchorDate),
    make('hostel_3', 'Tea', 50, anchorDate),
    make('hostel_4', 'Dinner', 100, anchorDate),
    // Earlier this week
    make('hostel_5', 'Laundry', 350, addDays(anchorDate, -1)),
    make('hostel_6', 'Breakfast & Tea', 180, addDays(anchorDate, -2)),
    make('hostel_7', 'Lunch', 220, addDays(anchorDate, -2)),
    make('hostel_8', 'Mobile Package', 600, addDays(anchorDate, -3)),
    // Earlier this month
    make('hostel_9', 'Hostel Mess Fee', 4500, clampDay(anchor.getFullYear(), anchor.getMonth(), 2)),
    make('hostel_10', 'Room Electricity Share', 950, clampDay(anchor.getFullYear(), anchor.getMonth(), 5)),
    // Previous month (kept permanently accessible)
    make('hostel_11', 'Hostel Mess Fee', 4500, clampDay(prevMonth.year, prevMonth.month, 2)),
    make('hostel_12', 'Internet Bill Share', 700, clampDay(prevMonth.year, prevMonth.month, 10)),
  ];
}

function hasIndexedDB(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
  } catch {
    return false;
  }
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_EXPENSES)) {
        db.createObjectStore(STORE_EXPENSES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open local database.'));
  });
}

function idbGetAll<T>(db: IDBDatabase, store: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

function idbGetKey<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KV, 'readonly');
    const req = tx.objectStore(STORE_KV).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

function idbPutKey<T>(db: IDBDatabase, key: string, value: T): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KV, 'readwrite');
    tx.objectStore(STORE_KV).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function idbPutExpense(db: IDBDatabase, expense: Expense): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_EXPENSES, 'readwrite');
    tx.objectStore(STORE_EXPENSES).put(expense);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function idbDeleteExpense(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_EXPENSES, 'readwrite');
    tx.objectStore(STORE_EXPENSES).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function idbReplaceAllExpenses(db: IDBDatabase, items: Expense[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_EXPENSES, 'readwrite');
    const store = tx.objectStore(STORE_EXPENSES);
    store.clear();
    for (const item of items) store.put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function mirrorLS(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Secondary mirror only; IndexedDB remains primary.
  }
}

function readLS<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Loads all permanent hostel expenses & total budget from IndexedDB (mirrored to localStorage).
 * Seeds realistic sample entries ONLY once on very first launch.
 * Never automatically deletes any record based on age.
 */
export async function loadHostelState(): Promise<HostelState> {
  if (hasIndexedDB()) {
    try {
      const db = await openDB();
      const seeded = await idbGetKey<boolean>(db, 'seeded');
      if (!seeded) {
        const lsSeeded = readLS<boolean>(LS_SEEDED, false);
        const initialExpenses = lsSeeded
          ? readLS<Expense[]>(LS_EXPENSES, [])
          : buildSampleHostelExpenses();
        const initialBudget = lsSeeded
          ? readLS<number>(LS_BUDGET, DEFAULT_BUDGET_PKR)
          : DEFAULT_BUDGET_PKR;

        await idbReplaceAllExpenses(db, initialExpenses);
        await idbPutKey(db, 'totalBudget', initialBudget);
        await idbPutKey(db, 'seeded', true);

        mirrorLS(LS_EXPENSES, initialExpenses);
        mirrorLS(LS_BUDGET, initialBudget);
        mirrorLS(LS_SEEDED, true);

        return { expenses: initialExpenses, totalBudget: initialBudget };
      }

      const [expenses, totalBudget] = await Promise.all([
        idbGetAll<Expense>(db, STORE_EXPENSES),
        idbGetKey<number>(db, 'totalBudget'),
      ]);
      const resolvedBudget =
        typeof totalBudget === 'number' && Number.isFinite(totalBudget)
          ? totalBudget
          : DEFAULT_BUDGET_PKR;

      mirrorLS(LS_EXPENSES, expenses);
      mirrorLS(LS_BUDGET, resolvedBudget);

      return { expenses, totalBudget: resolvedBudget };
    } catch {
      // Fallback to localStorage below
    }
  }

  const lsSeeded = readLS<boolean>(LS_SEEDED, false);
  if (!lsSeeded) {
    const initialExpenses = buildSampleHostelExpenses();
    mirrorLS(LS_EXPENSES, initialExpenses);
    mirrorLS(LS_BUDGET, DEFAULT_BUDGET_PKR);
    mirrorLS(LS_SEEDED, true);
    return { expenses: initialExpenses, totalBudget: DEFAULT_BUDGET_PKR };
  }

  return {
    expenses: readLS<Expense[]>(LS_EXPENSES, []),
    totalBudget: readLS<number>(LS_BUDGET, DEFAULT_BUDGET_PKR),
  };
}

export async function persistExpense(expense: Expense, allExpenses: Expense[]): Promise<void> {
  mirrorLS(LS_EXPENSES, allExpenses);
  if (hasIndexedDB()) {
    try {
      const db = await openDB();
      await idbPutExpense(db, expense);
    } catch {
      // Mirror already updated
    }
  }
}

export async function removeExpenseRecord(id: string, remainingExpenses: Expense[]): Promise<void> {
  mirrorLS(LS_EXPENSES, remainingExpenses);
  if (hasIndexedDB()) {
    try {
      const db = await openDB();
      await idbDeleteExpense(db, id);
    } catch {
      // Mirror already updated
    }
  }
}

export async function persistBudget(totalBudget: number): Promise<void> {
  mirrorLS(LS_BUDGET, totalBudget);
  if (hasIndexedDB()) {
    try {
      const db = await openDB();
      await idbPutKey(db, 'totalBudget', totalBudget);
    } catch {
      // Mirror already updated
    }
  }
}
