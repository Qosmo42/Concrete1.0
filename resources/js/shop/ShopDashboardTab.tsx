import {
    AlertTriangle,
    ArrowRight,
    Boxes,
    Building2,
    CheckCircle2,
    CreditCard,
    Loader2,
    Package,
    Printer,
    Receipt,
    RefreshCw,
    ShoppingBag,
    TrendingUp,
    Truck,
    Wallet,
} from 'lucide-react';
import {
    DashboardPosTrendDay,
    DashboardRecentPosSale,
    DashboardStockWatchItem,
    DashboardTopProduct,
    OverviewSummary,
    ShopOrder,
    formatLkr,
    formatQty,
} from './types';

interface ShopDashboardTabProps {
    shopDisplayName: string;
    loading: boolean;
    summary: OverviewSummary | null;
    deliveriesToday: ShopOrder[];
    recentOrders: ShopOrder[];
    pos7DayTrend: DashboardPosTrendDay[];
    topSellingProducts: DashboardTopProduct[];
    recentPosSales: DashboardRecentPosSale[];
    stockWatchlist: DashboardStockWatchItem[];
    confirmingOrderId: number | null;
    onNavigate: (
        tab:
            | 'pos'
            | 'sales'
            | 'accounts'
            | 'stock'
            | 'distributors'
            | 'orders'
            | 'payments'
    ) => void;
    onConfirmReceived: (orderId: number) => void;
    onReorderOrder: (order: ShopOrder) => void;
    onReorderStockItem: (distributorId: number, searchTerm: string) => void;
}

export function ShopDashboardTab({
    shopDisplayName,
    loading,
    summary,
    deliveriesToday,
    recentOrders,
    pos7DayTrend,
    topSellingProducts,
    recentPosSales,
    stockWatchlist,
    confirmingOrderId,
    onNavigate,
    onConfirmReceived,
    onReorderOrder,
    onReorderStockItem,
}: ShopDashboardTabProps) {
    const maxTrendRevenue = Math.max(
        1,
        ...pos7DayTrend.map((d) => d.revenue)
    );

    const todayLabel = new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });

    const lowStockCount = summary?.low_stock_count ?? 0;

    return (
        <>
            {/* Header + Primary Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-honey-dark">
                        {todayLabel}
                    </div>
                    <h1 className="font-heading text-2xl font-extrabold text-navy sm:text-3xl">
                        {shopDisplayName}
                    </h1>
                    <p className="mt-0.5 text-sm text-navy/65">
                        Live POS sales, daily profit, shelf stock alerts, and wholesale deliveries at a glance.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => onNavigate('pos')}
                        className="inline-flex items-center gap-2 rounded-xl bg-honey px-4 py-2.5 font-heading text-xs font-extrabold text-navy-dark shadow-sm transition hover:bg-honey-light"
                    >
                        <Receipt className="h-4 w-4" />
                        <span>Open POS Billing</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => onNavigate('stock')}
                        className="inline-flex items-center gap-2 rounded-xl border border-navy/15 bg-white px-3.5 py-2.5 font-heading text-xs font-bold text-navy shadow-xs transition hover:border-honey"
                    >
                        <Boxes className="h-4 w-4 text-honey-dark" />
                        <span>My Stock</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => onNavigate('distributors')}
                        className="inline-flex items-center gap-2 rounded-xl bg-navy px-4 py-2.5 font-heading text-xs font-bold text-white shadow-sm transition hover:bg-navy-light"
                    >
                        <Building2 className="h-4 w-4 text-honey" />
                        <span>Order Wholesale</span>
                        <ArrowRight className="h-3.5 w-3.5 text-honey" />
                    </button>
                </div>
            </div>

            {loading ? (
                <div className="flex items-center justify-center py-20 text-navy/60">
                    <Loader2 className="h-6 w-6 animate-spin text-honey-dark" />
                </div>
            ) : (
                <>
                    {/* Urgent Out-for-Delivery Banner (Only shown when lorries are arriving today) */}
                    {deliveriesToday.length > 0 && (
                        <div className="rounded-2xl border-2 border-honey bg-navy p-5 text-white shadow-md">
                            <div className="flex items-center gap-2 font-heading text-sm font-bold uppercase tracking-wider text-honey">
                                <Truck className="h-4 w-4" />
                                <span>
                                    Incoming Wholesale Deliveries Today ({deliveriesToday.length})
                                </span>
                            </div>
                            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                                {deliveriesToday.map((order) => (
                                    <div
                                        key={order.id}
                                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/10 p-4"
                                    >
                                        <div>
                                            <div className="font-heading text-sm font-bold">
                                                {order.order_number} • {order.distributor_name}
                                            </div>
                                            <div className="mt-0.5 text-xs text-light-grey/80">
                                                Total: {formatLkr(order.total_amount)}
                                                {order.sales_rep_name && ` • Rep: ${order.sales_rep_name}`}
                                            </div>
                                            {order.delivery_otp && (
                                                <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-honey px-2.5 py-1 font-heading text-xs font-extrabold text-navy-dark">
                                                    Delivery OTP: {order.delivery_otp}
                                                </div>
                                            )}
                                        </div>
                                        <button
                                            type="button"
                                            disabled={confirmingOrderId === order.id}
                                            onClick={() => onConfirmReceived(order.id)}
                                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 font-heading text-xs font-bold text-white transition hover:bg-emerald-400 disabled:opacity-60"
                                        >
                                            <CheckCircle2 className="h-4 w-4" />
                                            <span>Mark as Received</span>
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Top 4 Executive KPI Cards: POS Sales, Net Profit, Shelf Stock, Wholesale Credit */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        {/* 1. Today's POS Sales */}
                        <button
                            type="button"
                            onClick={() => onNavigate('sales')}
                            className="group rounded-2xl border border-navy/10 bg-white p-5 text-left shadow-xs transition hover:border-honey hover:shadow-md"
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold uppercase tracking-wide text-navy/55">
                                    Today&apos;s POS Sales
                                </span>
                                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-navy/5 text-navy group-hover:bg-honey group-hover:text-navy-dark transition">
                                    <Receipt className="h-4 w-4" />
                                </span>
                            </div>
                            <div className="mt-2 font-heading text-2xl font-extrabold text-navy">
                                {formatLkr(summary?.today_pos_revenue ?? 0)}
                            </div>
                            <div className="mt-1.5 flex items-center justify-between text-[11px]">
                                <span className="font-semibold text-navy/70">
                                    {summary?.today_pos_bills ?? 0} bill(s) today
                                </span>
                                <span className="text-emerald-700 font-semibold">
                                    Cash: {formatLkr(summary?.today_cash_sales ?? 0)}
                                </span>
                            </div>
                        </button>

                        {/* 2. Today's Net Profit */}
                        <button
                            type="button"
                            onClick={() => onNavigate('accounts')}
                            className="group rounded-2xl bg-gradient-to-br from-navy to-navy-light p-5 text-left text-white shadow-sm transition hover:shadow-md"
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold uppercase tracking-wide text-honey">
                                    Today&apos;s Net Profit
                                </span>
                                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-honey">
                                    <TrendingUp className="h-4 w-4" />
                                </span>
                            </div>
                            <div className="mt-2 font-heading text-2xl font-extrabold text-white">
                                {formatLkr(summary?.today_net_profit ?? 0)}
                            </div>
                            <div className="mt-1.5 flex items-center justify-between text-[11px] text-light-grey/80">
                                <span>Gross: {formatLkr(summary?.today_pos_profit ?? 0)}</span>
                                <span>Exp: {formatLkr(summary?.today_expenses ?? 0)}</span>
                            </div>
                        </button>

                        {/* 3. Shelf Stock & Low Alerts */}
                        <button
                            type="button"
                            onClick={() => onNavigate('stock')}
                            className={`group rounded-2xl border p-5 text-left shadow-xs transition hover:shadow-md ${
                                lowStockCount > 0
                                    ? 'border-amber-300 bg-amber-50/55 hover:border-amber-400'
                                    : 'border-navy/10 bg-white hover:border-honey'
                            }`}
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold uppercase tracking-wide text-navy/60">
                                    Shelf Stock Health
                                </span>
                                <span
                                    className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                                        lowStockCount > 0
                                            ? 'bg-amber-200/70 text-amber-900'
                                            : 'bg-emerald-50 text-emerald-700'
                                    }`}
                                >
                                    {lowStockCount > 0 ? (
                                        <AlertTriangle className="h-4 w-4" />
                                    ) : (
                                        <Boxes className="h-4 w-4" />
                                    )}
                                </span>
                            </div>
                            <div className="mt-2 font-heading text-2xl font-extrabold text-navy">
                                {formatQty(summary?.total_shelf_units ?? 0)}{' '}
                                <span className="text-xs font-semibold text-navy/60">units</span>
                            </div>
                            <div className="mt-1.5 flex items-center justify-between text-[11px]">
                                <span className="text-navy/65">
                                    {summary?.shop_products_count ?? 0} items •{' '}
                                    {formatLkr(summary?.stock_value_cost ?? 0)}
                                </span>
                                {lowStockCount > 0 ? (
                                    <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                        {lowStockCount} Low
                                    </span>
                                ) : (
                                    <span className="font-semibold text-emerald-700">Healthy</span>
                                )}
                            </div>
                        </button>

                        {/* 4. Wholesale Payable & Active Orders */}
                        <button
                            type="button"
                            onClick={() => onNavigate('payments')}
                            className="group rounded-2xl border border-navy/10 bg-white p-5 text-left shadow-xs transition hover:border-honey hover:shadow-md"
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold uppercase tracking-wide text-navy/55">
                                    Wholesale Credit &amp; Orders
                                </span>
                                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-navy/5 text-navy group-hover:bg-honey group-hover:text-navy-dark transition">
                                    <CreditCard className="h-4 w-4" />
                                </span>
                            </div>
                            <div className="mt-2 font-heading text-2xl font-extrabold text-navy">
                                {formatLkr(summary?.total_credit_used ?? 0)}
                            </div>
                            <div className="mt-1.5 flex items-center justify-between text-[11px]">
                                <span className="text-emerald-700 font-semibold">
                                    Avail: {formatLkr(summary?.total_available_credit ?? 0)}
                                </span>
                                <span className="text-sky-700 font-semibold">
                                    {summary?.active_orders ?? 0} active
                                </span>
                            </div>
                        </button>
                    </div>

                    {/* Row 2: 7-Day POS Sales Chart + Top-Selling Products */}
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                        {/* Left 7 cols: 7-Day POS Performance + Monthly Profit Strip */}
                        <div className="lg:col-span-7 rounded-2xl border border-navy/10 bg-white p-5 shadow-xs flex flex-col justify-between">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-grey pb-3">
                                <div>
                                    <h2 className="font-heading text-base font-extrabold text-navy">
                                        Last 7 Days POS Sales &amp; Profit
                                    </h2>
                                    <p className="text-xs text-navy/55">
                                        Daily retail counter revenue (Navy) vs gross profit (Honey)
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => onNavigate('accounts')}
                                    className="font-heading text-xs font-bold text-navy hover:text-honey-dark"
                                >
                                    Full Accounts &rarr;
                                </button>
                            </div>

                            {/* Pure CSS Responsive 7-Day Bar Chart */}
                            <div className="mt-5 grid grid-cols-7 gap-2 sm:gap-3 items-end h-44 pt-4">
                                {pos7DayTrend.map((day) => {
                                    const revPct = Math.max(
                                        day.revenue > 0 ? 10 : 3,
                                        Math.round((day.revenue / maxTrendRevenue) * 100)
                                    );
                                    const profPct =
                                        day.profit > 0
                                            ? Math.max(
                                                  6,
                                                  Math.round((day.profit / maxTrendRevenue) * 100)
                                              )
                                            : 0;
                                    return (
                                        <div
                                            key={day.date}
                                            className="flex flex-col items-center h-full justify-end group"
                                            title={`${day.label}: Revenue ${formatLkr(day.revenue)} | Profit ${formatLkr(day.profit)} (${day.bills} bills)`}
                                        >
                                            <div className="mb-1 text-[9.5px] font-bold text-navy/65 truncate max-w-full">
                                                {day.revenue > 0
                                                    ? `${Math.round(day.revenue).toLocaleString()}`
                                                    : '0'}
                                            </div>
                                            <div className="flex w-full max-w-[38px] items-end justify-center gap-1 h-28">
                                                <div
                                                    className="w-1/2 rounded-t-md bg-navy transition-all group-hover:bg-navy-light"
                                                    style={{ height: `${revPct}%` }}
                                                />
                                                <div
                                                    className="w-1/2 rounded-t-md bg-honey transition-all group-hover:bg-honey-dark"
                                                    style={{ height: `${profPct}%` }}
                                                />
                                            </div>
                                            <div className="mt-2 text-[10px] font-semibold text-navy/65">
                                                {day.label}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Month-to-Date Summary Strip */}
                            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#F4F7F9] p-3 text-center text-xs">
                                <div>
                                    <div className="text-[10px] font-bold uppercase text-navy/55">
                                        Month Revenue
                                    </div>
                                    <div className="mt-0.5 font-heading text-sm font-extrabold text-navy">
                                        {formatLkr(summary?.month_pos_revenue ?? 0)}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-[10px] font-bold uppercase text-navy/55">
                                        Month Expenses
                                    </div>
                                    <div className="mt-0.5 font-heading text-sm font-extrabold text-rose-700">
                                        {formatLkr(summary?.month_expenses ?? 0)}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-[10px] font-bold uppercase text-navy/55">
                                        Month Net Profit
                                    </div>
                                    <div className="mt-0.5 font-heading text-sm font-extrabold text-emerald-700">
                                        {formatLkr(summary?.month_net_profit ?? 0)}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Right 5 cols: Top-Selling POS Products */}
                        <div className="lg:col-span-5 rounded-2xl border border-navy/10 bg-white shadow-xs overflow-hidden flex flex-col">
                            <div className="flex items-center justify-between border-b border-light-grey px-5 py-4">
                                <div>
                                    <h2 className="font-heading text-base font-extrabold text-navy">
                                        Top-Selling Items (30 Days)
                                    </h2>
                                    <p className="text-xs text-navy/55">
                                        Fastest moving products at your POS counter
                                    </p>
                                </div>
                                <Wallet className="h-4 w-4 text-honey-dark" />
                            </div>

                            <div className="flex-1 divide-y divide-light-grey">
                                {topSellingProducts.length === 0 ? (
                                    <div className="p-8 text-center text-xs text-navy/55">
                                        Complete your first POS bill to see fast-moving products and profit leaders here.
                                    </div>
                                ) : (
                                    topSellingProducts.map((item, idx) => (
                                        <div
                                            key={`${item.product_name}-${idx}`}
                                            className="flex items-center justify-between gap-3 px-5 py-3"
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-navy font-heading text-xs font-extrabold text-honey">
                                                    #{idx + 1}
                                                </span>
                                                <div className="min-w-0">
                                                    <div className="truncate font-heading text-xs font-extrabold text-navy">
                                                        {item.product_name}
                                                    </div>
                                                    <div className="text-[10.5px] text-navy/55">
                                                        {item.product_code ? `${item.product_code} • ` : ''}
                                                        Sold: <strong>{formatQty(item.qty_sold)}</strong> units
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <div className="font-heading text-xs font-extrabold text-navy">
                                                    {formatLkr(item.revenue)}
                                                </div>
                                                <div className="text-[10.5px] font-bold text-emerald-700">
                                                    +{formatLkr(item.profit)}
                                                </div>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Row 3: Recent POS Bills + Shelf Stock Watchlist */}
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                        {/* Left 6 cols: Recent POS Bills */}
                        <div className="lg:col-span-6 rounded-2xl border border-navy/10 bg-white shadow-xs overflow-hidden">
                            <div className="flex items-center justify-between border-b border-light-grey px-5 py-4">
                                <h2 className="font-heading text-base font-extrabold text-navy">
                                    Recent POS Customer Bills
                                </h2>
                                <button
                                    type="button"
                                    onClick={() => onNavigate('sales')}
                                    className="font-heading text-xs font-bold text-navy hover:text-honey-dark"
                                >
                                    All POS Sales &rarr;
                                </button>
                            </div>

                            {recentPosSales.length === 0 ? (
                                <div className="p-8 text-center text-xs text-navy/55">
                                    No customer bills yet.{' '}
                                    <button
                                        type="button"
                                        onClick={() => onNavigate('pos')}
                                        className="font-bold text-navy underline"
                                    >
                                        Open POS Billing
                                    </button>{' '}
                                    to create your first bill.
                                </div>
                            ) : (
                                <div className="divide-y divide-light-grey">
                                    {recentPosSales.map((sale) => (
                                        <div
                                            key={sale.id}
                                            className="flex flex-wrap items-center justify-between gap-2 px-5 py-3"
                                        >
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-mono text-xs font-bold text-navy">
                                                        {sale.bill_number}
                                                    </span>
                                                    <span className="rounded bg-light-grey px-1.5 py-0.5 text-[10px] font-bold uppercase text-navy/75">
                                                        {sale.payment_method.replace('_', ' ')}
                                                    </span>
                                                    {sale.status === 'voided' && (
                                                        <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-700">
                                                            Voided
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="mt-0.5 text-[11px] text-navy/60">
                                                    {sale.customer_name || 'Walk-in'} • {sale.items_count} item(s) •{' '}
                                                    {sale.sold_at_human}
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2.5">
                                                <div className="text-right">
                                                    <div className="font-heading text-xs font-extrabold text-navy">
                                                        {formatLkr(sale.total_amount)}
                                                    </div>
                                                    {sale.status === 'completed' && (
                                                        <div className="text-[10px] font-bold text-emerald-700">
                                                            +{formatLkr(sale.profit_total)}
                                                        </div>
                                                    )}
                                                </div>
                                                <a
                                                    href={`${sale.receipt_url}?layout=thermal`}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-navy/15 bg-white text-navy hover:border-honey hover:bg-amber-50"
                                                    title="Print Bill"
                                                >
                                                    <Printer className="h-3.5 w-3.5" />
                                                </a>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Right 6 cols: Shelf Stock Watchlist & Quick Re-order */}
                        <div className="lg:col-span-6 rounded-2xl border border-navy/10 bg-white shadow-xs overflow-hidden">
                            <div className="flex items-center justify-between border-b border-light-grey px-5 py-4">
                                <h2 className="font-heading text-base font-extrabold text-navy">
                                    Shelf Stock Watchlist
                                </h2>
                                <button
                                    type="button"
                                    onClick={() => onNavigate('stock')}
                                    className="font-heading text-xs font-bold text-navy hover:text-honey-dark"
                                >
                                    Manage My Stock &rarr;
                                </button>
                            </div>

                            {stockWatchlist.length === 0 ? (
                                <div className="p-8 text-center text-xs text-navy/55">
                                    Shelf stock will appear here automatically once wholesale orders are delivered.
                                </div>
                            ) : (
                                <div className="divide-y divide-light-grey">
                                    {stockWatchlist.map((item) => (
                                        <div
                                            key={item.id}
                                            className="flex flex-wrap items-center justify-between gap-2 px-5 py-3"
                                        >
                                            <div className="flex items-center gap-3 min-w-0 flex-1">
                                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-light-grey bg-[#F4F7F9] p-1">
                                                    {item.image ? (
                                                        <img
                                                            src={item.image}
                                                            alt={item.name}
                                                            className="max-h-full max-w-full object-contain"
                                                        />
                                                    ) : (
                                                        <Package className="h-4 w-4 text-navy/25" />
                                                    )}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="truncate font-heading text-xs font-extrabold text-navy">
                                                            {item.name}
                                                        </span>
                                                        {item.product_code && (
                                                            <span className="shrink-0 rounded bg-navy px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-honey">
                                                                {item.product_code}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="mt-0.5 text-[11px] text-navy/60">
                                                        Cost: {formatLkr(item.last_buying_cost)} • Retail:{' '}
                                                        <strong>
                                                            {item.retail_price > 0
                                                                ? formatLkr(item.retail_price)
                                                                : 'Not set'}
                                                        </strong>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2">
                                                <span
                                                    className={`rounded-lg border px-2.5 py-1 font-heading text-xs font-extrabold ${
                                                        item.stock_quantity <= 0
                                                            ? 'border-rose-200 bg-rose-50 text-rose-700'
                                                            : item.is_low_stock
                                                              ? 'border-amber-300 bg-amber-50 text-amber-800'
                                                              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                                    }`}
                                                >
                                                    {item.stock_breakdown || `${formatQty(item.stock_quantity)} left`}
                                                </span>
                                                {item.best_distributor && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            onReorderStockItem(
                                                                item.best_distributor!.distributor_id,
                                                                item.best_distributor!.product_name
                                                            )
                                                        }
                                                        title={`Re-order from ${item.best_distributor.distributor_name}`}
                                                        className="inline-flex items-center gap-1 rounded-lg bg-honey px-2.5 py-1 font-heading text-[11px] font-extrabold text-navy-dark hover:bg-honey-light"
                                                    >
                                                        <ShoppingBag className="h-3 w-3" />
                                                        <span>Order</span>
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Compact Bottom Strip: Latest Wholesale Orders */}
                    {recentOrders.length > 0 && (
                        <div className="rounded-2xl border border-navy/10 bg-white shadow-xs overflow-hidden">
                            <div className="flex items-center justify-between border-b border-light-grey px-5 py-3.5">
                                <h2 className="font-heading text-sm font-extrabold text-navy">
                                    Latest Wholesale Orders ({summary?.connected_distributors ?? 0} Connected Distributors)
                                </h2>
                                <button
                                    type="button"
                                    onClick={() => onNavigate('orders')}
                                    className="font-heading text-xs font-bold text-navy hover:text-honey-dark"
                                >
                                    View All Orders &rarr;
                                </button>
                            </div>
                            <div className="divide-y divide-light-grey">
                                {recentOrders.map((order) => (
                                    <div
                                        key={order.id}
                                        className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-xs"
                                    >
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-heading font-extrabold text-navy">
                                                {order.order_number}
                                            </span>
                                            <span className="text-navy/65">{order.distributor_name}</span>
                                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold capitalize text-emerald-700">
                                                {order.status.replace(/_/g, ' ')}
                                            </span>
                                            <span className="text-navy/55">
                                                • {order.items.length} item(s) • {formatLkr(order.total_amount)}
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => onReorderOrder(order)}
                                            className="inline-flex items-center gap-1 rounded-lg bg-honey/25 px-2.5 py-1 font-heading text-[11px] font-bold text-navy hover:bg-honey"
                                        >
                                            <RefreshCw className="h-3 w-3" />
                                            <span>Re-order</span>
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </>
            )}
        </>
    );
}
