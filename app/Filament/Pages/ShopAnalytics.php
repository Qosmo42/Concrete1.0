<?php

namespace App\Filament\Pages;

use App\Models\Order;
use App\Models\Shop;
use App\Models\ShopExpense;
use App\Models\ShopPayment;
use App\Models\ShopProduct;
use App\Models\ShopSale;
use App\Models\ShopSaleItem;
use App\Models\ShopStockBatch;
use App\Models\User;
use BackedEnum;
use Carbon\Carbon;
use Filament\Pages\Page;
use Illuminate\Support\Facades\DB;
use UnitEnum;

class ShopAnalytics extends Page
{
    protected static string | BackedEnum | null $navigationIcon = 'heroicon-o-presentation-chart-line';

    protected static string | UnitEnum | null $navigationGroup = 'Analytics';

    protected static ?string $navigationLabel = 'Shop Analytics';

    protected static ?string $title = 'Retail Shop Performance Analytics';

    protected static ?string $slug = 'shop-analytics';

    protected static ?int $navigationSort = 2;

    protected string $view = 'filament.pages.shop-analytics';

    public string $shopUserId = 'all';

    public string $period = 'all';

    public ?string $dateFrom = null;

    public ?string $dateTo = null;

    public function mount(): void
    {
        $requested = request()->query('shop_user_id');
        if (filled($requested) && User::where('role', User::ROLE_SHOP_OWNER)->whereKey((int) $requested)->exists()) {
            $this->shopUserId = (string) (int) $requested;
        }

        $this->dateFrom = now()->startOfMonth()->toDateString();
        $this->dateTo = now()->toDateString();
    }

    /**
     * @return array<string, string>
     */
    public function getShopOptions(): array
    {
        $options = ['all' => 'All Registered Shops (Platform Total)'];

        $shopOwners = User::where('role', User::ROLE_SHOP_OWNER)
            ->with('shops')
            ->orderBy('name')
            ->get();

        foreach ($shopOwners as $owner) {
            $primaryShop = $owner->shops->first();
            $label = $primaryShop
                ? "{$primaryShop->shop_name} ({$owner->name})"
                : "{$owner->name} ({$owner->email})";
            $options[(string) $owner->id] = $label;
        }

        return $options;
    }

    public function getAnalyticsData(): array
    {
        return self::buildAnalyticsData($this->shopUserId, $this->period, $this->dateFrom, $this->dateTo);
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
        string $shopUserId = 'all',
        string $period = 'all',
        ?string $dateFrom = null,
        ?string $dateTo = null,
    ): array {
        [$from, $to, $periodLabel] = self::resolveRangeFor($period, $dateFrom, $dateTo);
        $userId = $shopUserId !== 'all' && is_numeric($shopUserId) ? (int) $shopUserId : null;
        $selectedOwner = $userId ? User::with('shops.distributor')->find($userId) : null;

        // Resolve linked Shop rows
        $shopsQ = Shop::query()->with('distributor');
        if ($selectedOwner) {
            $shopsQ->where(function ($q) use ($selectedOwner): void {
                $q->where('user_id', $selectedOwner->id)
                    ->orWhereRaw('LOWER(email) = ?', [strtolower($selectedOwner->email)]);
            });
        }
        $shops = $shopsQ->get();
        $shopIds = $shops->pluck('id')->all();

        // 1. Retail POS Sales & P&L
        $salesQ = ShopSale::query()
            ->where('status', ShopSale::STATUS_COMPLETED)
            ->when($userId, fn ($q) => $q->where('user_id', $userId))
            ->when($from && $to, fn ($q) => $q->whereBetween('sold_at', [$from, $to]));

        $sales = (clone $salesQ)->with('user')->latest('sold_at')->get();
        $posRevenue = round((float) $sales->sum('total_amount'), 2);
        $posCogs = round((float) $sales->sum('cost_total'), 2);
        $posGrossProfit = round((float) $sales->sum('profit_total'), 2);
        $grossMarginPct = $posRevenue > 0 ? round(($posGrossProfit / $posRevenue) * 100, 1) : 0.0;

        $expensesTotal = round((float) ShopExpense::query()
            ->when($userId, fn ($q) => $q->where('user_id', $userId))
            ->when($from && $to, fn ($q) => $q->whereDate('expense_date', '>=', $from->toDateString())->whereDate('expense_date', '<=', $to->toDateString()))
            ->sum('amount'), 2);

        $netProfit = round($posGrossProfit - $expensesTotal, 2);
        $netMarginPct = $posRevenue > 0 ? round(($netProfit / $posRevenue) * 100, 1) : 0.0;

        // 2. Wholesale Orders & Payments to Distributors
        $ordersQ = Order::query()
            ->whereIn('shop_id', ! empty($shopIds) ? $shopIds : [0])
            ->where('status', '!=', Order::STATUS_CANCELLED)
            ->when($from && $to, fn ($q) => $q->whereBetween('created_at', [$from, $to]));

        $orders = (clone $ordersQ)->with(['distributor', 'shop'])->latest()->get();
        $wholesaleSpend = round((float) $orders->sum('total_amount'), 2);

        $paymentsQ = ShopPayment::query()
            ->whereIn('shop_id', ! empty($shopIds) ? $shopIds : [0])
            ->when($from && $to, fn ($q) => $q->whereDate('payment_date', '>=', $from->toDateString())->whereDate('payment_date', '<=', $to->toDateString()));

        $wholesalePaid = round((float) (clone $paymentsQ)->where('status', ShopPayment::STATUS_APPROVED)->sum('amount'), 2);
        $wholesalePending = round((float) (clone $paymentsQ)->where('status', ShopPayment::STATUS_PENDING)->sum('amount'), 2);
        $outstandingPayable = round((float) $shops->sum('credit_balance'), 2);
        $totalCreditLimit = round((float) $shops->sum('credit_limit'), 2);

        // 3. Shelf Stock Snapshot
        $shelfQ = ShopProduct::query()->when($userId, fn ($q) => $q->where('user_id', $userId));
        $shelfProductsCount = (clone $shelfQ)->count();
        $shelfUnits = round((float) (clone $shelfQ)->sum('stock_quantity'), 2);
        $lowShelfCount = (clone $shelfQ)->whereColumn('stock_quantity', '<=', 'low_stock_alert')->count();
        $shelfValuation = round((float) ShopStockBatch::query()
            ->when($userId, fn ($q) => $q->where('user_id', $userId))
            ->where('remaining_quantity', '>', 0)
            ->selectRaw('COALESCE(SUM(remaining_quantity * unit_cost), 0) as total')
            ->value('total'), 2);

        // 4. Top-Selling POS Products
        $topPosProducts = ShopSaleItem::query()
            ->join('shop_sales', 'shop_sales.id', '=', 'shop_sale_items.shop_sale_id')
            ->where('shop_sales.status', ShopSale::STATUS_COMPLETED)
            ->when($userId, fn ($q) => $q->where('shop_sales.user_id', $userId))
            ->when($from && $to, fn ($q) => $q->whereBetween('shop_sales.sold_at', [$from, $to]))
            ->select(
                'shop_sale_items.product_name',
                'shop_sale_items.product_code',
                DB::raw('SUM(shop_sale_items.quantity) as total_qty'),
                DB::raw('SUM(shop_sale_items.line_total) as total_revenue'),
                DB::raw('SUM(shop_sale_items.line_profit) as total_profit')
            )
            ->groupBy('shop_sale_items.product_name', 'shop_sale_items.product_code')
            ->orderByDesc('total_revenue')
            ->limit(10)
            ->get();

        // 5. Connected Distributor-wise Breakdown
        $distributorBreakdown = $shops->map(function (Shop $shop) use ($from, $to): array {
            $spend = (float) Order::where('shop_id', $shop->id)
                ->where('status', '!=', Order::STATUS_CANCELLED)
                ->when($from && $to, fn ($q) => $q->whereBetween('created_at', [$from, $to]))
                ->sum('total_amount');

            $orderCount = Order::where('shop_id', $shop->id)
                ->where('status', '!=', Order::STATUS_CANCELLED)
                ->when($from && $to, fn ($q) => $q->whereBetween('created_at', [$from, $to]))
                ->count();

            return [
                'shop_name' => $shop->shop_name,
                'distributor_name' => $shop->distributor?->business_name ?? '—',
                'status' => $shop->status,
                'orders_count' => $orderCount,
                'wholesale_spend' => round($spend, 2),
                'credit_limit' => (float) $shop->credit_limit,
                'credit_balance' => (float) $shop->credit_balance,
            ];
        })->sortByDesc('wholesale_spend')->values();

        return [
            'period_label' => $periodLabel,
            'selected_owner' => $selectedOwner,
            'primary_shop' => $selectedOwner ? $shops->first() : null,
            'metrics' => [
                'pos_bills' => $sales->count(),
                'pos_revenue' => $posRevenue,
                'pos_cogs' => $posCogs,
                'pos_gross_profit' => $posGrossProfit,
                'gross_margin_pct' => $grossMarginPct,
                'expenses_total' => $expensesTotal,
                'net_profit' => $netProfit,
                'net_margin_pct' => $netMarginPct,
                'connected_distributors' => $shops->pluck('distributor_id')->unique()->count(),
                'wholesale_orders' => $orders->count(),
                'wholesale_spend' => $wholesaleSpend,
                'wholesale_paid' => $wholesalePaid,
                'wholesale_pending' => $wholesalePending,
                'outstanding_payable' => $outstandingPayable,
                'total_credit_limit' => $totalCreditLimit,
                'shelf_products' => $shelfProductsCount,
                'shelf_units' => $shelfUnits,
                'low_shelf_count' => $lowShelfCount,
                'shelf_valuation' => $shelfValuation,
            ],
            'top_pos_products' => $topPosProducts,
            'distributor_breakdown' => $distributorBreakdown,
            'recent_pos_sales' => $sales->take(8),
            'recent_orders' => $orders->take(8),
        ];
    }
}
