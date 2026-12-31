import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
    ArrowRight,
    Building2,
    Calendar,
    CheckCircle2,
    Clock,
    CreditCard,
    Download,
    ExternalLink,
    FileText,
    Loader2,
    Printer,
    RefreshCw,
    Search,
    Wallet,
} from 'lucide-react';
import { OrderPaymentsSummaryData, formatLkr } from './types';

interface ShopOrderPaymentsSummaryTabProps {
    showToast: (type: 'success' | 'error', text: string) => void;
    onGoToUploadPayment: (distributorId?: number) => void;
}

const PERIOD_OPTIONS = [
    ['all', 'All Time'],
    ['today', 'Today'],
    ['week', 'Weekly'],
    ['month', 'Monthly'],
    ['year', 'Annually'],
    ['custom', 'Custom Range'],
] as const;

export function ShopOrderPaymentsSummaryTab({
    showToast,
    onGoToUploadPayment,
}: ShopOrderPaymentsSummaryTabProps) {
    const [distributorId, setDistributorId] = useState<string>('all');
    const [period, setPeriod] = useState<string>('all');
    const [customFrom, setCustomFrom] = useState<string>(() =>
        new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10)
    );
    const [customTo, setCustomTo] = useState<string>(() => new Date().toISOString().slice(0, 10));
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [methodFilter, setMethodFilter] = useState<'all' | 'cod' | 'credit'>('all');
    const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | 'paid' | 'partial' | 'unpaid'>('all');

    const [loading, setLoading] = useState<boolean>(true);
    const [data, setData] = useState<OrderPaymentsSummaryData | null>(null);

    const loadSummary = useCallback(
        async (
            nextDistId: string,
            nextPeriod: string,
            nextFrom?: string,
            nextTo?: string
        ) => {
            setLoading(true);
            try {
                const params: Record<string, string> = {
                    distributor_id: nextDistId,
                    period: nextPeriod,
                };
                if (nextPeriod === 'custom') {
                    if (nextFrom) params.from = nextFrom;
                    if (nextTo) params.to = nextTo;
                }
                const res = await axios.get('/shop/api/order-payments-summary', { params });
                if (res.data?.ok) {
                    setData(res.data);
                }
            } catch {
                showToast('error', 'Could not load Order Payments Summary.');
            } finally {
                setLoading(false);
            }
        },
        [showToast]
    );

    useEffect(() => {
        loadSummary(
            distributorId,
            period,
            period === 'custom' ? customFrom : undefined,
            period === 'custom' ? customTo : undefined
        );
    }, [distributorId, period, loadSummary]);

    const filteredOrders = useMemo(() => {
        if (!data) return [];
        const q = searchQuery.trim().toLowerCase();
        return data.orders.filter((o) => {
            if (methodFilter !== 'all' && o.payment_method !== methodFilter) return false;
            if (paymentStatusFilter !== 'all' && o.payment_status !== paymentStatusFilter) return false;
            if (!q) return true;
            return (
                o.order_number.toLowerCase().includes(q) ||
                (o.invoice_number || '').toLowerCase().includes(q) ||
                o.distributor_name.toLowerCase().includes(q) ||
                o.payments.some((p) => p.payment_reference.toLowerCase().includes(q))
            );
        });
    }, [data, searchQuery, methodFilter, paymentStatusFilter]);

    const exportUrl = useMemo(() => {
        const params = new URLSearchParams({
            distributor_id: distributorId,
            period,
        });
        if (period === 'custom') {
            params.set('from', customFrom);
            params.set('to', customTo);
        }
        return `/shop/order-payments-summary/export?${params.toString()}`;
    }, [distributorId, period, customFrom, customTo]);

    const creditUtilizationPct = useMemo(() => {
        if (!data || data.summary.credit_limit <= 0) return 0;
        return Math.min(
            100,
            Math.round((data.summary.outstanding_credit_balance / data.summary.credit_limit) * 100)
        );
    }, [data]);

    return (
        <>
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="font-heading text-2xl font-extrabold text-navy sm:text-3xl">
                        Order Payments Summary
                    </h1>
                    <p className="mt-0.5 text-sm text-navy/65">
                        All &amp; distributor-wise wholesale order payments, bank slip approvals, credit balances, and settlement analysis.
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
                            onGoToUploadPayment(
                                distributorId !== 'all' ? Number(distributorId) : undefined
                            )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-navy/15 bg-white px-3.5 py-2 font-heading text-xs font-bold text-navy hover:border-honey"
                    >
                        <CreditCard className="h-3.5 w-3.5 text-honey-dark" />
                        <span>Submit Payment Slip</span>
                    </button>
                    <button
                        type="button"
                        onClick={() =>
                            loadSummary(
                                distributorId,
                                period,
                                period === 'custom' ? customFrom : undefined,
                                period === 'custom' ? customTo : undefined
                            )
                        }
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-3.5 py-2 font-heading text-xs font-bold text-white hover:bg-navy-light disabled:opacity-50"
                    >
                        <RefreshCw className={`h-3.5 w-3.5 text-honey ${loading ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                    </button>
                </div>
            </div>

            {/* Distributor-Wise & Time-Period Filter Bar */}
            <div className="rounded-2xl border border-navy/10 bg-white p-4 shadow-xs space-y-3.5">
                {/* Row 1: All / Distributor-wise Tabs */}
                <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-navy/55">
                        <Building2 className="h-3.5 w-3.5 text-honey-dark" />
                        <span>Distributor Filter</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => setDistributorId('all')}
                            className={`rounded-xl px-3.5 py-1.5 font-heading text-xs font-bold transition ${
                                distributorId === 'all'
                                    ? 'bg-navy text-honey shadow-xs'
                                    : 'border border-navy/15 bg-[#F8FAFC] text-navy hover:border-honey'
                            }`}
                        >
                            All Distributors
                            {data ? ` (${data.distributors.length})` : ''}
                        </button>
                        {(data?.distributors || []).map((dist) => {
                            const active = distributorId === String(dist.distributor_id);
                            return (
                                <button
                                    key={dist.distributor_id}
                                    type="button"
                                    onClick={() => setDistributorId(String(dist.distributor_id))}
                                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-heading text-xs font-bold transition ${
                                        active
                                            ? 'bg-navy text-honey shadow-xs'
                                            : 'border border-navy/15 bg-[#F8FAFC] text-navy hover:border-honey'
                                    }`}
                                >
                                    {dist.business_logo && (
                                        <img
                                            src={dist.business_logo}
                                            alt={dist.business_name}
                                            className="h-4 w-4 rounded-full bg-white object-contain p-0.5"
                                        />
                                    )}
                                    <span>{dist.business_name}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Row 2: Time Period Filter */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-light-grey pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-navy/55">
                            <Calendar className="h-3.5 w-3.5 text-honey-dark" />
                            <span>Period:</span>
                        </span>
                        {PERIOD_OPTIONS.map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                onClick={() => setPeriod(key)}
                                className={`rounded-xl px-3 py-1.5 font-heading text-xs font-bold transition ${
                                    period === key
                                        ? 'bg-honey text-navy-dark shadow-xs'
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
                                className="rounded-xl border border-navy/15 bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-navy outline-none focus:border-honey"
                            />
                            <span className="text-navy/50 font-semibold">to</span>
                            <input
                                type="date"
                                value={customTo}
                                onChange={(e) => setCustomTo(e.target.value)}
                                className="rounded-xl border border-navy/15 bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-navy outline-none focus:border-honey"
                            />
                            <button
                                type="button"
                                onClick={() => loadSummary(distributorId, 'custom', customFrom, customTo)}
                                className="rounded-xl bg-navy px-3 py-1.5 font-heading text-xs font-bold text-honey hover:bg-navy-light"
                            >
                                Apply
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {loading && !data ? (
                <div className="flex justify-center py-16">
                    <Loader2 className="h-7 w-7 animate-spin text-honey-dark" />
                </div>
            ) : data ? (
                <>
                    {/* Executive Analysis Banner */}
                    <div className="rounded-2xl bg-gradient-to-br from-navy to-navy-light p-5 text-white shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <div className="text-[11px] font-bold uppercase tracking-wider text-honey">
                                    Order &amp; Payment Analysis &bull; {data.period_label}
                                </div>
                                <h2 className="mt-0.5 font-heading text-xl font-extrabold">
                                    {data.selected_distributor_name}
                                </h2>
                                <div className="mt-1 text-xs text-light-grey/80">
                                    {data.summary.total_orders} wholesale order(s) &bull;{' '}
                                    {data.summary.cod_orders_count} COD ({formatLkr(data.summary.cod_orders_amount)}) &bull;{' '}
                                    {data.summary.credit_orders_count} Credit ({formatLkr(data.summary.credit_orders_amount)})
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                                <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-right">
                                    <div className="text-[10px] font-bold uppercase tracking-wider text-light-grey/75">
                                        Settlement Rate
                                    </div>
                                    <div className="font-heading text-xl font-extrabold text-honey">
                                        {data.summary.settlement_rate_pct}%
                                    </div>
                                </div>
                                <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-right">
                                    <div className="text-[10px] font-bold uppercase tracking-wider text-light-grey/75">
                                        Available Credit
                                    </div>
                                    <div className="font-heading text-xl font-extrabold text-emerald-300">
                                        {formatLkr(data.summary.available_credit)}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Credit Utilization Bar */}
                        {data.summary.credit_limit > 0 && (
                            <div className="mt-4 space-y-1">
                                <div className="flex justify-between text-[11px] text-light-grey/80">
                                    <span>
                                        Credit Used: <strong className="text-white">{formatLkr(data.summary.outstanding_credit_balance)}</strong>
                                    </span>
                                    <span>
                                        Limit: <strong className="text-honey">{formatLkr(data.summary.credit_limit)}</strong> ({creditUtilizationPct}%)
                                    </span>
                                </div>
                                <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
                                    <div
                                        className={`h-full rounded-full transition-all ${
                                            creditUtilizationPct >= 85
                                                ? 'bg-rose-400'
                                                : creditUtilizationPct >= 60
                                                  ? 'bg-honey'
                                                  : 'bg-emerald-400'
                                        }`}
                                        style={{ width: `${creditUtilizationPct}%` }}
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {/* 4 KPI Summary Cards */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <div className="rounded-2xl border border-navy/10 bg-white p-5 shadow-xs">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold uppercase tracking-wide text-navy/55">
                                    Total Ordered
                                </span>
                                <FileText className="h-4 w-4 text-navy/40" />
                            </div>
                            <div className="mt-2 font-heading text-2xl font-extrabold text-navy">
                                {formatLkr(data.summary.total_ordered_amount)}
                            </div>
                            <div className="mt-1 text-xs text-navy/60">
                                Across {data.summary.total_orders} order(s)
                            </div>
                        </div>

                        <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold uppercase tracking-wide text-emerald-800/80">
                                    Total Paid / Settled
                                </span>
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            </div>
                            <div className="mt-2 font-heading text-2xl font-extrabold text-emerald-700">
                                {formatLkr(data.summary.total_paid_amount)}
                            </div>
                            <div className="mt-1 text-xs text-navy/60">
                                {data.summary.approved_payments_count} approved payment slip(s) + COD
                            </div>
                        </div>

                        <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-xs">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold uppercase tracking-wide text-amber-800/80">
                                    Pending Approval
                                </span>
                                <Clock className="h-4 w-4 text-amber-600" />
                            </div>
                            <div className="mt-2 font-heading text-2xl font-extrabold text-amber-700">
                                {formatLkr(data.summary.pending_payments_amount)}
                            </div>
                            <div className="mt-1 text-xs text-navy/60">
                                {data.summary.pending_payments_count} slip(s) awaiting distributor review
                            </div>
                        </div>

                        <div className="rounded-2xl border border-navy/10 bg-white p-5 shadow-xs">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold uppercase tracking-wide text-navy/55">
                                    Outstanding Credit
                                </span>
                                <Wallet className="h-4 w-4 text-honey-dark" />
                            </div>
                            <div
                                className={`mt-2 font-heading text-2xl font-extrabold ${
                                    data.summary.outstanding_credit_balance > 0
                                        ? 'text-rose-700'
                                        : 'text-emerald-700'
                                }`}
                            >
                                {formatLkr(data.summary.outstanding_credit_balance)}
                            </div>
                            <div className="mt-1 text-xs text-navy/60">
                                Current unpaid credit account balance
                            </div>
                        </div>
                    </div>

                    {/* Distributor-Wise Breakdown Table (shown when viewing All Distributors) */}
                    {distributorId === 'all' && data.distributor_breakdown.length > 0 && (
                        <div className="overflow-hidden rounded-2xl border border-navy/10 bg-white shadow-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-grey bg-[#F8FAFC] px-5 py-3.5">
                                <div className="font-heading text-sm font-extrabold text-navy">
                                    Distributor-Wise Breakdown ({data.period_label})
                                </div>
                                <span className="text-xs text-navy/55">
                                    Click any distributor to inspect their orders &amp; payments
                                </span>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-[#F4F7F9] text-[10px] font-bold uppercase text-navy/65">
                                        <tr>
                                            <th className="px-4 py-2.5">Distributor</th>
                                            <th className="px-4 py-2.5 text-right">Orders</th>
                                            <th className="px-4 py-2.5 text-right">Total Ordered</th>
                                            <th className="px-4 py-2.5 text-right">COD Paid</th>
                                            <th className="px-4 py-2.5 text-right">Credit Orders</th>
                                            <th className="px-4 py-2.5 text-right">Approved Slips</th>
                                            <th className="px-4 py-2.5 text-right">Pending Slips</th>
                                            <th className="px-4 py-2.5 text-right">Current Due / Limit</th>
                                            <th className="px-4 py-2.5"></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-light-grey">
                                        {data.distributor_breakdown.map((row) => (
                                            <tr key={row.distributor_id} className="hover:bg-[#FAFBFD]">
                                                <td className="px-4 py-3">
                                                    <div className="flex items-center gap-2">
                                                        {row.business_logo ? (
                                                            <img
                                                                src={row.business_logo}
                                                                alt={row.business_name}
                                                                className="h-7 w-7 rounded-lg border border-light-grey bg-white object-contain p-0.5"
                                                            />
                                                        ) : (
                                                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-navy font-heading text-[10px] font-extrabold text-honey">
                                                                {row.business_name.slice(0, 2).toUpperCase()}
                                                            </span>
                                                        )}
                                                        <span className="font-heading font-bold text-navy">
                                                            {row.business_name}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3 text-right font-semibold text-navy">
                                                    {row.orders_count}
                                                </td>
                                                <td className="px-4 py-3 text-right font-heading font-bold text-navy">
                                                    {formatLkr(row.total_ordered)}
                                                </td>
                                                <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                                                    {formatLkr(row.cod_paid)}
                                                </td>
                                                <td className="px-4 py-3 text-right font-semibold text-navy/80">
                                                    {formatLkr(row.credit_ordered)}
                                                </td>
                                                <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                                                    {formatLkr(row.approved_payments)}
                                                </td>
                                                <td className="px-4 py-3 text-right font-semibold text-amber-700">
                                                    {formatLkr(row.pending_payments)}
                                                </td>
                                                <td className="px-4 py-3 text-right">
                                                    <div
                                                        className={`font-heading font-extrabold ${
                                                            row.credit_balance > 0 ? 'text-rose-700' : 'text-emerald-700'
                                                        }`}
                                                    >
                                                        {formatLkr(row.credit_balance)}
                                                    </div>
                                                    <div className="text-[10px] text-navy/55">
                                                        of {formatLkr(row.credit_limit)}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3 text-right">
                                                    <button
                                                        type="button"
                                                        onClick={() => setDistributorId(String(row.distributor_id))}
                                                        className="inline-flex items-center gap-1 rounded-lg bg-navy px-2.5 py-1 font-heading text-[11px] font-bold text-honey hover:bg-navy-light"
                                                    >
                                                        <span>View</span>
                                                        <ArrowRight className="h-3 w-3" />
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* Orders with Payment Details Table */}
                    <div className="overflow-hidden rounded-2xl border border-navy/10 bg-white shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-grey bg-[#F8FAFC] px-5 py-3.5">
                            <div className="font-heading text-sm font-extrabold text-navy">
                                Orders &amp; Payment Details ({filteredOrders.length})
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="relative">
                                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-navy/45" />
                                    <input
                                        type="text"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        placeholder="Order, invoice, ref..."
                                        className="w-44 rounded-xl border border-navy/15 bg-white py-1.5 pl-8 pr-2.5 text-xs text-navy outline-none focus:border-honey"
                                    />
                                </div>
                                <select
                                    value={methodFilter}
                                    onChange={(e) => setMethodFilter(e.target.value as 'all' | 'cod' | 'credit')}
                                    className="rounded-xl border border-navy/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-navy outline-none focus:border-honey"
                                >
                                    <option value="all">All Methods</option>
                                    <option value="cod">COD Only</option>
                                    <option value="credit">Credit Only</option>
                                </select>
                                <select
                                    value={paymentStatusFilter}
                                    onChange={(e) =>
                                        setPaymentStatusFilter(e.target.value as 'all' | 'paid' | 'partial' | 'unpaid')
                                    }
                                    className="rounded-xl border border-navy/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-navy outline-none focus:border-honey"
                                >
                                    <option value="all">All Payment Status</option>
                                    <option value="paid">Paid</option>
                                    <option value="partial">Partial</option>
                                    <option value="unpaid">Unpaid</option>
                                </select>
                            </div>
                        </div>

                        {filteredOrders.length === 0 ? (
                            <div className="p-10 text-center text-xs text-navy/55">
                                No wholesale orders match the selected distributor, period, and filters.
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-[#F4F7F9] text-[10px] font-bold uppercase text-navy/65">
                                        <tr>
                                            <th className="px-4 py-2.5">Order / Invoice</th>
                                            <th className="px-4 py-2.5">Distributor</th>
                                            <th className="px-4 py-2.5">Method &amp; Status</th>
                                            <th className="px-4 py-2.5 text-right">Order Total</th>
                                            <th className="px-4 py-2.5 text-right">Paid</th>
                                            <th className="px-4 py-2.5 text-right">Balance Due</th>
                                            <th className="px-4 py-2.5">Linked Payment Records</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-light-grey">
                                        {filteredOrders.map((o) => (
                                            <tr key={o.id} className="align-top hover:bg-[#FAFBFD]">
                                                <td className="px-4 py-3 whitespace-nowrap">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="font-mono font-bold text-navy">
                                                            {o.order_number}
                                                        </span>
                                                        {o.invoice_url && (
                                                            <a
                                                                href={o.invoice_url}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                title="Print Invoice"
                                                                className="text-navy/50 hover:text-navy"
                                                            >
                                                                <Printer className="h-3.5 w-3.5" />
                                                            </a>
                                                        )}
                                                    </div>
                                                    {o.invoice_number && (
                                                        <div className="text-[10px] text-navy/60">
                                                            Inv: {o.invoice_number}
                                                        </div>
                                                    )}
                                                    <div className="text-[10px] text-navy/50">
                                                        {o.created_at_human}
                                                    </div>
                                                </td>

                                                <td className="px-4 py-3">
                                                    <div className="font-semibold text-navy">
                                                        {o.distributor_name}
                                                    </div>
                                                    <div className="mt-0.5 text-[10px] capitalize text-navy/55">
                                                        Order: {o.status.replace(/_/g, ' ')}
                                                    </div>
                                                </td>

                                                <td className="px-4 py-3 whitespace-nowrap">
                                                    <div className="flex flex-wrap items-center gap-1">
                                                        <span
                                                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                                                o.payment_method === 'credit'
                                                                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                                                    : 'bg-sky-50 text-sky-800 border border-sky-200'
                                                            }`}
                                                        >
                                                            {o.payment_method}
                                                        </span>
                                                        <span
                                                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                                                o.payment_status === 'paid'
                                                                    ? 'bg-emerald-50 text-emerald-700'
                                                                    : o.payment_status === 'partial'
                                                                      ? 'bg-amber-50 text-amber-800'
                                                                      : 'bg-rose-50 text-rose-700'
                                                            }`}
                                                        >
                                                            {o.payment_status}
                                                        </span>
                                                    </div>
                                                </td>

                                                <td className="px-4 py-3 text-right font-heading font-bold text-navy whitespace-nowrap">
                                                    {formatLkr(o.total_amount)}
                                                </td>

                                                <td className="px-4 py-3 text-right font-semibold text-emerald-700 whitespace-nowrap">
                                                    {formatLkr(o.paid_amount)}
                                                    {o.pending_amount > 0 && (
                                                        <div className="text-[10px] font-semibold text-amber-700">
                                                            +{formatLkr(o.pending_amount)} pending
                                                        </div>
                                                    )}
                                                </td>

                                                <td
                                                    className={`px-4 py-3 text-right font-heading font-extrabold whitespace-nowrap ${
                                                        o.balance_due > 0 ? 'text-rose-700' : 'text-emerald-700'
                                                    }`}
                                                >
                                                    {formatLkr(o.balance_due)}
                                                </td>

                                                <td className="px-4 py-3 min-w-[230px]">
                                                    {o.payments.length === 0 ? (
                                                        <span className="text-[11px] text-navy/45 italic">
                                                            {o.payment_method === 'cod' && o.payment_status === 'paid'
                                                                ? 'Settled in cash on delivery'
                                                                : 'No payment slip linked yet'}
                                                        </span>
                                                    ) : (
                                                        <div className="space-y-1.5">
                                                            {o.payments.map((p) => (
                                                                <div
                                                                    key={p.id}
                                                                    className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-navy/10 bg-[#F8FAFC] px-2.5 py-1.5 text-[11px]"
                                                                >
                                                                    <div>
                                                                        <span className="font-mono font-bold text-navy">
                                                                            {p.payment_reference}
                                                                        </span>
                                                                        <span className="ml-1.5 text-[10px] uppercase text-navy/60">
                                                                            {p.payment_method.replace('_', ' ')} • {p.payment_date}
                                                                        </span>
                                                                    </div>
                                                                    <div className="flex items-center gap-1.5">
                                                                        <strong className="text-navy">
                                                                            {formatLkr(p.amount)}
                                                                        </strong>
                                                                        <span
                                                                            className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold uppercase ${
                                                                                p.status === 'approved'
                                                                                    ? 'bg-emerald-100 text-emerald-800'
                                                                                    : p.status === 'rejected'
                                                                                      ? 'bg-rose-100 text-rose-800'
                                                                                      : 'bg-amber-100 text-amber-800'
                                                                            }`}
                                                                        >
                                                                            {p.status}
                                                                        </span>
                                                                        {p.bank_slip_url && (
                                                                            <a
                                                                                href={p.bank_slip_url}
                                                                                target="_blank"
                                                                                rel="noreferrer"
                                                                                title="View Bank Slip"
                                                                                className="text-sky-700 hover:text-sky-900"
                                                                            >
                                                                                <ExternalLink className="h-3 w-3" />
                                                                            </a>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                    {/* General / On-Account Repayments (Not linked to a single Order ID) */}
                    {data.general_payments.length > 0 && (
                        <div className="overflow-hidden rounded-2xl border border-navy/10 bg-white shadow-xs">
                            <div className="border-b border-light-grey bg-[#F8FAFC] px-5 py-3.5 font-heading text-sm font-extrabold text-navy">
                                General Credit Account Repayments ({data.general_payments.length})
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-[#F4F7F9] text-[10px] font-bold uppercase text-navy/65">
                                        <tr>
                                            <th className="px-4 py-2.5">Reference</th>
                                            <th className="px-4 py-2.5">Distributor</th>
                                            <th className="px-4 py-2.5">Method</th>
                                            <th className="px-4 py-2.5">Date</th>
                                            <th className="px-4 py-2.5 text-right">Amount</th>
                                            <th className="px-4 py-2.5">Status</th>
                                            <th className="px-4 py-2.5 text-right">Slip</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-light-grey">
                                        {data.general_payments.map((gp) => (
                                            <tr key={gp.id}>
                                                <td className="px-4 py-2.5 font-mono font-bold text-navy">
                                                    {gp.payment_reference}
                                                </td>
                                                <td className="px-4 py-2.5 font-semibold text-navy">
                                                    {gp.distributor_name}
                                                </td>
                                                <td className="px-4 py-2.5 uppercase text-navy/70">
                                                    {gp.payment_method.replace('_', ' ')}
                                                </td>
                                                <td className="px-4 py-2.5 text-navy/70">{gp.payment_date}</td>
                                                <td className="px-4 py-2.5 text-right font-heading font-bold text-navy">
                                                    {formatLkr(gp.amount)}
                                                </td>
                                                <td className="px-4 py-2.5">
                                                    <span
                                                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                                            gp.status === 'approved'
                                                                ? 'bg-emerald-50 text-emerald-700'
                                                                : gp.status === 'rejected'
                                                                  ? 'bg-rose-50 text-rose-700'
                                                                  : 'bg-amber-50 text-amber-800'
                                                        }`}
                                                    >
                                                        {gp.status}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-2.5 text-right">
                                                    {gp.bank_slip_url ? (
                                                        <a
                                                            href={gp.bank_slip_url}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
                                                        >
                                                            <span>View</span>
                                                            <ExternalLink className="h-3 w-3" />
                                                        </a>
                                                    ) : (
                                                        <span className="text-navy/40">—</span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </>
            ) : null}
        </>
    );
}
