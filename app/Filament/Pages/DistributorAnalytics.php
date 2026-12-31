<?php

namespace App\Filament\Pages;

use App\Models\Distributor;
use App\Models\Grn;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Shop;
use App\Models\ShopPayment;
use App\Models\StockBatch;
use App\Models\SupplierPayment;
use BackedEnum;
use Carbon\Carbon;
use Filament\Pages\Page;
use Illuminate\Support\Facades\DB;
use UnitEnum;

class DistributorAnalytics extends Page
{
    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-chart-bar-square';

    protected static string | UnitEnum | null $navigationGroup = 'Analytics';

    protected static ?string $navigationLabel = 'Distributor Analytics';

    protected static ?string $title = 'Distributor Performance Analytics';

    protected static ?string $slug = 'distributor-analytics';

    protected static ?int $navigationSort = 1;

    protected string $view = 'filament.pages.distributor-analytics';

    public string $distributorId = 'all';

    public string $period = 'all';

    public ?string $dateFrom = null;

    public ?string $dateTo = null;

    public function mount(): void
    {
        $requested = request()->query('distributor_id');
        if (filled($requested) && Distributor::whereKey((int) $requested)->exists()) {
            $this->distributorId = (string) (int) $requested;
        }

        $this->dateFrom = now()->startOfMonth()->toDateString();
        $this->dateTo = now()->toDateString();
    }

    /**
     * @return array<string, string>
     */
    public function getDistributorOptions(): array
    {
        return ['all' => 'All Distributors (Platform Total)'] + Distributor::orderBy('business_name')
            ->pluck('business_name', 'id')
            ->mapWithKeys(fn ($name, $id) => [(string) $id => $name])
            ->all();
    }

    public function getAnalyticsData(): array
    {
        return self::buildAnalyticsData($this->distributorId, $this->period, $this->dateFrom, $this->dateTo);
    }

    /**
     * @return array{0: ?Carbon, 1: ?Carbon, 2: string}
     */
    public static function resolveRangeFor(string $period, ?string $dateFrom = null, ?string $dateTo = null): array
    {
        return match ($period) {
            'daily' => [now()->startOfDay(), now()->endOfDay(), 'Today (' . now()->format('M d, Y') . ')'],
            'weekly' => [now()->startOfWeek(), now()->endOfDay(), 'This Week (' . now()->startOfWeek()->format('M d') . ' – ' . now()->format('M d, Y') . ')'],
            'monthly' => [now()->startOfMonth(), now()->endOfDay(), now()->format('F Y')],
            'annually' => [now()->startOfYear(), now()->endOfDay(), 'Year ' . now()->format('Y')],
            'custom' => [
                $dateFrom ? Carbon::parse($dateFrom)->startOfDay() : now()->startOfMonth()->startOfDay(),
                $dateTo ? Carbon::parse($dateTo)->endOfDay() : now()->endOfDay(),
                ($dateFrom ? Carbon::parse($dateFrom)->format('M d, Y') : '') . ' – ' . ($dateTo ? Carbon::parse($dateTo)->format('M d, Y') : ''),
            ],
            default => [null, null, 'All Time'],
        };
    }

    public static function buildAnalyticsData(
        string $distributorId = 'all',
        string $period = 'all',
        ?string $dateFrom = null,
        ?string $dateTo = null,
    ): array {
        [$from, $to, $periodLabel] = self::resolveRangeFor($period, $dateFrom, $dateTo);
        $distId = $distributorId !== 'all' && is_numeric($distributorId) ? (int) $distributorId : null;
        $selectedDistributor = $distId ? Distributor::find($distId) : null;

        // 1. Orders & Revenue
        $ordersQ = Order::query()
            ->when($distId, fn ($q) => $q->where('distributor_id', $distId))
            ->when($from && $to, fn ($q) => $q->whereBetween('created_at', [$from, $to]));

        $orders = (clone $ordersQ)->with(['distributor', 'shop'])->latest()->get();
        $validOrders = $orders->where('status', '!=', Order::STATUS_CANCELLED);

        $wholesaleRevenue = round((float) $validOrders->sum('total_amount'), 2);
        $codRevenue = round((float) $validOrders->where('payment_method', Order::PAYMENT_COD)->sum('total_amount'), 2);
        $creditRevenue = round((float) $validOrders->where('payment_method', Order::PAYMENT_CREDIT)->sum('total_amount'), 2);
        $deliveredCount = $validOrders->where('status', Order::STATUS_DELIVERED)->count();
        $activeOrdersCount = $validOrders->whereIn('status', [
            Order::STATUS_PENDING,
            Order::STATUS_ACCEPTED,
            Order::STATUS_READY,
            Order::STATUS_OUT_FOR_DELIVERY,
        ])->count();

        // 2. GRNs & Supplier Procurement
        $grnsQ = Grn::query()
            ->when($distId, fn ($q) => $q->where('distributor_id', $distId))
            ->when($from && $to, fn ($q) => $q->whereDate('received_date', '>=', $from->toDateString())->whereDate('received_date', '<=', $to->toDateString()));

        $grns = (clone $grnsQ)->with(['distributor', 'supplier'])->latest('received_date')->get();
        $grnSpend = round((float) $grns->sum('total_amount'), 2);

        $supplierPaid = round((float) SupplierPayment::query()
            ->when($distId, fn ($q) => $q->where('distributor_id', $distId))
            ->when($from && $to, fn ($q) => $q->whereDate('payment_date', '>=', $from->toDateString())->whereDate('payment_date', '<=', $to->toDateString()))
            ->sum('amount'), 2);

        $supplierPayable = round((float) Grn::query()
            ->when($distId, fn ($q) => $q->where('distributor_id', $distId))
            ->where('payment_status', '!=', Grn::PAYMENT_PAID)
            ->selectRaw('COALESCE(SUM(CASE WHEN total_amount > paid_amount THEN total_amount - paid_amount ELSE 0 END), 0) as total')
            ->value('total'), 2);

        // 3. Shop Payments Collected & Outstanding Shop Credit
        $shopPaymentsQ = ShopPayment::query()
            ->when($distId, fn ($q) => $q->where('distributor_id', $distId))
            ->when($from && $to, fn ($q) => $q->whereDate('payment_date', '>=', $from->toDateString())->whereDate('payment_date', '<=', $to->toDateString()));

        $paymentsApproved = round((float) (clone $shopPaymentsQ)->where('status', ShopPayment::STATUS_APPROVED)->sum('amount'), 2);
        $paymentsPending = round((float) (clone $shopPaymentsQ)->where('status', ShopPayment::STATUS_PENDING)->sum('amount'), 2);

        $shops = Shop::query()
            ->when($distId, fn ($q) => $q->where('distributor_id', $distId))
            ->with('distributor')
            ->get();

        $outstandingCredit = round((float) $shops->sum('credit_balance'), 2);
        $totalCreditLimit = round((float) $shops->sum('credit_limit'), 2);

        // 4. Stock Snapshot
        $productsQ = Product::query()->when($distId, fn ($q) => $q->where('distributor_id', $distId));
        $totalProducts = (clone $productsQ)->count();
        $totalStockUnits = round((float) (clone $productsQ)->sum('stock_quantity'), 2);
        $lowStockProducts = (clone $productsQ)->whereColumn('stock_quantity', '<=', 'reorder_level')->count();
        $stockValuation = round((float) StockBatch::query()
            ->when($distId, fn ($q) => $q->where('distributor_id', $distId))
            ->selectRaw('COALESCE(SUM(unit_cost * remaining_quantity), 0) as total')
            ->value('total'), 2);

        // 5. Top Selling Products + Weighted Average FIFO/GRN Cost for Distributor P&L
        $avgUnitCostByProduct = StockBatch::query()
            ->when($distId, fn ($q) => $q->where('distributor_id', $distId))
            ->select(
                'product_id',
                DB::raw('CASE WHEN SUM(received_quantity) > 0 THEN SUM(unit_cost * received_quantity) / SUM(received_quantity) ELSE 0 END as avg_cost')
            )
            ->groupBy('product_id')
            ->pluck('avg_cost', 'product_id');

        $soldItems = OrderItem::query()
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->when($distId, fn ($q) => $q->where('orders.distributor_id', $distId))
            ->where('orders.status', '!=', Order::STATUS_CANCELLED)
            ->when($from && $to, fn ($q) => $q->whereBetween('orders.created_at', [$from, $to]))
            ->get(['order_items.product_id', 'order_items.quantity', 'order_items.line_total']);

        $estimatedCogs = 0.0;
        foreach ($soldItems as $si) {
            $unitCost = (float) ($avgUnitCostByProduct[$si->product_id] ?? 0.0);
            $estimatedCogs += (float) $si->quantity * $unitCost;
        }
        $estimatedCogs = round($estimatedCogs, 2);
        $grossProfit = round($wholesaleRevenue - $estimatedCogs, 2);
        $profitMarginPct = $wholesaleRevenue > 0 ? round(($grossProfit / $wholesaleRevenue) * 100, 1) : 0.0;
        $netCashPosition = round($paymentsApproved - $supplierPaid, 2);

        $topProducts = OrderItem::query()
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->when($distId, fn ($q) => $q->where('orders.distributor_id', $distId))
            ->where('orders.status', '!=', Order::STATUS_CANCELLED)
            ->when($from && $to, fn ($q) => $q->whereBetween('orders.created_at', [$from, $to]))
            ->select(
                'order_items.product_name',
                DB::raw('SUM(order_items.quantity) as total_qty'),
                DB::raw('SUM(order_items.line_total) as total_revenue')
            )
            ->groupBy('order_items.product_name')
            ->orderByDesc('total_revenue')
            ->limit(10)
            ->get();

        // 6. Top Ordering Shops (shop-wise breakdown)
        $topShops = Order::query()
            ->join('shops', 'shops.id', '=', 'orders.shop_id')
            ->when($distId, fn ($q) => $q->where('orders.distributor_id', $distId))
            ->where('orders.status', '!=', Order::STATUS_CANCELLED)
            ->when($from && $to, fn ($q) => $q->whereBetween('orders.created_at', [$from, $to]))
            ->select(
                'shops.id',
                'shops.shop_name',
                'shops.owner_name',
                'shops.credit_balance',
                DB::raw('COUNT(orders.id) as orders_count'),
                DB::raw('SUM(orders.total_amount) as total_spend')
            )
            ->groupBy('shops.id', 'shops.shop_name', 'shops.owner_name', 'shops.credit_balance')
            ->orderByDesc('total_spend')
            ->limit(10)
            ->get();

        return [
            'period_label' => $periodLabel,
            'selected_distributor' => $selectedDistributor,
            'metrics' => [
                'total_orders' => $validOrders->count(),
                'delivered_orders' => $deliveredCount,
                'active_orders' => $activeOrdersCount,
                'wholesale_revenue' => $wholesaleRevenue,
                'estimated_cogs' => $estimatedCogs,
                'gross_profit' => $grossProfit,
                'profit_margin_pct' => $profitMarginPct,
                'net_cash_position' => $netCashPosition,
                'cod_revenue' => $codRevenue,
                'credit_revenue' => $creditRevenue,
                'grn_count' => $grns->count(),
                'grn_spend' => $grnSpend,
                'supplier_paid' => $supplierPaid,
                'supplier_payable' => $supplierPayable,
                'payments_approved' => $paymentsApproved,
                'payments_pending' => $paymentsPending,
                'shops_count' => $shops->count(),
                'outstanding_credit' => $outstandingCredit,
                'total_credit_limit' => $totalCreditLimit,
                'total_products' => $totalProducts,
                'total_stock_units' => $totalStockUnits,
                'low_stock_products' => $lowStockProducts,
                'stock_valuation' => $stockValuation,
            ],
            'top_products' => $topProducts,
            'top_shops' => $topShops,
            'recent_grns' => $grns->take(8),
            'recent_orders' => $orders->take(8),
        ];
    }
}
