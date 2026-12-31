import React, { useState } from 'react';
import axios from 'axios';
import {
    AlertTriangle,
    Barcode,
    Eye,
    Loader2,
    Printer,
    Receipt,
    RefreshCw,
    RotateCcw,
    Search,
    X,
} from 'lucide-react';
import {
    PosSaleRecord,
    PosSalesSummary,
    formatLkr,
    formatQty,
} from './types';
import {
    buildReceiptPrintUrl,
    cleanBarcodeWithSettings,
    useDeviceSettings,
} from './deviceSettings';

interface ShopSalesTabProps {
    loading: boolean;
    summary: PosSalesSummary | null;
    sales: PosSaleRecord[];
    onFetchSales: (params?: Record<string, string>) => Promise<void>;
    onSaleVoided: () => Promise<void>;
    showToast: (type: 'success' | 'error', text: string) => void;
}

export function ShopSalesTab({
    loading,
    summary,
    sales,
    onFetchSales,
    onSaleVoided,
    showToast,
}: ShopSalesTabProps) {
    const [deviceSettings] = useDeviceSettings();
    const [scanBillNo, setScanBillNo] = useState('');
    const [lookingUp, setLookingUp] = useState(false);

    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [methodFilter, setMethodFilter] = useState('all');

    const [activeSale, setActiveSale] = useState<PosSaleRecord | null>(null);
    const [voidReason, setVoidReason] = useState('');
    const [voidRestock, setVoidRestock] = useState(true);
    const [voiding, setVoiding] = useState(false);

    const applyFilters = (
        nextSearch = search,
        nextStatus = statusFilter,
        nextMethod = methodFilter
    ) => {
        onFetchSales({
            search: nextSearch,
            status: nextStatus,
            payment_method: nextMethod,
        });
    };

    const runBillLookup = async (rawValue: string) => {
        const cleaned = cleanBarcodeWithSettings(rawValue, deviceSettings);
        if (!cleaned || lookingUp) return;

        setLookingUp(true);
        try {
            const { data } = await axios.get('/shop/api/pos/sales/lookup', {
                params: { bill_number: cleaned },
            });
            if (data?.ok && data.sale) {
                setActiveSale(data.sale);
                setScanBillNo('');
            }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                showToast(
                    'error',
                    error.response?.data?.message || 'Bill not found.'
                );
            }
        } finally {
            setLookingUp(false);
        }
    };

    const handleBarcodeLookup = async (e: React.FormEvent) => {
        e.preventDefault();
        await runBillLookup(scanBillNo);
    };

    const openBillDetails = async (sale: PosSaleRecord) => {
        // Fetch via lookup so we also get the SVG barcode ready for preview
        try {
            const { data } = await axios.get('/shop/api/pos/sales/lookup', {
                params: { bill_number: sale.bill_number },
            });
            if (data?.ok && data.sale) {
                setActiveSale(data.sale);
                return;
            }
        } catch {
            // Fallback to list record
        }
        setActiveSale(sale);
    };

    const handleVoidSale = async () => {
        if (!activeSale || activeSale.status === 'voided' || voiding) return;

        setVoiding(true);
        try {
            const { data } = await axios.post(`/shop/api/pos/sales/${activeSale.id}/void`, {
                restock: voidRestock,
                reason: voidReason.trim() || 'Customer refund / bill voided',
            });
            if (data?.ok) {
                showToast('success', data.message || 'Bill voided.');
                setActiveSale(data.sale || null);
                setVoidReason('');
                await onSaleVoided();
            }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                showToast('error', error.response?.data?.message || 'Could not void bill.');
            }
        } finally {
            setVoiding(false);
        }
    };

    return (
        <>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="font-heading text-2xl font-extrabold text-navy sm:text-3xl">
                        POS Sales &amp; Bill Verification
                    </h1>
                    <p className="mt-0.5 text-sm text-navy/65">
                        Review customer bills, scan any printed bill barcode to verify items, reprint receipts, or process customer refunds.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={() => applyFilters()}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-3.5 py-2 font-heading text-xs font-bold text-white hover:bg-navy-light"
                >
                    <RefreshCw className={`h-3.5 w-3.5 text-honey ${loading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                </button>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-2xl border border-navy/10 bg-white p-5 shadow-xs">
                    <div className="text-xs font-semibold uppercase tracking-wide text-navy/55">
                        Today&apos;s POS Sales
                    </div>
                    <div className="mt-2 font-heading text-2xl font-extrabold text-navy">
                        {formatLkr(summary?.today_revenue ?? 0)}
                    </div>
                    <div className="mt-1 text-xs text-navy/60">
                        {summary?.today_bills ?? 0} bill(s) completed today
                    </div>
                </div>

                <div className="rounded-2xl border border-navy/10 bg-white p-5 shadow-xs">
                    <div className="text-xs font-semibold uppercase tracking-wide text-navy/55">
                        Today&apos;s Gross Profit
                    </div>
                    <div className="mt-2 font-heading text-2xl font-extrabold text-emerald-700">
                        {formatLkr(summary?.today_profit ?? 0)}
                    </div>
                    <div className="mt-1 text-xs text-emerald-700/80">
                        Based on exact FIFO batch cost
                    </div>
                </div>

                <div className="rounded-2xl border border-navy/10 bg-white p-5 shadow-xs">
                    <div className="text-xs font-semibold uppercase tracking-wide text-navy/55">
                        Total POS Revenue
                    </div>
                    <div className="mt-2 font-heading text-2xl font-extrabold text-navy">
                        {formatLkr(summary?.total_revenue ?? 0)}
                    </div>
                    <div className="mt-1 text-xs text-navy/60">
                        {summary?.total_bills ?? 0} total bills
                    </div>
                </div>

                <div className="rounded-2xl border border-navy/10 bg-white p-5 shadow-xs">
                    <div className="text-xs font-semibold uppercase tracking-wide text-navy/55">
                        Total Gross Profit
                    </div>
                    <div className="mt-2 font-heading text-2xl font-extrabold text-emerald-700">
                        {formatLkr(summary?.total_profit ?? 0)}
                    </div>
                    <div className="mt-1 text-xs text-navy/60">
                        Completed bills only
                    </div>
                </div>
            </div>

            {/* Scan Bill Barcode Bar */}
            <form
                onSubmit={handleBarcodeLookup}
                className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-honey/60 bg-amber-50/45 p-3.5"
            >
                <div className="flex items-center gap-2 text-navy">
                    <Barcode className="h-5 w-5 text-honey-dark" />
                    <span className="font-heading text-xs font-extrabold uppercase tracking-wide">
                        Verify Bill Barcode:
                    </span>
                </div>
                <input
                    type="text"
                    autoComplete="off"
                    value={scanBillNo}
                    onChange={(e) => {
                        const val = e.target.value;
                        setScanBillNo(val);
                        const cleaned = cleanBarcodeWithSettings(val, deviceSettings);
                        // Auto-lookup for No-Enter scanners scanning a complete POS bill barcode (POS-YYMMDD-0001)
                        if (/^POS-\d{6}-\d{4,}$/i.test(cleaned)) {
                            void runBillLookup(cleaned);
                        }
                    }}
                    onKeyDown={(e) => {
                        const isCtrlJ = e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'j';
                        const isSubmitKey = e.key === 'Tab' || e.key === 'Enter' || e.code === 'NumpadEnter' || isCtrlJ;
                        if (isSubmitKey) {
                            const liveVal = e.currentTarget.value;
                            if (cleanBarcodeWithSettings(liveVal, deviceSettings)) {
                                e.preventDefault();
                                void runBillLookup(liveVal);
                            }
                        }
                    }}
                    placeholder="Scan printed bill barcode or enter Bill No (e.g. POS-261223-0001)..."
                    className="flex-1 min-w-[220px] rounded-xl border border-navy/15 bg-white px-3.5 py-2 font-mono text-xs font-bold text-navy outline-none focus:border-navy"
                />
                <button
                    type="submit"
                    disabled={lookingUp || !scanBillNo.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 font-heading text-xs font-bold text-white hover:bg-navy-light disabled:opacity-45"
                >
                    {lookingUp ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-honey" />
                    ) : (
                        <Search className="h-3.5 w-3.5 text-honey" />
                    )}
                    <span>Check Bill</span>
                </button>
            </form>

            {/* Search & Filters */}
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-navy/10 bg-white p-3.5 shadow-xs">
                <div className="relative flex-1 min-w-[200px]">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-navy/40" />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => {
                            setSearch(e.target.value);
                            applyFilters(e.target.value, statusFilter, methodFilter);
                        }}
                        placeholder="Search bill no, customer name/phone, or product..."
                        className="w-full rounded-xl border border-navy/15 bg-[#F8FAFC] py-2 pl-9 pr-3 text-xs text-navy outline-none focus:border-honey focus:bg-white"
                    />
                </div>
                <select
                    value={methodFilter}
                    onChange={(e) => {
                        setMethodFilter(e.target.value);
                        applyFilters(search, statusFilter, e.target.value);
                    }}
                    className="rounded-xl border border-navy/15 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-navy outline-none focus:border-honey"
                >
                    <option value="all">All Methods</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank / QR</option>
                    <option value="credit">Credit</option>
                </select>
                <select
                    value={statusFilter}
                    onChange={(e) => {
                        setStatusFilter(e.target.value);
                        applyFilters(search, e.target.value, methodFilter);
                    }}
                    className="rounded-xl border border-navy/15 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-navy outline-none focus:border-honey"
                >
                    <option value="all">All Statuses</option>
                    <option value="completed">Completed</option>
                    <option value="voided">Voided / Refunded</option>
                </select>
            </div>

            {/* Sales Table */}
            <div className="overflow-hidden rounded-2xl border border-navy/10 bg-white shadow-xs">
                {loading ? (
                    <div className="flex justify-center py-14">
                        <Loader2 className="h-6 w-6 animate-spin text-honey-dark" />
                    </div>
                ) : sales.length === 0 ? (
                    <div className="p-12 text-center text-sm text-navy/60">
                        <Receipt className="mx-auto h-10 w-10 text-navy/25 mb-2" />
                        No POS sales bills recorded yet.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-[#F4F7F9] text-[10.5px] font-bold uppercase tracking-wide text-navy/65">
                                <tr>
                                    <th className="px-4 py-3">Bill No</th>
                                    <th className="px-4 py-3">Date / Time</th>
                                    <th className="px-4 py-3">Customer</th>
                                    <th className="px-4 py-3">Items</th>
                                    <th className="px-4 py-3">Payment</th>
                                    <th className="px-4 py-3 text-right">Total</th>
                                    <th className="px-4 py-3 text-right">Profit</th>
                                    <th className="px-4 py-3">Status</th>
                                    <th className="px-4 py-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-light-grey">
                                {sales.map((sale) => (
                                    <tr key={sale.id} className="hover:bg-[#FAFBFD]">
                                        <td className="px-4 py-3 font-mono font-bold text-navy">
                                            {sale.bill_number}
                                        </td>
                                        <td className="px-4 py-3 text-navy/70">
                                            {sale.sold_at_human}
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="font-semibold text-navy">
                                                {sale.customer_name || 'Walk-in Customer'}
                                            </div>
                                            {sale.customer_phone && (
                                                <div className="text-[10.5px] text-navy/55">
                                                    {sale.customer_phone}
                                                </div>
                                            )}
                                        </td>
                                        <td className="px-4 py-3">
                                            <span className="rounded-full bg-light-grey px-2 py-0.5 font-bold text-navy">
                                                {sale.items.length}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 uppercase font-semibold text-navy/75">
                                            {sale.payment_method.replace('_', ' ')}
                                        </td>
                                        <td className="px-4 py-3 text-right font-heading font-extrabold text-navy">
                                            {formatLkr(sale.total_amount)}
                                        </td>
                                        <td className="px-4 py-3 text-right font-heading font-bold text-emerald-700">
                                            {sale.status === 'voided'
                                                ? '—'
                                                : formatLkr(sale.profit_total)}
                                        </td>
                                        <td className="px-4 py-3">
                                            <span
                                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                                    sale.status === 'completed'
                                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                                        : 'border-rose-200 bg-rose-50 text-rose-700'
                                                }`}
                                            >
                                                {sale.status}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-right whitespace-nowrap">
                                            <div className="inline-flex items-center gap-1.5">
                                                <button
                                                    type="button"
                                                    onClick={() => openBillDetails(sale)}
                                                    className="inline-flex items-center gap-1 rounded-lg border border-navy/15 bg-white px-2.5 py-1 font-heading text-[11px] font-bold text-navy hover:border-honey"
                                                >
                                                    <Eye className="h-3.5 w-3.5 text-honey-dark" />
                                                    <span>View</span>
                                                </button>
                                                <a
                                                    href={buildReceiptPrintUrl(sale.receipt_url, deviceSettings, undefined, true)}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="inline-flex items-center gap-1 rounded-lg bg-navy px-2.5 py-1 font-heading text-[11px] font-bold text-white hover:bg-navy-light"
                                                >
                                                    <Printer className="h-3.5 w-3.5 text-honey" />
                                                    <span>Print</span>
                                                </a>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* ==================== BILL INSPECT / VOID MODAL ==================== */}
            {activeSale && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div
                        className="fixed inset-0 bg-navy-dark/65 backdrop-blur-xs"
                        onClick={() => setActiveSale(null)}
                    />
                    <div className="relative z-50 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
                        <div className="sticky top-0 z-10 flex items-center justify-between bg-navy px-5 py-4 text-white">
                            <div>
                                <div className="flex items-center gap-2">
                                    <h3 className="font-heading text-base font-extrabold">
                                        Bill {activeSale.bill_number}
                                    </h3>
                                    <span
                                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                                            activeSale.status === 'completed'
                                                ? 'bg-emerald-500 text-white'
                                                : 'bg-rose-500 text-white'
                                        }`}
                                    >
                                        {activeSale.status}
                                    </span>
                                </div>
                                <p className="text-xs text-light-grey/80">
                                    {activeSale.sold_at_human} • {activeSale.customer_name || 'Walk-in Customer'}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setActiveSale(null)}
                                className="rounded-lg p-1 text-white/80 hover:bg-white/10"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="p-5 space-y-4">
                            {activeSale.barcode_svg && (
                                <div className="rounded-xl border border-navy/10 bg-[#FAFBFD] p-3 text-center">
                                    <div
                                        className="mx-auto max-w-[260px]"
                                        dangerouslySetInnerHTML={{ __html: activeSale.barcode_svg }}
                                    />
                                    <div className="mt-1 font-mono text-xs font-bold tracking-widest text-navy">
                                        {activeSale.bill_number}
                                    </div>
                                </div>
                            )}

                            <div className="overflow-x-auto rounded-xl border border-navy/10">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-[#F4F7F9] text-[10px] font-bold uppercase text-navy/65">
                                        <tr>
                                            <th className="px-3 py-2">Product</th>
                                            <th className="px-3 py-2 text-right">Qty</th>
                                            <th className="px-3 py-2 text-right">Unit Price</th>
                                            <th className="px-3 py-2 text-right">FIFO Cost</th>
                                            <th className="px-3 py-2 text-right">Line Total</th>
                                            <th className="px-3 py-2 text-right">Profit</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-light-grey">
                                        {activeSale.items.map((item) => (
                                            <tr key={item.id}>
                                                <td className="px-3 py-2">
                                                    <div className="font-semibold text-navy">{item.product_name}</div>
                                                    {item.product_code && (
                                                        <div className="font-mono text-[10px] text-navy/55">
                                                            {item.product_code}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                    {formatQty(item.quantity)}
                                                    {item.unit_label && item.unit_label !== 'Unit' ? ` ${item.unit_label}` : ''}
                                                </td>
                                                <td className="px-3 py-2 text-right">{formatLkr(item.unit_price)}</td>
                                                <td className="px-3 py-2 text-right text-navy/65">{formatLkr(item.unit_cost)}</td>
                                                <td className="px-3 py-2 text-right font-bold text-navy">{formatLkr(item.line_total)}</td>
                                                <td className="px-3 py-2 text-right font-bold text-emerald-700">{formatLkr(item.line_profit)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-xl bg-[#F4F7F9] p-3.5 text-xs">
                                <div>
                                    <span className="text-navy/60">Grand Total:</span>{' '}
                                    <strong className="font-heading text-sm text-navy">
                                        {formatLkr(activeSale.total_amount)}
                                    </strong>
                                </div>
                                <div>
                                    <span className="text-navy/60">FIFO Cost:</span>{' '}
                                    <strong className="font-heading text-sm text-navy">
                                        {formatLkr(activeSale.cost_total)}
                                    </strong>
                                </div>
                                <div>
                                    <span className="text-navy/60">Bill Profit:</span>{' '}
                                    <strong className="font-heading text-sm text-emerald-700">
                                        {formatLkr(activeSale.profit_total)}
                                    </strong>
                                </div>
                            </div>

                            <div className="flex flex-wrap gap-2">
                                <a
                                    href={buildReceiptPrintUrl(
                                        activeSale.receipt_url,
                                        deviceSettings,
                                        deviceSettings.printer.paperFormat === '58mm' ? '58mm' : '80mm',
                                        true
                                    )}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 font-heading text-xs font-bold text-white hover:bg-navy-light"
                                >
                                    <Printer className="h-3.5 w-3.5 text-honey" />
                                    <span>
                                        Reprint {deviceSettings.printer.paperFormat === '58mm' ? '58mm' : '80mm'} Receipt
                                    </span>
                                </a>
                                <a
                                    href={buildReceiptPrintUrl(activeSale.receipt_url, deviceSettings, 'a4', true)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-honey px-4 py-2 font-heading text-xs font-extrabold text-navy-dark hover:bg-honey-light"
                                >
                                    <Printer className="h-3.5 w-3.5" />
                                    <span>Reprint A4 Invoice</span>
                                </a>
                            </div>

                            {activeSale.status === 'completed' && (
                                <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4 space-y-3">
                                    <div className="flex items-center gap-2 font-heading text-xs font-extrabold text-rose-800">
                                        <AlertTriangle className="h-4 w-4" />
                                        <span>Void / Refund Bill</span>
                                    </div>
                                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                        <input
                                            type="text"
                                            value={voidReason}
                                            onChange={(e) => setVoidReason(e.target.value)}
                                            placeholder="Reason for void/refund..."
                                            className="rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs text-navy outline-none"
                                        />
                                        <label className="flex items-center gap-2 text-xs font-semibold text-navy">
                                            <input
                                                type="checkbox"
                                                checked={voidRestock}
                                                onChange={(e) => setVoidRestock(e.target.checked)}
                                                className="h-4 w-4 rounded border-navy/30 accent-navy"
                                            />
                                            <span>Restock returned items to shelf</span>
                                        </label>
                                    </div>
                                    <button
                                        type="button"
                                        disabled={voiding}
                                        onClick={handleVoidSale}
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 font-heading text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                                    >
                                        {voiding ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                            <RotateCcw className="h-3.5 w-3.5" />
                                        )}
                                        <span>Void Bill &amp; Process Refund</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
