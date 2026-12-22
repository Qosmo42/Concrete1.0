import React, { useMemo, useState } from 'react';
import { useLifeOS } from '../context/LifeOSContext';
import { CURRENCY_META, formatCurrency } from '../data/initialData';
import { FinancialAccount, TransactionItem } from '../types';

type FinanceSubTab = 'transactions' | 'budgets' | 'accounts';

export function FinanceScreen() {
  const {
    state,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    addBudget,
    updateBudget,
    deleteBudget,
    addAccount,
    updateAccount,
    deleteAccount,
    payCreditCardBill,
  } = useLifeOS();

  const todayIso = new Date().toISOString().slice(0, 10);

  const [subTab, setSubTab] = useState<FinanceSubTab>('transactions');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [accFilter, setAccFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'newest' | 'highest' | 'lowest'>('newest');
  const [page, setPage] = useState(1);
  const [budgetPeriod, setBudgetPeriod] = useState<'Monthly' | 'Yearly'>('Monthly');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Transaction Modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [txType, setTxType] = useState<'Expense' | 'Income' | 'Transfer'>('Expense');
  const [txAmount, setTxAmount] = useState('');
  const [txTitle, setTxTitle] = useState('');
  const [txSubtitle, setTxSubtitle] = useState('');
  const [txCategory, setTxCategory] = useState('Food & Dining');
  const [txAccount, setTxAccount] = useState(state.accounts[0]?.name || 'Primary Account');
  const [txDate, setTxDate] = useState(todayIso);
  const [txMethod, setTxMethod] = useState('UPI / GPay');
  const [txSaving, setTxSaving] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  // Budget Modal (Create & Edit)
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [budgetName, setBudgetName] = useState('Healthcare');
  const [budgetLimit, setBudgetLimit] = useState('25000');
  const [budgetThreshold, setBudgetThreshold] = useState(85);
  const [budgetSaving, setBudgetSaving] = useState(false);
  const [budgetError, setBudgetError] = useState<string | null>(null);

  // Account Modal (Create & Edit)
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<FinancialAccount['type']>('Bank Account');
  const [accBalance, setAccBalance] = useState('50000');
  const [accSaving, setAccSaving] = useState(false);
  const [accError, setAccError] = useState<string | null>(null);

  const currency = state.settings.currency;
  const symbol = CURRENCY_META[currency]?.symbol || '₹';

  const incomeCount = useMemo(
    () => state.transactions.filter((t) => t.type === 'Income').length,
    [state.transactions]
  );
  const expenseCount = useMemo(
    () => state.transactions.filter((t) => t.type === 'Expense').length,
    [state.transactions]
  );
  const totalIncome = useMemo(
    () => state.transactions.filter((t) => t.type === 'Income').reduce((s, t) => s + t.amount, 0),
    [state.transactions]
  );
  const totalExpenses = useMemo(
    () => state.transactions.filter((t) => t.type === 'Expense').reduce((s, t) => s + t.amount, 0),
    [state.transactions]
  );
  const netFlow = totalIncome - totalExpenses;
  const savingsRate = totalIncome > 0 ? Math.round((netFlow / totalIncome) * 100) : 0;

  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = state.transactions.filter((t) => {
      if (catFilter !== 'All' && t.category !== catFilter) return false;
      if (accFilter !== 'All' && !t.account.toLowerCase().includes(accFilter.toLowerCase())) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.subtitle.toLowerCase().includes(q)) return false;
      return true;
    });
    if (sortBy === 'highest') return [...list].sort((a, b) => b.amount - a.amount);
    if (sortBy === 'lowest') return [...list].sort((a, b) => a.amount - b.amount);
    return [...list].sort((a, b) => b.date.localeCompare(a.date));
  }, [state.transactions, search, catFilter, accFilter, sortBy]);

  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(filteredTx.length / pageSize));
  const pagedTx = filteredTx.slice((page - 1) * pageSize, page * pageSize);

  const totalBudgetLimit = useMemo(() => state.budgets.reduce((s, b) => s + b.limit, 0), [state.budgets]);
  const totalBudgetSpent = useMemo(() => state.budgets.reduce((s, b) => s + b.spent, 0), [state.budgets]);
  const budgetFactor = budgetPeriod === 'Yearly' ? 12 : 1;
  const budgetUtilization =
    totalBudgetLimit > 0 ? Math.min(100, Math.round((totalBudgetSpent / totalBudgetLimit) * 1000) / 10) : 0;

  const totalLiquidAssets = useMemo(
    () => state.accounts.filter((a) => a.balance >= 0).reduce((s, a) => s + a.balance, 0),
    [state.accounts]
  );
  const totalCreditOwed = useMemo(
    () => Math.abs(state.accounts.filter((a) => a.balance < 0).reduce((s, a) => s + a.balance, 0)),
    [state.accounts]
  );

  const openAddTx = () => {
    setEditingTxId(null);
    setTxType('Expense');
    setTxAmount('');
    setTxTitle('');
    setTxSubtitle('');
    setTxCategory('Food & Dining');
    setTxAccount(state.accounts[0]?.name || 'Primary Account');
    setTxDate(todayIso);
    setTxMethod('UPI / GPay');
    setTxError(null);
    setTxModalOpen(true);
  };

  const openEditTx = (tx: TransactionItem) => {
    setEditingTxId(tx.id);
    setTxType(tx.type);
    setTxAmount(String(tx.amount));
    setTxTitle(tx.title);
    setTxSubtitle(tx.subtitle);
    setTxCategory(tx.category);
    setTxAccount(tx.account);
    setTxDate(tx.date);
    setTxMethod(tx.paymentMethod || 'UPI / GPay');
    setTxError(null);
    setTxModalOpen(true);
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.abs(Number(txAmount)) || 0;
    if (!txTitle.trim() || amt <= 0) {
      setTxError('Please provide a description and valid amount.');
      return;
    }

    setTxSaving(true);
    setTxError(null);
    const res = editingTxId
      ? await updateTransaction(editingTxId, {
          title: txTitle.trim(),
          subtitle: txSubtitle.trim() || 'Updated entry',
          category: txCategory,
          account: txAccount,
          date: txDate,
          type: txType,
          amount: amt,
          paymentMethod: txMethod,
        })
      : await addTransaction({
          title: txTitle.trim(),
          subtitle: txSubtitle.trim() || `${txMethod} transaction`,
          category: txCategory,
          account: txAccount,
          date: txDate,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          type: txType,
          amount: amt,
          paymentMethod: txMethod,
        });

    setTxSaving(false);
    if (res.error) {
      setTxError(res.error);
      return;
    }
    setTxModalOpen(false);
  };

  const handleExportCSV = () => {
    const headers = ['Date', 'Title', 'Subtitle', 'Category', 'Account', 'Type', 'Amount'];
    const rows = state.transactions.map((t) => [
      t.date,
      `"${t.title}"`,
      `"${t.subtitle}"`,
      `"${t.category}"`,
      `"${t.account}"`,
      t.type,
      t.amount,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LifeOS_Financial_Statement_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setToastMsg('Exported CSV statement.');
    setTimeout(() => setToastMsg(null), 2500);
  };

  const openCreateBudget = () => {
    setEditingBudgetId(null);
    setBudgetName('Healthcare');
    setBudgetLimit('25000');
    setBudgetThreshold(85);
    setBudgetError(null);
    setBudgetModalOpen(true);
  };

  const openEditBudget = (b: (typeof state.budgets)[number]) => {
    setEditingBudgetId(b.id);
    setBudgetName(b.name);
    setBudgetLimit(String(b.limit));
    setBudgetThreshold(b.alertThreshold);
    setBudgetError(null);
    setBudgetModalOpen(true);
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const lim = Math.abs(Number(budgetLimit)) || 0;
    if (lim <= 0) {
      setBudgetError('Please enter a valid positive limit.');
      return;
    }
    setBudgetSaving(true);
    setBudgetError(null);
    const res = editingBudgetId
      ? await updateBudget(editingBudgetId, {
          name: budgetName,
          limit: lim,
          alertThreshold: budgetThreshold,
        })
      : await addBudget({
          name: budgetName,
          subtitle: 'Custom Category Allocation',
          icon: 'category',
          spent: 0,
          limit: lim,
          alertThreshold: budgetThreshold,
          tone: 'primary',
        });
    setBudgetSaving(false);
    if (res.error) {
      setBudgetError(res.error);
      return;
    }
    setBudgetModalOpen(false);
  };

  const openCreateAccount = () => {
    setEditingAccountId(null);
    setAccName('');
    setAccType('Bank Account');
    setAccBalance('50000');
    setAccError(null);
    setAccountModalOpen(true);
  };

  const openEditAccount = (acc: FinancialAccount) => {
    setEditingAccountId(acc.id);
    setAccName(acc.name);
    setAccType(acc.type);
    setAccBalance(String(Math.abs(acc.balance)));
    setAccError(null);
    setAccountModalOpen(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) {
      setAccError('Please enter an account name.');
      return;
    }
    const rawBal = Number(accBalance) || 0;
    const bal = accType === 'Credit Card' ? -Math.abs(rawBal) : rawBal;
    setAccSaving(true);
    setAccError(null);

    const res = editingAccountId
      ? await updateAccount(editingAccountId, {
          name: accName.trim(),
          type: accType,
          balance: bal,
          icon: accType === 'Credit Card' ? 'credit_card' : accType === 'Investment' ? 'trending_up' : 'account_balance',
        })
      : await addAccount({
          name: accName.trim(),
          type: accType,
          identifier: `${accType} · *${Math.floor(1000 + Math.random() * 9000)}`,
          balance: bal,
          limit: accType === 'Credit Card' ? 300000 : undefined,
          currency,
          lastActivity: 'Just now',
          icon: accType === 'Credit Card' ? 'credit_card' : accType === 'Investment' ? 'trending_up' : 'account_balance',
        });

    setAccSaving(false);
    if (res.error) {
      setAccError(res.error);
      return;
    }
    setAccName('');
    setAccountModalOpen(false);
  };

  return (
    <div className="flex flex-col w-full">
      {toastMsg && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-primary-fixed text-on-primary-fixed text-sm font-medium flex items-center justify-between">
          <span>{toastMsg}</span>
          <button type="button" onClick={() => setToastMsg(null)}>
            <span className="material-symbols-outlined text-sm">close</span>
          </button>
        </div>
      )}

      {/* Header + Sub-Tab Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-on-surface tracking-tight">
            {subTab === 'transactions' ? 'Financial Command' : 'Budgets & Financial Accounts'}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            {subTab === 'transactions'
              ? 'Monitor cash flow, track accounts, and analyze spending across all portfolios.'
              : 'Control spending limits and monitor your liquid capital across accounts.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex bg-surface-container-high p-1 rounded-xl">
            {(
              [
                { id: 'transactions', label: 'Transactions' },
                { id: 'budgets', label: 'Budgets' },
                { id: 'accounts', label: 'Accounts' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  subTab === t.id
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {subTab === 'transactions' && (
            <>
              <button
                type="button"
                onClick={openAddTx}
                className="flex items-center gap-2 bg-primary text-on-primary px-4 py-2.5 rounded-xl text-sm font-semibold shadow-[0_4px_20px_-2px_rgba(79,70,229,0.2)] hover:bg-primary-container transition-all cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">add</span>
                <span>Add Transaction</span>
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                className="flex items-center gap-2 bg-surface-container-high text-on-surface px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-surface-variant transition-all cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">download</span>
                <span>Export CSV</span>
              </button>
            </>
          )}

          {subTab === 'budgets' && (
            <button
              type="button"
              onClick={openCreateBudget}
              className="flex items-center gap-2 bg-primary hover:bg-primary-container text-on-primary px-4 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-[0_4px_20px_-2px_rgba(79,70,229,0.2)] cursor-pointer"
            >
              <span className="material-symbols-outlined text-lg">add</span>
              <span>Create Budget</span>
            </button>
          )}

          {subTab === 'accounts' && (
            <button
              type="button"
              onClick={openCreateAccount}
              className="flex items-center gap-2 bg-primary hover:bg-primary-container text-on-primary px-4 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-[0_4px_20px_-2px_rgba(79,70,229,0.2)] cursor-pointer"
            >
              <span className="material-symbols-outlined text-lg">add</span>
              <span>Add Account</span>
            </button>
          )}
        </div>
      </div>

      {/* ==================== TAB 1: TRANSACTIONS ==================== */}
      {subTab === 'transactions' && (
        <>
          <div className="mb-5 px-4 py-2.5 rounded-xl bg-surface-container-low text-xs text-on-surface-variant flex items-center gap-2">
            <span className="material-symbols-outlined text-base text-primary">info</span>
            <span>
              Expenses automatically update matching <strong className="text-on-surface">Budgets</strong> and adjust the selected{' '}
              <strong className="text-on-surface">Account</strong> balance.
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6 mb-8">
            <div className="bg-surface-container-lowest rounded-xl p-6 shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex flex-col justify-between">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-medium text-on-surface-variant uppercase tracking-wider">Total Income</span>
                <div className="w-10 h-10 rounded-xl bg-primary-container/20 flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined material-symbols-filled">trending_up</span>
                </div>
              </div>
              <div>
                <div className="font-display text-[28px] font-semibold text-on-surface font-financial-tabular">
                  {formatCurrency(totalIncome, currency)}
                </div>
                <div className="flex items-center gap-1 mt-1 text-xs">
                  <span className="text-emerald-600 font-semibold flex items-center tabular-nums">
                    {incomeCount} {incomeCount === 1 ? 'entry' : 'entries'}
                  </span>
                  <span className="text-outline">recorded</span>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-xl p-6 shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex flex-col justify-between">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-medium text-on-surface-variant uppercase tracking-wider">Total Expenses</span>
                <div className="w-10 h-10 rounded-xl bg-error-container flex items-center justify-center text-error">
                  <span className="material-symbols-outlined material-symbols-filled">trending_down</span>
                </div>
              </div>
              <div>
                <div className="font-display text-[28px] font-semibold text-on-surface font-financial-tabular">
                  {formatCurrency(totalExpenses, currency)}
                </div>
                <div className="flex items-center gap-1 mt-1 text-xs">
                  <span className="text-on-surface-variant font-semibold flex items-center tabular-nums">
                    {expenseCount} {expenseCount === 1 ? 'entry' : 'entries'}
                  </span>
                  <span className="text-outline">recorded</span>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-xl p-6 shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex flex-col justify-between">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-medium text-on-surface-variant uppercase tracking-wider">Net Cash Flow</span>
                <div className="w-10 h-10 rounded-xl bg-secondary-fixed flex items-center justify-center text-secondary">
                  <span className="material-symbols-outlined material-symbols-filled">account_balance_wallet</span>
                </div>
              </div>
              <div>
                <div className="font-display text-[28px] font-semibold text-secondary font-financial-tabular">
                  {formatCurrency(netFlow, currency, true)}
                </div>
                <div className="flex items-center gap-1 mt-1 text-xs">
                  <span className="text-emerald-600 font-semibold flex items-center gap-0.5">
                    <span className="material-symbols-outlined text-sm">check_circle</span> Healthy
                  </span>
                  <span className="text-outline tabular-nums">{savingsRate}% savings rate</span>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-xl p-6 shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex flex-col justify-between">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-medium text-on-surface-variant uppercase tracking-wider">Account Balances</span>
                <div className="w-10 h-10 rounded-xl bg-tertiary-fixed flex items-center justify-center text-tertiary">
                  <span className="material-symbols-outlined material-symbols-filled">wallet</span>
                </div>
              </div>
              <div className="flex flex-col gap-1 text-xs">
                {state.accounts.slice(0, 3).map((acc) => (
                  <div key={acc.id} className="flex justify-between items-center">
                    <span className="text-on-surface-variant truncate mr-2">{acc.name}:</span>
                    <span className={`font-financial-tabular font-semibold ${acc.balance < 0 ? 'text-error' : ''}`}>
                      {formatCurrency(acc.balance, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="bg-surface-container-low rounded-xl p-4 mb-6 flex flex-col lg:flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto flex-1">
              <div className="flex items-center gap-2 bg-surface-container-lowest px-4 py-2 rounded-xl flex-1 min-w-[220px]">
                <span className="material-symbols-outlined text-outline">search</span>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search transactions, payees..."
                  className="bg-transparent border-none outline-none w-full text-sm text-on-surface placeholder:text-outline"
                />
              </div>
              <select
                value={catFilter}
                onChange={(e) => {
                  setCatFilter(e.target.value);
                  setPage(1);
                }}
                className="bg-surface-container-lowest text-on-surface text-xs font-medium px-4 py-2.5 rounded-xl border-none outline-none cursor-pointer"
              >
                <option value="All">All Categories</option>
                <option value="Salary & Inflow">Salary &amp; Inflow</option>
                <option value="Food & Dining">Food &amp; Dining</option>
                <option value="Tech & Gadgets">Tech &amp; Gadgets</option>
                <option value="Investments">Investments</option>
                <option value="Utilities & Bills">Utilities &amp; Bills</option>
              </select>
              <select
                value={accFilter}
                onChange={(e) => {
                  setAccFilter(e.target.value);
                  setPage(1);
                }}
                className="bg-surface-container-lowest text-on-surface text-xs font-medium px-4 py-2.5 rounded-xl border-none outline-none cursor-pointer"
              >
                <option value="All">All Accounts</option>
                {state.accounts.map((a) => (
                  <option key={a.id} value={a.name.split(' ')[0]}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'highest' | 'lowest')}
              className="bg-surface-container-lowest text-on-surface text-xs font-medium px-4 py-2.5 rounded-xl border-none outline-none cursor-pointer self-end lg:self-auto"
            >
              <option value="newest">Sort: Newest First</option>
              <option value="highest">Sort: Highest Amount</option>
              <option value="lowest">Sort: Lowest Amount</option>
            </select>
          </div>

          {/* Transaction Ledger Table */}
          <div className="bg-surface-container-lowest rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] overflow-hidden mb-8">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-low text-on-surface-variant text-xs uppercase tracking-wider">
                    <th className="py-4 px-5 font-semibold">Transaction</th>
                    <th className="py-4 px-5 font-semibold">Category</th>
                    <th className="py-4 px-5 font-semibold">Account</th>
                    <th className="py-4 px-5 font-semibold">Date &amp; Time</th>
                    <th className="py-4 px-5 font-semibold">Type</th>
                    <th className="py-4 px-5 font-semibold text-right">Amount</th>
                    <th className="py-4 px-5 font-semibold text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container">
                  {pagedTx.map((tx) => {
                    const isTransfer = tx.type === 'Transfer';
                    const isIncome = tx.type === 'Income';
                    return (
                      <tr
                        key={tx.id}
                        className={`hover:bg-surface-container-low/70 transition-colors ${
                          isTransfer ? 'bg-secondary-fixed/15' : ''
                        }`}
                      >
                        <td className="py-4 px-5">
                          <div className="font-semibold text-sm text-on-surface">{tx.title}</div>
                          <div className="text-xs text-outline">{tx.subtitle}</div>
                        </td>
                        <td className="py-4 px-5 text-xs font-medium text-on-surface-variant">
                          {tx.category}
                        </td>
                        <td className="py-4 px-5 text-xs text-on-surface-variant">{tx.account}</td>
                        <td className="py-4 px-5 text-xs text-outline tabular-nums">
                          {tx.date} · {tx.time}
                        </td>
                        <td className="py-4 px-5">
                          <span
                            className={`text-xs font-semibold flex items-center gap-1 ${
                              isIncome ? 'text-emerald-600' : isTransfer ? 'text-secondary' : 'text-error'
                            }`}
                          >
                            <span className="material-symbols-outlined text-sm">
                              {isIncome ? 'arrow_downward' : isTransfer ? 'swap_horiz' : 'arrow_upward'}
                            </span>
                            {tx.type}
                          </span>
                        </td>
                        <td
                          className={`py-4 px-5 text-right font-financial-tabular font-semibold text-sm ${
                            isIncome ? 'text-emerald-600' : isTransfer ? 'text-secondary' : 'text-on-surface'
                          }`}
                        >
                          {isIncome
                            ? formatCurrency(tx.amount, currency, true)
                            : isTransfer
                            ? formatCurrency(tx.amount, currency)
                            : formatCurrency(-tx.amount, currency)}
                        </td>
                        <td className="py-4 px-5 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditTx(tx)}
                              className="p-1.5 rounded hover:bg-surface-container text-on-surface-variant cursor-pointer"
                              title="Edit transaction"
                            >
                              <span className="material-symbols-outlined text-base">edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteTransaction(tx.id)}
                              className="p-1.5 rounded hover:bg-error-container/30 text-error cursor-pointer"
                              title="Delete transaction"
                            >
                              <span className="material-symbols-outlined text-base">delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {pagedTx.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-sm text-outline">
                        <div>No transactions match your filters.</div>
                        {(search !== '' || catFilter !== 'All' || accFilter !== 'All') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearch('');
                              setCatFilter('All');
                              setAccFilter('All');
                              setPage(1);
                            }}
                            className="mt-2 text-xs font-semibold text-primary hover:underline cursor-pointer"
                          >
                            Reset Filters
                          </button>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-3.5 bg-surface-container-low flex items-center justify-between text-xs text-on-surface-variant">
              <span className="tabular-nums">
                Showing {pagedTx.length} of {filteredTx.length} transactions
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded-lg bg-surface-container-lowest disabled:opacity-50 cursor-pointer"
                >
                  Previous
                </button>
                <span className="font-semibold tabular-nums">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 rounded-lg bg-surface-container-lowest disabled:opacity-50 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ==================== TAB 2: BUDGETS ==================== */}
      {subTab === 'budgets' && (
        <div className="flex flex-col gap-6">
          <div className="px-4 py-2.5 rounded-xl bg-surface-container-low text-xs text-on-surface-variant flex items-center gap-2">
            <span className="material-symbols-outlined text-base text-primary">info</span>
            <span>
              Switch between <strong className="text-on-surface">Monthly</strong> and <strong className="text-on-surface">Yearly</strong> views below. Cards highlight when spending crosses your alert threshold.
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-surface-container-lowest p-6 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)]">
              <div className="flex items-center justify-between text-on-surface-variant mb-4">
                <span className="text-xs font-medium uppercase tracking-wider">Total {budgetPeriod} Budget</span>
                <span className="p-2 rounded-full bg-surface-container text-primary material-symbols-outlined text-lg">
                  account_balance_wallet
                </span>
              </div>
              <div className="font-display text-[28px] font-semibold text-on-surface font-financial-tabular">
                {formatCurrency(totalBudgetLimit * budgetFactor, currency)}
              </div>
              <span className="text-xs text-on-surface-variant mt-1 block">
                Allocated across {state.budgets.length} categories
              </span>
            </div>

            <div className="bg-surface-container-lowest p-6 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)]">
              <div className="flex items-center justify-between text-on-surface-variant mb-4">
                <span className="text-xs font-medium uppercase tracking-wider">Total Spent</span>
                <span className="p-2 rounded-full bg-error-container text-error material-symbols-outlined text-lg">
                  trending_up
                </span>
              </div>
              <div className="font-display text-[28px] font-semibold text-on-surface font-financial-tabular">
                {formatCurrency(totalBudgetSpent * budgetFactor, currency)}
              </div>
              <span className="text-xs text-outline font-medium mt-1 block">Across tracked categories</span>
            </div>

            <div className="bg-surface-container-lowest p-6 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)]">
              <div className="flex items-center justify-between text-on-surface-variant mb-4">
                <span className="text-xs font-medium uppercase tracking-wider">Remaining Budget</span>
                <span className="p-2 rounded-full bg-secondary-fixed text-secondary material-symbols-outlined text-lg">
                  savings
                </span>
              </div>
              <div className="font-display text-[28px] font-semibold text-on-surface font-financial-tabular">
                {formatCurrency(Math.max(0, (totalBudgetLimit - totalBudgetSpent) * budgetFactor), currency)}
              </div>
              <span className="text-xs text-secondary font-medium mt-1 block">Safe-to-spend buffer</span>
            </div>

            <div className="bg-surface-container-lowest p-6 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)]">
              <div className="flex items-center justify-between text-on-surface-variant mb-4">
                <span className="text-xs font-medium uppercase tracking-wider">Utilization Rate</span>
                <span className="p-2 rounded-full bg-surface-container text-primary material-symbols-outlined text-lg">
                  donut_large
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-display text-[28px] font-semibold text-on-surface font-financial-tabular">
                  {budgetUtilization}%
                </span>
                <span className="text-xs text-on-surface-variant">Optimal pace</span>
              </div>
              <div className="w-full bg-surface-container-high h-2 rounded-full mt-3 overflow-hidden">
                <div className="bg-primary h-full rounded-full" style={{ width: `${budgetUtilization}%` }} />
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low p-6 sm:p-8 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)]">
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-display text-xl font-semibold text-on-surface">Category Allocations</h2>
              <div className="flex items-center gap-2">
                {(['Monthly', 'Yearly'] as const).map((period) => (
                  <button
                    key={period}
                    type="button"
                    onClick={() => setBudgetPeriod(period)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-all ${
                      budgetPeriod === period
                        ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                        : 'text-on-surface-variant hover:bg-surface-container'
                    }`}
                  >
                    {period}
                  </button>
                ))}
              </div>
            </div>

            {state.budgets.length === 0 && (
              <div className="bg-surface-container-lowest p-8 rounded-xl text-center">
                <p className="text-sm text-on-surface-variant mb-3">No category budgets configured yet.</p>
                <button
                  type="button"
                  onClick={openCreateBudget}
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                >
                  + Create Budget
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {state.budgets.map((b) => {
                const spent = b.spent * budgetFactor;
                const limit = b.limit * budgetFactor;
                const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 1000) / 10) : 0;
                const isDanger = pct >= b.alertThreshold;
                const rem = Math.max(0, limit - spent);
                return (
                  <div key={b.id} className="bg-surface-container-lowest p-6 rounded-xl shadow-sm flex flex-col justify-between">
                    <div className="flex justify-between items-start mb-4 gap-2">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                            isDanger ? 'bg-error-container text-error' : 'bg-tertiary-fixed text-tertiary'
                          }`}
                        >
                          <span className="material-symbols-outlined">{b.icon}</span>
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-display text-base font-semibold text-on-surface">{b.name}</h3>
                            {isDanger && (
                              <span className="px-1.5 py-0.5 bg-error-container text-error text-[10px] rounded font-semibold">
                                {pct >= 95 ? 'Exceeding Soon' : 'Near Limit'}
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-on-surface-variant">{b.subtitle}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-financial-tabular font-semibold text-on-surface">
                          {formatCurrency(spent, currency)} / {formatCurrency(limit, currency)}
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditBudget(b)}
                          className="p-1 rounded hover:bg-surface-container text-on-surface-variant cursor-pointer"
                          title="Edit budget"
                        >
                          <span className="material-symbols-outlined text-sm">edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteBudget(b.id)}
                          className="p-1 rounded hover:bg-error-container/30 text-error cursor-pointer"
                          title="Delete budget"
                        >
                          <span className="material-symbols-outlined text-sm">delete</span>
                        </button>
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-xs mb-1.5 font-financial-tabular">
                        <span className="text-on-surface-variant">Spent: {formatCurrency(spent, currency)}</span>
                        <span className={`font-medium ${isDanger ? 'text-error' : 'text-secondary'}`}>
                          Rem: {formatCurrency(rem, currency)}
                        </span>
                      </div>
                      <div className="w-full bg-surface-container-high h-2.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${isDanger ? 'bg-error' : 'bg-primary'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: ACCOUNTS ==================== */}
      {subTab === 'accounts' && (
        <div className="flex flex-col gap-6">
          <div className="px-4 py-2.5 rounded-xl bg-surface-container-low text-xs text-on-surface-variant flex items-center gap-2">
            <span className="material-symbols-outlined text-base text-primary">info</span>
            <span>
              Track checking, savings, investments, and credit cards. Use <strong className="text-on-surface">Pay Bill</strong> on a credit card to settle its balance from your primary bank account.
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-surface-container-lowest p-6 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)]">
              <span className="text-xs font-medium uppercase tracking-wider text-on-surface-variant">
                Total Liquid Assets
              </span>
              <div className="font-display text-[28px] font-semibold text-on-surface font-financial-tabular mt-2">
                {formatCurrency(totalLiquidAssets, currency)}
              </div>
              <span className="text-xs text-secondary font-medium mt-1 block">
                Across {state.accounts.length} connected accounts
              </span>
            </div>

            <div className="bg-surface-container-lowest p-6 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)]">
              <span className="text-xs font-medium uppercase tracking-wider text-on-surface-variant">
                Total Credit Owed
              </span>
              <div className="font-display text-[28px] font-semibold text-error font-financial-tabular mt-2">
                {formatCurrency(totalCreditOwed, currency)}
              </div>
              <span className="text-xs text-on-surface-variant mt-1 block">Due in 14 days</span>
            </div>

            <div className="bg-surface-container-lowest p-6 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)]">
              <span className="text-xs font-medium uppercase tracking-wider text-on-surface-variant">
                Net Balance Available
              </span>
              <div className="font-display text-[28px] font-semibold text-primary font-financial-tabular mt-2">
                {formatCurrency(totalLiquidAssets - totalCreditOwed, currency)}
              </div>
              <span className="text-xs text-primary font-medium mt-1 block">Fully reconciled today</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {state.accounts.map((acc) => {
              const isCard = acc.type === 'Credit Card';
              const owed = acc.balance < 0;
              return (
                <div
                  key={acc.id}
                  className="bg-surface-container-lowest p-6 rounded-xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] flex flex-col justify-between"
                >
                  <div>
                    <div className="flex justify-between items-start mb-4">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                            owed
                              ? 'bg-error-container text-error'
                              : acc.type === 'Investment'
                              ? 'bg-secondary-fixed text-secondary'
                              : 'bg-primary-container text-on-primary-container'
                          }`}
                        >
                          <span className="material-symbols-outlined">{acc.icon}</span>
                        </div>
                        <div>
                          <h3 className="font-display text-base font-semibold text-on-surface">{acc.name}</h3>
                          <span className="text-[11px] text-on-surface-variant uppercase tracking-wider">
                            {acc.identifier}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 bg-surface-container text-on-surface-variant text-[11px] rounded font-medium">
                          {currency}
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditAccount(acc)}
                          className="p-1 rounded hover:bg-surface-container text-on-surface-variant cursor-pointer"
                          title="Edit account"
                        >
                          <span className="material-symbols-outlined text-sm">edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteAccount(acc.id)}
                          className="p-1 rounded hover:bg-error-container/30 text-error cursor-pointer"
                          title="Delete account"
                        >
                          <span className="material-symbols-outlined text-sm">delete</span>
                        </button>
                      </div>
                    </div>
                    <div className="my-4">
                      <span className="text-xs text-on-surface-variant block">
                        {owed ? 'Current Outstanding' : acc.type === 'Investment' ? 'Portfolio Balance' : 'Available Balance'}
                      </span>
                      <span
                        className={`font-display text-[28px] font-semibold font-financial-tabular ${
                          owed ? 'text-error' : 'text-on-surface'
                        }`}
                      >
                        {owed ? formatCurrency(Math.abs(acc.balance), currency) : formatCurrency(acc.balance, currency)}
                      </span>
                    </div>
                  </div>
                  <div className="pt-4 border-t border-surface-container flex justify-between items-center text-xs">
                    <span className="text-on-surface-variant">
                      {acc.limit ? `Limit: ${formatCurrency(acc.limit, currency)}` : `Last activity: ${acc.lastActivity}`}
                    </span>
                    {isCard && owed ? (
                      <button
                        type="button"
                        onClick={() => payCreditCardBill(acc.id)}
                        className="text-primary font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        Pay Bill <span className="material-symbols-outlined text-sm">arrow_forward</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAccFilter(acc.name.split(' ')[0]);
                          setSubTab('transactions');
                        }}
                        className="text-primary font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        View Activity <span className="material-symbols-outlined text-sm">arrow_forward</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {state.accounts.length === 0 && (
            <div className="bg-surface-container-lowest p-8 rounded-xl text-center shadow-[0_4px_20px_-2px_rgba(79,70,229,0.04)]">
              <p className="text-sm text-on-surface-variant mb-3">No financial accounts added yet.</p>
              <button
                type="button"
                onClick={openCreateAccount}
                className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
              >
                + Add Account
              </button>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Transaction Modal */}
      {txModalOpen && (
        <div className="fixed inset-0 bg-inverse-surface/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden border border-outline-variant/20">
            <div className="flex items-center justify-between px-6 py-5 border-b border-surface-container">
              <h2 className="font-display text-lg font-semibold text-on-surface">
                {editingTxId ? 'Edit Transaction' : 'Record New Transaction'}
              </h2>
              <button
                type="button"
                onClick={() => setTxModalOpen(false)}
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>
            <form onSubmit={handleSaveTx} className="p-6 flex flex-col gap-4">
              {txError && (
                <div className="px-4 py-3 rounded-xl bg-error-container text-on-error-container text-xs font-medium flex items-center gap-2">
                  <span className="material-symbols-outlined text-base">error</span>
                  <span>{txError}</span>
                </div>
              )}
              <div className="flex bg-surface-container p-1 rounded-xl">
                {(['Expense', 'Income', 'Transfer'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTxType(t)}
                    className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      txType === t ? 'bg-surface-container-lowest text-on-surface shadow-sm' : 'text-on-surface-variant'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div>
                <label className="text-xs font-medium text-on-surface-variant block mb-1">Amount ({symbol})</label>
                <div className="relative flex items-center">
                  <span className="absolute left-4 font-display text-lg text-outline">{symbol}</span>
                  <input
                    type="number"
                    required
                    min="1"
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-surface-container-low rounded-xl py-3 pl-10 pr-4 font-display text-xl font-semibold text-on-surface outline-none focus:ring-2 focus:ring-primary/50"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-on-surface-variant block mb-1">Description / Payee</label>
                <input
                  type="text"
                  required
                  value={txTitle}
                  onChange={(e) => setTxTitle(e.target.value)}
                  placeholder="e.g., Grocery Store, Client Payout"
                  className="w-full bg-surface-container-low rounded-xl py-2.5 px-4 text-sm text-on-surface outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-on-surface-variant block mb-1">Category</label>
                  <select
                    value={txCategory}
                    onChange={(e) => setTxCategory(e.target.value)}
                    className="w-full bg-surface-container-low rounded-xl py-2.5 px-4 text-sm text-on-surface outline-none"
                  >
                    <option>Food &amp; Dining</option>
                    <option>Salary &amp; Inflow</option>
                    <option>Tech &amp; Gadgets</option>
                    <option>Utilities &amp; Bills</option>
                    <option>Investments</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-on-surface-variant block mb-1">Account</label>
                  <select
                    value={txAccount}
                    onChange={(e) => setTxAccount(e.target.value)}
                    className="w-full bg-surface-container-low rounded-xl py-2.5 px-4 text-sm text-on-surface outline-none"
                  >
                    {state.accounts.length === 0 ? (
                      <option value="Primary Account">Primary Account</option>
                    ) : (
                      state.accounts.map((a) => (
                        <option key={a.id} value={a.name}>
                          {a.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-on-surface-variant block mb-1">Date</label>
                  <input
                    type="date"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full bg-surface-container-low rounded-xl py-2.5 px-4 text-sm text-on-surface outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-on-surface-variant block mb-1">Payment Method</label>
                  <select
                    value={txMethod}
                    onChange={(e) => setTxMethod(e.target.value)}
                    className="w-full bg-surface-container-low rounded-xl py-2.5 px-4 text-sm text-on-surface outline-none"
                  >
                    <option>UPI / GPay</option>
                    <option>NetBanking</option>
                    <option>Credit Card</option>
                    <option>Cash</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  disabled={txSaving}
                  onClick={() => setTxModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl text-on-surface-variant text-sm font-medium hover:bg-surface-container cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={txSaving}
                  className="px-6 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container cursor-pointer disabled:opacity-60 flex items-center gap-2"
                >
                  {txSaving && (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>{txSaving ? 'Saving...' : 'Save Transaction'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Budget Modal */}
      {budgetModalOpen && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest w-full max-w-lg p-6 sm:p-8 rounded-2xl shadow-2xl border border-outline-variant/20">
            <div className="flex justify-between items-center mb-5">
              <h3 className="font-display text-xl font-semibold text-on-surface">
                {editingBudgetId ? 'Edit Budget' : 'Create New Budget'}
              </h3>
              <button
                type="button"
                onClick={() => setBudgetModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-surface-container text-on-surface-variant"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <form onSubmit={handleSaveBudget} className="flex flex-col gap-4">
              {budgetError && (
                <div className="px-4 py-3 rounded-xl bg-error-container text-on-error-container text-xs font-medium flex items-center gap-2">
                  <span className="material-symbols-outlined text-base">error</span>
                  <span>{budgetError}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Category Name</label>
                <select
                  value={budgetName}
                  onChange={(e) => setBudgetName(e.target.value)}
                  className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-sm text-on-surface outline-none"
                >
                  <option>Healthcare</option>
                  <option>Education</option>
                  <option>Entertainment</option>
                  <option>Travel</option>
                  <option>Investments</option>
                  <option>Food &amp; Dining</option>
                  <option>Utilities &amp; Bills</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Monthly Limit ({symbol})</label>
                <input
                  type="number"
                  required
                  min="100"
                  value={budgetLimit}
                  onChange={(e) => setBudgetLimit(e.target.value)}
                  className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-sm text-on-surface font-financial-tabular outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Alert Threshold</label>
                <input
                  type="range"
                  min={50}
                  max={100}
                  value={budgetThreshold}
                  onChange={(e) => setBudgetThreshold(Number(e.target.value))}
                  className="w-full accent-primary"
                />
                <span className="text-xs text-on-surface-variant mt-1 block">
                  Notify when spending reaches {budgetThreshold}% of limit
                </span>
              </div>
              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  disabled={budgetSaving}
                  onClick={() => setBudgetModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl text-on-surface-variant text-sm font-medium hover:bg-surface-container"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={budgetSaving}
                  className="px-6 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container cursor-pointer disabled:opacity-60 flex items-center gap-2"
                >
                  {budgetSaving && (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>{budgetSaving ? 'Saving...' : 'Save Budget'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Account Modal */}
      {accountModalOpen && (
        <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest w-full max-w-lg p-6 sm:p-8 rounded-2xl shadow-2xl border border-outline-variant/20">
            <div className="flex justify-between items-center mb-5">
              <h3 className="font-display text-xl font-semibold text-on-surface">
                {editingAccountId ? 'Edit Financial Account' : 'Add Financial Account'}
              </h3>
              <button
                type="button"
                onClick={() => setAccountModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-surface-container text-on-surface-variant"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <form onSubmit={handleSaveAccount} className="flex flex-col gap-4">
              {accError && (
                <div className="px-4 py-3 rounded-xl bg-error-container text-on-error-container text-xs font-medium flex items-center gap-2">
                  <span className="material-symbols-outlined text-base">error</span>
                  <span>{accError}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Account Name</label>
                <input
                  type="text"
                  required
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="e.g. Primary Checking"
                  className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-sm text-on-surface outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Account Type</label>
                <select
                  value={accType}
                  onChange={(e) => setAccType(e.target.value as FinancialAccount['type'])}
                  className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-sm text-on-surface outline-none"
                >
                  <option value="Bank Account">Bank Account</option>
                  <option value="Credit Card">Credit Card</option>
                  <option value="Digital Wallet">Digital Wallet</option>
                  <option value="Cash">Cash</option>
                  <option value="Investment">Investment</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  {accType === 'Credit Card' ? `Current Balance Owed (${symbol})` : `Balance (${symbol})`}
                </label>
                <input
                  type="number"
                  required
                  value={accBalance}
                  onChange={(e) => setAccBalance(e.target.value)}
                  className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl text-sm text-on-surface font-financial-tabular outline-none"
                />
              </div>
              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  disabled={accSaving}
                  onClick={() => setAccountModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl text-on-surface-variant text-sm font-medium hover:bg-surface-container"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={accSaving}
                  className="px-6 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container cursor-pointer disabled:opacity-60 flex items-center gap-2"
                >
                  {accSaving && (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>{accSaving ? 'Saving...' : editingAccountId ? 'Update Account' : 'Add Account'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
