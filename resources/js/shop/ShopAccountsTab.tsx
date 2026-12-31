import React, { useState } from 'react';
import axios from 'axios';
import {
    ArrowDownRight,
    ArrowUpRight,
    CheckCircle2,
    Download,
    Loader2,
    Plus,
    RefreshCw,
    Trash2,
    TrendingUp,
    Users,
    Wallet,
    X,
} from 'lucide-react';
import { CustomerCreditBill, ShopAccountsData, formatLkr } from './types';

interface ShopAccountsTabProps {
    loading: boolean;
    data: ShopAccountsData | null;
    period: string;
    onChangePeriod: (period: string, from?: string, to?: string) => Promise<void>;
    showToast: (type: 'success' | 'error', text: string) => void;
}

export function ShopAccountsTab({
    loading,
    data,
    period,
    onChangePeriod,
    showToast,
}: ShopAccountsTabProps) {
    const [customFrom, setCustomFrom] = useState(() =>
        new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10)
    );
    const [customTo, setCustomTo] = useState(() => new Date().toISOString().slice(0, 10));

    // Add expense form state
    const [expCategory, setExpCategory] = useState('utilities');
    const [expTitle, setExpTitle] = useState('');
    const [expAmount, setExpAmount] = useState('');
    const [expMethod, setExpMethod] = useState<'cash' | 'bank_transfer' | 'card'>('cash');
    const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
    const [expNotes, setExpNotes] = useState('');
    const [savingExp, setSavingExp] = useState(false);

    // Customer credit settlement modal state
    const [settleBill, setSettleBill] = useState<CustomerCreditBill | null>(null);
    const [settleAmount, setSettleAmount] = useState('');
    const [settleMethod, setSettleMethod] = useState<'cash' | 'card' | 'bank_transfer'>('cash');
    const [settleNotes, setSettleNotes] = useState('');
    const [savingSettle, setSavingSettle] = useState(false);

    const openSettleModal = (bill: CustomerCreditBill) => {
        setSettleBill(bill);
        setSettleAmount(String(bill.balance_due));
        setSettleMethod('cash');
        setSettleNotes('');
    };

    const handleSettleCredit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!settleBill || savingSettle) return;

        setSavingSettle(true);
        try {
            const res = await axios.post(`/shop/api/pos/sales/${settleBill.id}/settle-credit`, {
                amount: Number(settleAmount || settleBill.balance_due),
                payment_method: settleMethod,
                notes: settleNotes.trim() || null,
            });
            if (res.data?.ok) {
                showToast('success', res.data.message || 'Customer credit payment recorded!');
                setSettleBill(null);
                await onChangePeriod(
                    period,
                    period === 'custom' ? customFrom : undefined,
                    period === 'custom' ? customTo : undefined
                );
            }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                showToast('error', error.response?.data?.message || 'Could not record customer payment.');
            }
        } finally {
            setSavingSettle(false);
        }
    };

    const handleAddExpense = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!expTitle.trim() || !expAmount || savingExp) return;

        setSavingExp(true);
        try {
            const res = await axios.post('/shop/api/accounts/expenses', {
                category: expCategory,
                title: expTitle.trim(),
                amount: Number(expAmount),
                payment_method: expMethod,
                expense_date: expDate,
                notes: expNotes.trim() || null,
            });
            if (res.data?.ok) {
                showToast('success', res.data.message || 'Expense recorded!');
                setExpTitle('');
                setExpAmount('');
                setExpNotes('');
                await onChangePeriod(
                    period,
                    period === 'custom' ? customFrom : undefined,
                    period === 'custom' ? customTo : undefined
                );
            }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                showToast('error', error.response?.data?.message || 'Could not record expense.');
            }
        } finally {
            setSavingExp(false);
        }
    };

    const handleDeleteExpense = async (id: number) => {
        try {
            const res = await axios.delete(`/shop/api/accounts/expenses/${id}`);
            if (res.data?.ok) {
                showToast('success', 'Expense removed.');
                await onChangePeriod(
                    period,
                    period === 'custom' ? customFrom : undefined,
                    period === 'custom' ? customTo : undefined
                );
            }
        } catch {
            showToast('error', 'Could not delete expense.');
        }
    };

    const exportUrl =
        period === 'custom'
            ? `/shop/accounts/export?period=custom&from=${encodeURIComponent(customFrom)}&to=${encodeURIComponent(customTo)}`
            : `/shop/accounts/export?period=${encodeURIComponent(period)}`;

    const categories = data?.expense_categories ?? {
        rent: 'Shop Rent',
        utilities: 'Electricity / Water / Internet',
        salary: 'Staff Salary & Wages',
        transport: 'Transport & Delivery',
        packaging: 'Bags & Packaging',
        maintenance: 'Shop Maintenance',
        other: 'Other Operating Expense',
    };

    return (
        <>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="font-heading text-2xl font-extrabold text-navy sm:text-3xl">
                        Shop Accounts &amp; Profit Statement
                    </h1>
                    <p className="mt-0.5 text-sm text-navy/65">
                        Live Profit &amp; Loss (POS Revenue, FIFO Cost of Goods Sold, Operating Expenses), Cash Drawer flow, Distributor Payables, and Account Ledger.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <a
                        href={exportUrl}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-honey px-3.5 py-2 font-heading text-xs font-extrabold text-navy-dark shadow-xs hover:bg-honey-light"
                    >
                        <Download className="h-3.5 w-3.5" />
                        <span>Export CSV</span>
                    </a>
                    <button
                        type="button"
                        onClick={() =>
                            onChangePeriod(
                                period,
                                period === 'custom' ? customFrom : undefined,
                                period === 'custom' ? customTo : undefined
                            )
                        }
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-3.5 py-2 font-heading text-xs font-bold text-white hover:bg-navy-light"
                    >
                        <RefreshCw className={`h-3.5 w-3.5 text-honey ${loading ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                    </button>
                </div>
            </div>

            {/* Period Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-navy/10 bg-white p-3.5 shadow-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                    {(
                        [
                            ['today', 'Today'],
                            ['week', 'This Week'],
                            ['month', 'This Month'],
                            ['all', 'All Time'],
                            ['custom', 'Custom Range'],
                        ] as const
                    ).map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() =>
                                onChangePeriod(
                                    key,
                                    key === 'custom' ? customFrom : undefined,
                                    key === 'custom' ? customTo : undefined
                                )
                            }
                            className={`rounded-xl px-3 py-1.5 font-heading text-xs font-bold transition ${
                                period === key
                                    ? 'bg-navy text-honey'
                                    : 'border border-navy/10 bg-[#F8FAFC] text-navy/75 hover:border-honey'
                            }`}
                        >
                            {label}
                        </button>
                    ))}
                </div>

                {period === 'custom' && (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                        <input
                            type="date"
                            value={customFrom}
                            onChange={(e) => setCustomFrom(e.target.value)}
                            className="rounded-xl border border-navy/15 px-2.5 py-1.5 text-navy"
                        />
                        <span className="text-navy/50">to</span>
                        <input
                            type="date"
                            value={customTo}
                            onChange={(e) => setCustomTo(e.target.value)}
                            className="rounded-xl border border-navy/15 px-2.5 py-1.5 text-navy"
                        />
                        <button
                            type="button"
                            onClick={() => onChangePeriod('custom', customFrom, customTo)}
                            className="rounded-xl bg-navy px-3 py-1.5 font-heading font-bold text-white"
                        >
                            Apply
                        </button>
                    </div>
                )}
            </div>

            {loading && !data ? (
                <div className="flex justify-center py-16">
                    <Loader2 className="h-6 w-6 animate-spin text-honey-dark" />
                </div>
            ) : data ? (
                <>
                    {/* Profit & Loss KPI Strip */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                        <div className="rounded-2xl border border-navy/10 bg-white p-4 shadow-xs">
                            <div className="text-[11px] font-bold uppercase text-navy/55">
                                POS Sales Revenue
                            </div>
                            <div className="mt-1.5 font-heading text-xl font-extrabold text-navy">
                                {formatLkr(data.pnl.pos_revenue)}
                            </div>
                            <div className="mt-1 text-[11px] text-navy/60">
                                {data.pnl.bills_count} completed bill(s)
                            </div>
                        </div>

                        <div className="rounded-2xl border border-navy/10 bg-white p-4 shadow-xs">
                            <div className="text-[11px] font-bold uppercase text-navy/55">
                                Cost of Goods (COGS)
                            </div>
                            <div className="mt-1.5 font-heading text-xl font-extrabold text-navy">
                                {formatLkr(data.pnl.cogs)}
                            </div>
                            <div className="mt-1 text-[11px] text-navy/60">
                                Exact FIFO batch cost
                            </div>
                        </div>

                        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-xs">
                            <div className="text-[11px] font-bold uppercase text-emerald-800">
                                Gross Profit
                            </div>
                            <div className="mt-1.5 font-heading text-xl font-extrabold text-emerald-700">
                                {formatLkr(data.pnl.gross_profit)}
                            </div>
                            <div className="mt-1 text-[11px] font-semibold text-emerald-700">
                                Margin: {data.pnl.gross_margin_pct}%
                            </div>
                        </div>

                        <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 shadow-xs">
                            <div className="text-[11px] font-bold uppercase text-rose-800">
                                Operating Expenses
                            </div>
                            <div className="mt-1.5 font-heading text-xl font-extrabold text-rose-700">
                                {formatLkr(data.pnl.total_expenses)}
                            </div>
                            <div className="mt-1 text-[11px] text-rose-700/80">
                                {data.expenses.length} recorded expense(s)
                            </div>
                        </div>

                        <div className="rounded-2xl bg-gradient-to-br from-navy to-navy-light p-4 text-white shadow-sm">
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold uppercase text-honey">
                                    Net Profit
                                </span>
                                <TrendingUp className="h-4 w-4 text-honey" />
                            </div>
                            <div className="mt-1.5 font-heading text-xl font-extrabold text-white">
                                {formatLkr(data.pnl.net_profit)}
                            </div>
                            <div className="mt-1 text-[11px] text-light-grey/80">
                                {data.period_label}
                            </div>
                        </div>
                    </div>

                    {/* Cash Flow & Wholesale Payables */}
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                        <div className="rounded-2xl border border-navy/10 bg-white p-5 shadow-xs space-y-3">
                            <div className="flex items-center justify-between border-b border-light-grey pb-2.5">
                                <h2 className="font-heading text-sm font-extrabold text-navy flex items-center gap-2">
                                    <Wallet className="h-4 w-4 text-honey-dark" />
                                    <span>POS Collections &amp; Cash Drawer</span>
                                </h2>
                                <span className="text-xs font-bold text-emerald-700">
                                    Net Cash: {formatLkr(data.cashflow.net_cash_flow)}
                                </span>
                            </div>
                            <div className="grid grid-cols-2 gap-3 text-xs">
                                <div className="rounded-xl bg-[#F4F7F9] p-3">
                                    <div className="text-navy/60">Cash Sales</div>
                                    <div className="mt-1 font-heading text-sm font-extrabold text-navy">
                                        {formatLkr(data.cashflow.cash_sales)}
                                    </div>
                                </div>
                                <div className="rounded-xl bg-[#F4F7F9] p-3">
                                    <div className="text-navy/60">Card &amp; Bank / QR Sales</div>
                                    <div className="mt-1 font-heading text-sm font-extrabold text-navy">
                                        {formatLkr(data.cashflow.card_sales + data.cashflow.bank_sales)}
                                    </div>
                                </div>
                                <div className="rounded-xl bg-[#F4F7F9] p-3">
                                    <div className="text-navy/60">Customer Credit Sales</div>
                                    <div className="mt-1 font-heading text-sm font-extrabold text-amber-700">
                                        {formatLkr(data.cashflow.credit_sales)}
                                    </div>
                                </div>
                                <div className="rounded-xl bg-[#F4F7F9] p-3">
                                    <div className="text-navy/60">Cash Out (Exp + Dist.)</div>
                                    <div className="mt-1 font-heading text-sm font-extrabold text-rose-700">
                                        {formatLkr(
                                            data.cashflow.cash_expenses +
                                                data.cashflow.cash_distributor_payments
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-navy/10 bg-white p-5 shadow-xs space-y-3">
                            <div className="flex items-center justify-between border-b border-light-grey pb-2.5">
                                <h2 className="font-heading text-sm font-extrabold text-navy">
                                    Wholesale Purchases &amp; Distributor Payables
                                </h2>
                            </div>
                            <div className="grid grid-cols-2 gap-3 text-xs">
                                <div className="rounded-xl bg-[#F4F7F9] p-3">
                                    <div className="text-navy/60">Wholesale Orders ({data.period_label})</div>
                                    <div className="mt-1 font-heading text-sm font-extrabold text-navy">
                                        {formatLkr(data.wholesale.orders_total)}
                                    </div>
                                </div>
                                <div className="rounded-xl bg-[#F4F7F9] p-3">
                                    <div className="text-navy/60">Approved Paid to Distributors</div>
                                    <div className="mt-1 font-heading text-sm font-extrabold text-emerald-700">
                                        {formatLkr(data.wholesale.payments_approved)}
                                    </div>
                                </div>
                                <div className="rounded-xl bg-[#F4F7F9] p-3">
                                    <div className="text-navy/60">Pending Payment Slips</div>
                                    <div className="mt-1 font-heading text-sm font-extrabold text-amber-700">
                                        {formatLkr(data.wholesale.payments_pending)}
                                    </div>
                                </div>
                                <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3">
                                    <div className="text-rose-800 font-semibold">Total Distributor Payable</div>
                                    <div className="mt-1 font-heading text-sm font-extrabold text-rose-700">
                                        {formatLkr(data.wholesale.outstanding_payable)}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Operating Expenses Form + List */}
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                        <form
                            onSubmit={handleAddExpense}
                            className="lg:col-span-5 rounded-2xl border border-navy/10 bg-white p-5 shadow-xs space-y-3"
                        >
                            <h2 className="font-heading text-sm font-extrabold text-navy border-b border-light-grey pb-2.5">
                                Record Shop Expense
                            </h2>

                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="mb-1 block text-[11px] font-semibold text-navy/70">
                                        Category *
                                    </label>
                                    <select
                                        value={expCategory}
                                        onChange={(e) => setExpCategory(e.target.value)}
                                        className="w-full rounded-xl border border-navy/15 px-3 py-2 text-xs font-semibold text-navy outline-none focus:border-honey"
                                    >
                                        {Object.entries(categories).map(([k, label]) => (
                                            <option key={k} value={k}>
                                                {label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="mb-1 block text-[11px] font-semibold text-navy/70">
                                        Method *
                                    </label>
                                    <select
                                        value={expMethod}
                                        onChange={(e) =>
                                            setExpMethod(e.target.value as 'cash' | 'bank_transfer' | 'card')
                                        }
                                        className="w-full rounded-xl border border-navy/15 px-3 py-2 text-xs font-semibold text-navy outline-none focus:border-honey"
                                    >
                                        <option value="cash">Cash</option>
                                        <option value="bank_transfer">Bank Transfer</option>
                                        <option value="card">Card</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="mb-1 block text-[11px] font-semibold text-navy/70">
                                    Expense Description *
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={expTitle}
                                    onChange={(e) => setExpTitle(e.target.value)}
                                    placeholder="e.g. Monthly Electricity Bill / Polythene Bags"
                                    className="w-full rounded-xl border border-navy/15 px-3 py-2 text-xs text-navy outline-none focus:border-honey"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="mb-1 block text-[11px] font-semibold text-navy/70">
                                        Amount (LKR) *
                                    </label>
                                    <input
                                        type="number"
                                        required
                                        min="0.01"
                                        step="0.01"
                                        value={expAmount}
                                        onChange={(e) => setExpAmount(e.target.value)}
                                        placeholder="0.00"
                                        className="w-full rounded-xl border border-navy/15 px-3 py-2 text-xs font-bold text-navy outline-none focus:border-honey"
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-[11px] font-semibold text-navy/70">
                                        Date *
                                    </label>
                                    <input
                                        type="date"
                                        required
                                        value={expDate}
                                        onChange={(e) => setExpDate(e.target.value)}
                                        className="w-full rounded-xl border border-navy/15 px-3 py-2 text-xs text-navy outline-none focus:border-honey"
                                    />
                                </div>
                            </div>

                            <input
                                type="text"
                                value={expNotes}
                                onChange={(e) => setExpNotes(e.target.value)}
                                placeholder="Optional notes..."
                                className="w-full rounded-xl border border-navy/15 px-3 py-2 text-xs text-navy outline-none focus:border-honey"
                            />

                            <button
                                type="submit"
                                disabled={savingExp}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-navy px-4 py-2.5 font-heading text-xs font-bold text-white hover:bg-navy-light disabled:opacity-50"
                            >
                                {savingExp ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-honey" />
                                ) : (
                                    <Plus className="h-3.5 w-3.5 text-honey" />
                                )}
                                <span>Add Shop Expense</span>
                            </button>
                        </form>

                        <div className="lg:col-span-7 overflow-hidden rounded-2xl border border-navy/10 bg-white shadow-xs">
                            <div className="border-b border-light-grey bg-[#F8FAFC] px-5 py-3.5 font-heading text-sm font-extrabold text-navy">
                                Recorded Expenses ({data.period_label})
                            </div>
                            {data.expenses.length === 0 ? (
                                <div className="p-10 text-center text-xs text-navy/55">
                                    No operating expenses recorded for this period.
                                </div>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs">
                                        <thead className="bg-[#F4F7F9] text-[10px] font-bold uppercase text-navy/65">
                                            <tr>
                                                <th className="px-4 py-2.5">Date</th>
                                                <th className="px-4 py-2.5">Category / Description</th>
                                                <th className="px-4 py-2.5">Method</th>
                                                <th className="px-4 py-2.5 text-right">Amount</th>
                                                <th className="px-4 py-2.5"></th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-light-grey">
                                            {data.expenses.map((exp) => (
                                                <tr key={exp.id}>
                                                    <td className="px-4 py-2.5 whitespace-nowrap text-navy/70">
                                                        {exp.expense_date_human}
                                                    </td>
                                                    <td className="px-4 py-2.5">
                                                        <div className="font-semibold text-navy">{exp.title}</div>
                                                        <div className="text-[10px] text-navy/55">
                                                            {exp.category_label} • {exp.expense_ref}
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-2.5 uppercase text-navy/70">
                                                        {exp.payment_method.replace('_', ' ')}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right font-heading font-bold text-rose-700">
                                                        {formatLkr(exp.amount)}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteExpense(exp.id)}
                                                            className="text-rose-500 hover:text-rose-700"
                                                            aria-label="Delete expense"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Walk-in Customer Credit Ledger (POS Receivables) */}
                    {data.customer_credits && (
                        <div className="overflow-hidden rounded-2xl border border-navy/10 bg-white shadow-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-grey bg-[#F8FAFC] px-5 py-3.5">
                                <div className="flex items-center gap-2">
                                    <Users className="h-4 w-4 text-honey-dark" />
                                    <span className="font-heading text-sm font-extrabold text-navy">
                                        Walk-in Customer Credit Dues (POS Receivable)
                                    </span>
                                </div>
                                <div className="flex items-center gap-2 text-xs">
                                    <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 font-heading font-extrabold text-amber-800">
                                        Due: {formatLkr(data.customer_credits.total_receivable)} ({data.customer_credits.unpaid_count} unpaid)
                                    </span>
                                </div>
                            </div>
                            {data.customer_credits.bills.length === 0 ? (
                                <div className="p-8 text-center text-xs text-navy/55">
                                    No customer credit POS bills recorded yet. Select &ldquo;Credit&rdquo; at POS Counter Billing to track customer dues here.
                                </div>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs">
                                        <thead className="bg-[#F4F7F9] text-[10px] font-bold uppercase text-navy/65">
                                            <tr>
                                                <th className="px-4 py-2.5">Bill / Date</th>
                                                <th className="px-4 py-2.5">Customer</th>
                                                <th className="px-4 py-2.5 text-right">Bill Total</th>
                                                <th className="px-4 py-2.5 text-right">Paid</th>
                                                <th className="px-4 py-2.5 text-right">Balance Due</th>
                                                <th className="px-4 py-2.5">Status</th>
                                                <th className="px-4 py-2.5 text-right">Action</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-light-grey">
                                            {data.customer_credits.bills.map((bill) => (
                                                <tr key={bill.id} className="hover:bg-[#FAFBFD]">
                                                    <td className="px-4 py-2.5">
                                                        <div className="font-mono font-bold text-navy">{bill.bill_number}</div>
                                                        <div className="text-[10px] text-navy/55">{bill.sold_at_human}</div>
                                                    </td>
                                                    <td className="px-4 py-2.5">
                                                        <div className="font-semibold text-navy">{bill.customer_name}</div>
                                                        {bill.customer_phone && (
                                                            <div className="text-[10px] text-navy/55">{bill.customer_phone}</div>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right font-semibold text-navy">
                                                        {formatLkr(bill.total_amount)}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right font-semibold text-emerald-700">
                                                        {formatLkr(bill.credit_paid_amount)}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right font-heading font-extrabold text-amber-700">
                                                        {formatLkr(bill.balance_due)}
                                                    </td>
                                                    <td className="px-4 py-2.5">
                                                        <span
                                                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                                                bill.credit_status === 'settled'
                                                                    ? 'bg-emerald-50 text-emerald-700'
                                                                    : bill.credit_status === 'partial'
                                                                      ? 'bg-sky-50 text-sky-700'
                                                                      : 'bg-amber-50 text-amber-800'
                                                            }`}
                                                        >
                                                            {bill.credit_status}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right">
                                                        {bill.balance_due > 0 ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => openSettleModal(bill)}
                                                                className="inline-flex items-center gap-1 rounded-lg bg-navy px-2.5 py-1 font-heading text-[11px] font-bold text-honey hover:bg-navy-light"
                                                            >
                                                                <CheckCircle2 className="h-3 w-3" />
                                                                <span>Receive Payment</span>
                                                            </button>
                                                        ) : (
                                                            <span className="text-[10px] font-semibold text-emerald-700">
                                                                Settled {bill.settled_at_human ? `• ${bill.settled_at_human}` : ''}
                                                            </span>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Unified Account Cashbook / Ledger */}
                    <div className="overflow-hidden rounded-2xl border border-navy/10 bg-white shadow-xs">
                        <div className="border-b border-light-grey bg-[#F8FAFC] px-5 py-3.5 font-heading text-sm font-extrabold text-navy">
                            Shop Account Ledger / Cashbook ({data.period_label})
                        </div>
                        {data.ledger.length === 0 ? (
                            <div className="p-10 text-center text-xs text-navy/55">
                                No transactions recorded in this period yet.
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-[#F4F7F9] text-[10px] font-bold uppercase text-navy/65">
                                        <tr>
                                            <th className="px-4 py-2.5">Date</th>
                                            <th className="px-4 py-2.5">Type</th>
                                            <th className="px-4 py-2.5">Reference</th>
                                            <th className="px-4 py-2.5">Description</th>
                                            <th className="px-4 py-2.5">Method</th>
                                            <th className="px-4 py-2.5 text-right">Amount</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-light-grey">
                                        {data.ledger.map((row, idx) => (
                                            <tr key={`${row.reference}-${idx}`} className="hover:bg-[#FAFBFD]">
                                                <td className="px-4 py-2.5 whitespace-nowrap text-navy/70">
                                                    {row.date}
                                                </td>
                                                <td className="px-4 py-2.5">
                                                    <span
                                                        className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                                            row.direction === 'in'
                                                                ? 'bg-emerald-50 text-emerald-700'
                                                                : 'bg-rose-50 text-rose-700'
                                                        }`}
                                                    >
                                                        {row.direction === 'in' ? (
                                                            <ArrowUpRight className="h-3 w-3" />
                                                        ) : (
                                                            <ArrowDownRight className="h-3 w-3" />
                                                        )}
                                                        {row.category}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-2.5 font-mono font-semibold text-navy">
                                                    {row.reference}
                                                </td>
                                                <td className="px-4 py-2.5 text-navy">
                                                    {row.description}
                                                </td>
                                                <td className="px-4 py-2.5 uppercase text-navy/65">
                                                    {row.payment_method.replace('_', ' ')}
                                                </td>
                                                <td
                                                    className={`px-4 py-2.5 text-right font-heading font-extrabold ${
                                                        row.direction === 'in'
                                                            ? 'text-emerald-700'
                                                            : 'text-rose-700'
                                                    }`}
                                                >
                                                    {row.direction === 'in' ? '+' : '-'} {formatLkr(row.amount)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </>
            ) : null}

            {/* Settle Customer Credit Modal */}
            {settleBill && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-dark/50 p-4 backdrop-blur-xs">
                    <form
                        onSubmit={handleSettleCredit}
                        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
                    >
                        <div className="flex items-center justify-between bg-navy px-5 py-4 text-white">
                            <div>
                                <h3 className="font-heading text-base font-extrabold">
                                    Receive Customer Credit Payment
                                </h3>
                                <div className="text-[11px] text-honey">
                                    {settleBill.bill_number} &bull; {settleBill.customer_name}
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSettleBill(null)}
                                className="rounded-lg p-1 text-white/80 hover:bg-white/10"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="p-5 space-y-4">
                            <div className="rounded-xl bg-[#F4F7F9] px-3.5 py-2.5 text-xs flex justify-between">
                                <span className="text-navy/70">Remaining Balance Due</span>
                                <strong className="font-heading text-amber-800">{formatLkr(settleBill.balance_due)}</strong>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="mb-1 block text-xs font-semibold text-navy/75">
                                        Amount Received (LKR) *
                                    </label>
                                    <input
                                        type="number"
                                        min="0.01"
                                        max={settleBill.balance_due}
                                        step="0.01"
                                        required
                                        value={settleAmount}
                                        onChange={(e) => setSettleAmount(e.target.value)}
                                        className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm font-bold text-navy outline-none focus:border-honey"
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-xs font-semibold text-navy/75">
                                        Payment Method *
                                    </label>
                                    <select
                                        value={settleMethod}
                                        onChange={(e) => setSettleMethod(e.target.value as 'cash' | 'card' | 'bank_transfer')}
                                        className="w-full rounded-xl border border-navy/15 bg-white px-3 py-2 text-sm font-semibold text-navy outline-none focus:border-honey"
                                    >
                                        <option value="cash">Cash</option>
                                        <option value="card">Card</option>
                                        <option value="bank_transfer">Bank / QR</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-semibold text-navy/75">
                                    Notes (Optional)
                                </label>
                                <input
                                    type="text"
                                    value={settleNotes}
                                    onChange={(e) => setSettleNotes(e.target.value)}
                                    placeholder="e.g. Paid in cash at counter"
                                    className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm text-navy outline-none focus:border-honey"
                                />
                            </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 border-t border-light-grey bg-[#F8FAFC] px-5 py-3.5">
                            <button
                                type="button"
                                onClick={() => setSettleBill(null)}
                                className="rounded-xl border border-navy/15 bg-white px-4 py-2 font-heading text-xs font-bold text-navy"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={savingSettle}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 font-heading text-xs font-bold text-honey hover:bg-navy-light disabled:opacity-50"
                            >
                                {savingSettle && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                <span>Save Payment</span>
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </>
    );
}
