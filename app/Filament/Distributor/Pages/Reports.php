<?php

namespace App\Filament\Distributor\Pages;

use App\Models\Grn;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Shop;
use App\Models\ShopPayment;
use App\Models\StockBatch;
use App\Models\SupplierPayment;
use App\Support\DistributorContext;
use BackedEnum;
use Carbon\Carbon;
use Filament\Pages\Page;
use Illuminate\Support\Facades\DB;
use Livewire\Attributes\Url;
use UnitEnum;

class Reports extends Page
{
    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-chart-bar';

    protected static string | UnitEnum | null $navigationGroup = 'Analytics';

    protected static ?string $navigationLabel = 'Reports';

    protected static ?int $navigationSort = 1;

    protected string $view = 'filament.distributor.pages.reports';

    #[Url]
    public string $period = 'month';

    #[Url(as: 'from')]
    public ?string $customFrom = null;

    #[Url(as: 'to')]
    public ?string $customTo = null;

    public static function canAccess(): bool
    {
        return DistributorContext::isDistributorOwner();
    }

    public function mount(): void
    {
        $this->customFrom ??= now()->startOfMonth()->toDateString();
        $this->customTo ??= now()->toDateString();
    }

    public function setPeriod(string $period): void
    {
        $this->period = $period;
    }

    /**
     * @return array{0: ?Carbon, 1: ?Carbon, 2: string}
     */
    public static function resolveDateRange(string $period, ?string $customFrom = null, ?string $customTo = null): array
    {
        return match ($period) {
            'today' => [now()->startOfDay(), now()->endOfDay(), 'Today (' . now()->format('M d, Y') . ')'],
            'week' => [now()->startOfWeek(), now()->endOfWeek(), 'This Week'],
            'month' => [now()->startOfMonth(), now()->endOfMonth(), now()->format('F Y')],
            'year' => [now()->startOfYear(), now()->endOfYear(), 'Year ' . now()->format('Y')],
            'custom' => [
                filled($customFrom) ? Carbon::parse($customFrom)->startOfDay() : now()->startOfMonth(),
                filled($customTo) ? Carbon::parse($customTo)->endOfDay() : now()->endOfDay(),
                (filled($customFrom) ? Carbon::parse($customFrom)->format('M d, Y') : 'Start')
                    . ' – '
                    . (filled($customTo) ? Carbon::parse($customTo)->format('M d, Y') : 'Today'),
            ],
            default => [null, null, 'All Time'],
        };
    }

    public static function buildReportPayload(int $distributorId, string $period = 'month', ?string $customFrom = null, ?string $customTo = null): array
    {
        [$start, $end, $rangeLabel] = self::resolveDateRange($period, $customFrom, $customTo);

        $ordersQuery = Order::where('distributor_id', $distributorId)
            ->where('status', '!=', Order::STATUS_CANCELLED)
            ->when($start && $end, fn ($q) => $q->whereBetween('created_at', [$start, $end]));

        $salesRevenue = round((float) (clone $ordersQuery)->sum('total_amount'), 2);
        $ordersCount = (clone $ordersQuery)->count();

        $todaySales = round((float) Order::where('distributor_id', $distributorId)
            ->where('status', '!=', Order::STATUS_CANCELLED)
            ->whereDate('created_at', today())
            ->sum('total_amount'), 2);

        // Weighted-average GRN buying cost per product for Distributor COGS & Gross Profit
        $avgCostByProduct = StockBatch::where('distributor_id', $distributorId)
            ->selectRaw('product_id, CASE WHEN SUM(received_quantity) > 0 THEN SUM(received_quantity * unit_cost) / SUM(received_quantity) ELSE 0 END as avg_cost')
            ->groupBy('product_id')
            ->pluck('avg_cost', 'product_id');

        $periodItems = OrderItem::query()
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('orders.distributor_id', $distributorId)
            ->where('orders.status', '!=', Order::STATUS_CANCELLED)
            ->when($start && $end, fn ($q) => $q->whereBetween('orders.created_at', [$start, $end]))
            ->get(['order_items.product_id', 'order_items.quantity']);

        $estimatedCogs = round((float) $periodItems->sum(
            fn ($item) => (float) $item->quantity * (float) ($avgCostByProduct[$item->product_id] ?? 0)
        ), 2);

        $grossProfit = round($salesRevenue - $estimatedCogs, 2);
        $grossMarginPct = $salesRevenue > 0 ? round(($grossProfit / $salesRevenue) * 100, 1) : 0.0;

        $grnSpend = round((float) Grn::where('distributor_id', $distributorId)
            ->when($start && $end, fn ($q) => $q
                ->whereDate('received_date', '>=', $start->toDateString())
                ->whereDate('received_date', '<=', $end->toDateString()))
            ->sum('total_amount'), 2);

        $shopCollections = round((float) ShopPayment::where('distributor_id', $distributorId)
            ->where('status', ShopPayment::STATUS_APPROVED)
            ->when($start && $end, fn ($q) => $q
                ->whereDate('payment_date', '>=', $start->toDateString())
                ->whereDate('payment_date', '<=', $end->toDateString()))
            ->sum('amount'), 2);

        $supplierPaid = round((float) SupplierPayment::where('distributor_id', $distributorId)
            ->when($start && $end, fn ($q) => $q
                ->whereDate('payment_date', '>=', $start->toDateString())
                ->whereDate('payment_date', '<=', $end->toDateString()))
            ->sum('amount'), 2);

        $outstandingCredit = round((float) Shop::where('distributor_id', $distributorId)->sum('credit_balance'), 2);

        $stockValuation = round((float) StockBatch::where('distributor_id', $distributorId)
            ->selectRaw('COALESCE(SUM(unit_cost * remaining_quantity), 0) as total')
            ->value('total'), 2);

        $supplierPayables = round((float) Grn::where('distributor_id', $distributorId)
            ->where('payment_status', '!=', Grn::PAYMENT_PAID)
            ->selectRaw('COALESCE(SUM(CASE WHEN total_amount > paid_amount THEN total_amount - paid_amount ELSE 0 END), 0) as total')
            ->value('total'), 2);

        $topProducts = OrderItem::query()
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('orders.distributor_id', $distributorId)
            ->where('orders.status', '!=', Order::STATUS_CANCELLED)
            ->when($start && $end, fn ($q) => $q->whereBetween('orders.created_at', [$start, $end]))
            ->select(
                'order_items.product_name',
                DB::raw('SUM(order_items.quantity) as total_qty'),
                DB::raw('SUM(order_items.line_total) as total_revenue')
            )
            ->groupBy('order_items.product_name')
            ->orderByDesc('total_revenue')
            ->limit(10)
            ->get();

        $creditShops = Shop::where('distributor_id', $distributorId)
            ->orderByDesc('credit_balance')
            ->limit(15)
            ->get();

        $unpaidGrns = Grn::where('distributor_id', $distributorId)
            ->with('supplier')
            ->where('total_amount', '>', 0)
            ->where('payment_status', '!=', Grn::PAYMENT_PAID)
            ->orderByDesc('received_date')
            ->limit(15)
            ->get();

        $lowStock = Product::where('distributor_id', $distributorId)
            ->with('measurement')
            ->whereColumn('stock_quantity', '<=', 'reorder_level')
            ->orderBy('stock_quantity')
            ->limit(15)
            ->get();

        return [
            'period' => $period,
            'range_label' => $rangeLabel,
            'metrics' => [
                'today_sales' => $todaySales,
                'sales_revenue' => $salesRevenue,
                'orders_count' => $ordersCount,
                'estimated_cogs' => $estimatedCogs,
                'gross_profit' => $grossProfit,
                'gross_margin_pct' => $grossMarginPct,
                'grn_spend' => $grnSpend,
                'shop_collections' => $shopCollections,
                'supplier_paid' => $supplierPaid,
                'net_cash_flow' => round($shopCollections - $supplierPaid, 2),
                'outstanding_credit' => $outstandingCredit,
                'supplier_payables' => $supplierPayables,
                'stock_valuation' => $stockValuation,
            ],
            'top_products' => $topProducts,
            'credit_shops' => $creditShops,
            'unpaid_grns' => $unpaidGrns,
            'low_stock' => $lowStock,
        ];
    }

    public function getReportData(): array
    {
        return self::buildReportPayload(
            (int) DistributorContext::id(),
            $this->period,
            $this->customFrom,
            $this->customTo,
        );
    }
}
