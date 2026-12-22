import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { BudgetModal } from './components/BudgetModal';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExpenseModal } from './components/ExpenseModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  loadHostelState,
  persistBudget,
  persistExpense,
  removeExpenseRecord,
} from './storage/hostelDb';
import type { DayGroup, Expense, ExpenseInput, TabId } from './types/expense';
import {
  DEFAULT_BUDGET_PKR,
  addDays,
  addMonths,
  computeBalances,
  formatDisplayDate,
  formatPKR,
  generateId,
  getDailyExpenses,
  getMonthlyExpenses,
  getWeeklyExpenses,
  parseDateStr,
  todayStr,
} from './utils/hostel';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function HostelTrackerApp() {
  const today = todayStr();
  const todayObj = useMemo(() => parseDateStr(today), [today]);

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>('daily');
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [totalBudget, setTotalBudget] = useState<number>(DEFAULT_BUDGET_PKR);

  // Period navigation cursors
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [selectedYear, setSelectedYear] = useState<number>(todayObj.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(todayObj.getMonth());

  // Modals
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Expense | null>(null);

  // Quiet toast
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => setToast(msg), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let active = true;
    loadHostelState().then((state) => {
      if (!active) return;
      setExpenses(state.expenses);
      setTotalBudget(state.totalBudget);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  // Single source of truth projections — zero copying, zero duplication
  const balances = useMemo(
    () => computeBalances(expenses, totalBudget, today),
    [expenses, totalBudget, today],
  );
  const dailyGroup = useMemo(
    () => getDailyExpenses(expenses, selectedDate),
    [expenses, selectedDate],
  );
  const weeklyGroup = useMemo(
    () => getWeeklyExpenses(expenses, selectedDate),
    [expenses, selectedDate],
  );
  const monthlyGroup = useMemo(
    () => getMonthlyExpenses(expenses, selectedYear, selectedMonth),
    [expenses, selectedYear, selectedMonth],
  );

  const openAddExpense = () => {
    setEditingExpense(null);
    setExpenseModalOpen(true);
  };

  const openEditExpense = (expense: Expense) => {
    setEditingExpense(expense);
    setExpenseModalOpen(true);
  };

  const handleSaveExpense = async (input: ExpenseInput, editingId?: string) => {
    const nowIso = new Date().toISOString();
    let savedItem: Expense;
    let nextList: Expense[];

    if (editingId) {
      const prev = expenses.find((e) => e.id === editingId);
      savedItem = {
        id: editingId,
        name: input.name,
        amount: input.amount,
        date: input.date,
        createdAt: prev?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };
      nextList = expenses.map((e) => (e.id === editingId ? savedItem : e));
      showToast(`Updated "${savedItem.name}"`);
    } else {
      savedItem = {
        id: generateId(),
        name: input.name,
        amount: input.amount,
        date: input.date,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      nextList = [savedItem, ...expenses];
      showToast(`Saved "${savedItem.name}" (${formatPKR(savedItem.amount)})`);
    }

    setExpenses(nextList);
    await persistExpense(savedItem, nextList);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    const nextList = expenses.filter((e) => e.id !== target.id);
    setExpenses(nextList);
    setPendingDelete(null);
    await removeExpenseRecord(target.id, nextList);
    showToast(`Deleted "${target.name}"`);
  };

  const handleSaveBudget = async (nextBudget: number) => {
    setTotalBudget(nextBudget);
    await persistBudget(nextBudget);
    showToast(`Budget updated to ${formatPKR(nextBudget)}`);
  };

  const handlePrevPeriod = () => {
    if (activeTab === 'daily') setSelectedDate((d) => addDays(d, -1));
    else if (activeTab === 'weekly') setSelectedDate((d) => addDays(d, -7));
    else {
      const prev = addMonths(selectedYear, selectedMonth, -1);
      setSelectedYear(prev.year);
      setSelectedMonth(prev.month);
    }
  };

  const handleNextPeriod = () => {
    if (activeTab === 'daily') setSelectedDate((d) => addDays(d, 1));
    else if (activeTab === 'weekly') setSelectedDate((d) => addDays(d, 7));
    else {
      const next = addMonths(selectedYear, selectedMonth, 1);
      setSelectedYear(next.year);
      setSelectedMonth(next.month);
    }
  };

  const handleJumpCurrent = () => {
    setSelectedDate(today);
    setSelectedYear(todayObj.getFullYear());
    setSelectedMonth(todayObj.getMonth());
  };

  const defaultExpenseDate =
    activeTab === 'daily'
      ? selectedDate
      : activeTab === 'weekly'
        ? today >= weeklyGroup.start && today <= weeklyGroup.end
          ? today
          : weeklyGroup.start
        : today >= monthlyGroup.start && today <= monthlyGroup.end
          ? today
          : monthlyGroup.start;

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm font-medium text-slate-600">Loading DWM Hesab...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Clean Single-Row Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-4xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/icon.svg" alt="" className="w-8 h-8 rounded-lg shrink-0" />
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              DWM Hesab
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={openAddExpense}
              className="h-10 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 active:scale-[0.99] transition-all whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add Expense
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* 3 Core Balance Cards */}
        <section
          aria-label="Budget summary"
          className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4"
        >
          {/* Total Budget */}
          <div className="col-span-2 sm:col-span-1 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">Total Budget</p>
              <button
                type="button"
                onClick={() => setBudgetModalOpen(true)}
                aria-label="Edit total budget"
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                Edit
              </button>
            </div>
            <p className="mt-1.5 sm:mt-2 text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900">
              {formatPKR(balances.totalBudget)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Total spent: {formatPKR(balances.totalExpenses)}
            </p>
          </div>

          {/* Today's Expenses */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col justify-between">
            <p className="text-xs font-medium text-slate-500">Today&apos;s Expenses</p>
            <p className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold font-mono tabular-nums tracking-tight text-slate-900">
              {formatPKR(balances.todayExpenses)}
            </p>
            <p className="mt-1 text-xs text-slate-500 truncate">
              {formatDisplayDate(today)}
            </p>
          </div>

          {/* Remaining Balance */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col justify-between">
            <p className="text-xs font-medium text-slate-500">Remaining Balance</p>
            <p
              className={`mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold font-mono tabular-nums tracking-tight ${
                balances.remainingBalance < 0 ? 'text-red-700' : 'text-blue-700'
              }`}
            >
              {formatPKR(balances.remainingBalance)}
            </p>
            <p className="mt-1 text-xs text-slate-500 truncate">
              {balances.remainingBalance < 0 ? 'Over budget' : 'Available to spend'}
            </p>
          </div>
        </section>

        {/* ONLY Three Main Tabs: Daily, Weekly, Monthly */}
        <div
          role="tablist"
          aria-label="Expense view"
          className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-xl"
        >
          {(['daily', 'weekly', 'monthly'] as TabId[]).map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab)}
                className={`h-11 text-sm font-semibold rounded-lg transition-colors capitalize ${
                  active
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        {/* Period Navigation & Automatic Total */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrevPeriod}
                aria-label={`Previous ${activeTab === 'daily' ? 'day' : activeTab === 'weekly' ? 'week' : 'month'}`}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="px-2 min-w-[170px] sm:min-w-[200px] text-center">
                <h1 className="text-base font-semibold text-slate-900">
                  {activeTab === 'daily'
                    ? dailyGroup.label
                    : activeTab === 'weekly'
                      ? weeklyGroup.label
                      : monthlyGroup.label}
                </h1>
                <p className="text-xs text-slate-500">
                  {activeTab === 'daily'
                    ? `${dailyGroup.items.length} ${dailyGroup.items.length === 1 ? 'expense' : 'expenses'}`
                    : activeTab === 'weekly'
                      ? `Automatic weekly total · ${weeklyGroup.items.length} ${weeklyGroup.items.length === 1 ? 'expense' : 'expenses'}`
                      : `Automatic monthly total · ${monthlyGroup.items.length} ${monthlyGroup.items.length === 1 ? 'expense' : 'expenses'}`}
                </p>
              </div>

              <button
                type="button"
                onClick={handleNextPeriod}
                aria-label={`Next ${activeTab === 'daily' ? 'day' : activeTab === 'weekly' ? 'week' : 'month'}`}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleJumpCurrent}
                className="h-10 px-3 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap"
              >
                {activeTab === 'daily' ? 'Today' : activeTab === 'weekly' ? 'This Week' : 'This Month'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-4">
              {activeTab === 'monthly' ? (
                <div className="flex items-center gap-2">
                  <label htmlFor="nav-month" className="sr-only">Month</label>
                  <select
                    id="nav-month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(Number(e.target.value))}
                    className="h-10 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {MONTH_NAMES.map((m, idx) => (
                      <option key={m} value={idx}>{m}</option>
                    ))}
                  </select>
                  <label htmlFor="nav-year" className="sr-only">Year</label>
                  <input
                    id="nav-year"
                    type="number"
                    min={1900}
                    max={2200}
                    value={selectedYear}
                    onChange={(e) => {
                      const y = Number(e.target.value);
                      if (Number.isFinite(y) && y >= 1900 && y <= 2200) setSelectedYear(y);
                    }}
                    className="h-10 w-20 px-2.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <label htmlFor="nav-date" className="sr-only">
                    {activeTab === 'daily' ? 'Pick date' : 'Pick week date'}
                  </label>
                  <input
                    id="nav-date"
                    type="date"
                    value={selectedDate}
                    onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                    className="h-10 px-2.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              <div className="text-right">
                <p className="text-[11px] font-medium text-slate-500">
                  {activeTab === 'daily'
                    ? 'Daily Total'
                    : activeTab === 'weekly'
                      ? 'Weekly Total'
                      : 'Monthly Total'}
                </p>
                <p className="text-lg font-bold font-mono tabular-nums text-blue-700">
                  {formatPKR(
                    activeTab === 'daily'
                      ? dailyGroup.total
                      : activeTab === 'weekly'
                        ? weeklyGroup.total
                        : monthlyGroup.total,
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Expense List */}
          {activeTab === 'daily' && (
            <ExpenseFlatList
              items={dailyGroup.items}
              emptyText={`No expenses recorded for ${dailyGroup.label}.`}
              onAdd={openAddExpense}
              onEdit={openEditExpense}
              onDelete={setPendingDelete}
            />
          )}

          {activeTab === 'weekly' && (
            <GroupedExpenseList
              groups={weeklyGroup.byDay}
              emptyText={`No expenses recorded during ${weeklyGroup.label}.`}
              onAdd={openAddExpense}
              onEdit={openEditExpense}
              onDelete={setPendingDelete}
            />
          )}

          {activeTab === 'monthly' && (
            <GroupedExpenseList
              groups={monthlyGroup.byDay}
              emptyText={`No expenses recorded in ${monthlyGroup.label}.`}
              onAdd={openAddExpense}
              onEdit={openEditExpense}
              onDelete={setPendingDelete}
            />
          )}
        </section>

        <p className="text-center text-xs text-slate-500 pb-4">
          All expenses are saved permanently on this device until you manually delete them.
        </p>
      </main>

      {/* Modals */}
      <ExpenseModal
        open={expenseModalOpen}
        defaultDate={defaultExpenseDate}
        editingExpense={editingExpense}
        onSave={handleSaveExpense}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditingExpense(null);
        }}
      />

      <BudgetModal
        open={budgetModalOpen}
        currentBudget={totalBudget}
        onSave={handleSaveBudget}
        onClose={() => setBudgetModalOpen(false)}
      />

      <ConfirmDeleteModal
        expense={pendingDelete}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      {/* Quiet Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-4 z-50 max-w-xs flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-900 bg-white border border-slate-200 rounded-lg shadow-md"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
          <span className="truncate">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

const ExpenseRow: React.FC<{
  expense: Expense;
  showDate?: boolean;
  onEdit: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
}> = ({ expense, showDate = false, onEdit, onDelete }) => (
  <li className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors">
    <div className="min-w-0">
      <p className="text-sm font-medium text-slate-900 truncate">{expense.name}</p>
      {showDate && (
        <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-500">
          {formatDisplayDate(expense.date)}
        </p>
      )}
    </div>

    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
      <span className="text-sm font-semibold font-mono tabular-nums text-slate-900">
        {formatPKR(expense.amount)}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onEdit(expense)}
          aria-label={`Edit ${expense.name}`}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
        >
          <Pencil className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onDelete(expense)}
          aria-label={`Delete ${expense.name}`}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  </li>
);

const ExpenseFlatList: React.FC<{
  items: Expense[];
  emptyText: string;
  onAdd: () => void;
  onEdit: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
}> = ({ items, emptyText, onAdd, onEdit, onDelete }) => {
  if (items.length === 0) {
    return (
      <div className="px-6 py-12 text-center">
        <p className="text-sm text-slate-600">{emptyText}</p>
        <button
          type="button"
          onClick={onAdd}
          className="mt-4 h-10 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add Expense
        </button>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((item) => (
        <ExpenseRow
          key={item.id}
          expense={item}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </ul>
  );
};

const GroupedExpenseList: React.FC<{
  groups: DayGroup[];
  emptyText: string;
  onAdd: () => void;
  onEdit: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
}> = ({ groups, emptyText, onAdd, onEdit, onDelete }) => {
  if (groups.length === 0) {
    return (
      <div className="px-6 py-12 text-center">
        <p className="text-sm text-slate-600">{emptyText}</p>
        <button
          type="button"
          onClick={onAdd}
          className="mt-4 h-10 px-4 inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add Expense
        </button>
      </div>
    );
  }
  return (
    <div className="divide-y divide-slate-200">
      {groups.map((group) => (
        <div key={group.date}>
          <div className="px-4 sm:px-5 py-2.5 bg-slate-50 flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700">{group.label}</span>
            <span className="font-mono font-semibold tabular-nums text-slate-700">
              {formatPKR(group.total)}
            </span>
          </div>
          <ul className="divide-y divide-slate-100">
            {group.items.map((item) => (
              <ExpenseRow
                key={item.id}
                expense={item}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <HostelTrackerApp />
    </ErrorBoundary>
  );
}
