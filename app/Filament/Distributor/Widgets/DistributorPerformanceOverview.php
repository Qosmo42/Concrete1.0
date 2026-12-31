<?php

namespace App\Filament\Distributor\Widgets;

use App\Filament\Distributor\Pages\DirectGrn;
use App\Filament\Distributor\Pages\Reports;
use App\Filament\Distributor\Resources\OrderResource;
use App\Filament\Distributor\Resources\PurchaseOrderResource;
use App\Filament\Distributor\Resources\ShopPaymentResource;
use App\Filament\Distributor\Resources\ShopResource;
use App\Filament\Distributor\Resources\StockResource;
use App\Filament\Distributor\Resources\SupplierPaymentResource;
use App\Models\Grn;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Shop;
use App\Models\ShopPayment;
use App\Support\DistributorContext;
use Filament\Widgets\Widget;
use Illuminate\Support\Facades\DB;

class DistributorPerformanceOverview extends Widget
{
    protected static bool $isLazy = false;

    protected static ?int $sort = 2;

    protected int | string | array $columnSpan = 'full';

    protected string $view = 'filament.distributor.widgets.distributor-performance-overview';

    public static function canView(): bool
    {
        return DistributorContext::isDistributorOwner();
    }

    public function getPerformanceData(): array
    {
        $distributorId = (int) DistributorContext::id();
        $sevenDaysAgo = now()->subDays(6)->startOfDay();
        $monthStart = now()->startOfMonth();

        $weekOrders = Order::where('distributor_id', $distributorId)
            ->where('status', '!=', Order::STATUS_CANCELLED)
            ->where('created_at', '>=', $sevenDaysAgo)
            ->get(['created_at', 'total_amount']);

        $weekPayments = ShopPayment::where('distributor_id', $distributorId)
            ->where('status', ShopPayment::STATUS_APPROVED)
            ->whereDate('payment_date', '>=', $sevenDaysAgo->toDateString())
            ->get(['payment_date', 'amount']);

        $trend = [];
        for ($i = 6; $i >= 0; $i--) {
            $day = now()->subDays($i);
            $key = $day->format('Y-m-d');
            $trend[] = [
                'label' => $day->format('D d'),
                'orders' => round((float) $weekOrders->filter(fn ($o) => $o->created_at?->format('Y-m-d') === $key)->sum('total_amount'), 2),
                'collected' => round((float) $weekPayments->filter(fn ($p) => $p->payment_date?->format('Y-m-d') === $key)->sum('amount'), 2),
            ];
        }

        $monthGrnSpend = round((float) Grn::where('distributor_id', $distributorId)
            ->whereDate('received_date', '>=', $monthStart->toDateString())
            ->sum('total_amount'), 2);

        $monthCollected = round((float) ShopPayment::where('distributor_id', $distributorId)
            ->where('status', ShopPayment::STATUS_APPROVED)
            ->whereDate('payment_date', '>=', $monthStart->toDateString())
            ->sum('amount'), 2);

        $pendingOrdersCount = Order::where('distributor_id', $distributorId)
            ->where('status', Order::STATUS_PENDING)
            ->count();

        $topProducts = OrderItem::query()
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('orders.distributor_id', $distributorId)
            ->where('orders.status', '!=', Order::STATUS_CANCELLED)
            ->where('orders.created_at', '>=', now()->subDays(30)->startOfDay())
            ->select(
                'order_items.product_name',
                DB::raw('SUM(order_items.quantity) as total_qty'),
                DB::raw('SUM(order_items.line_total) as total_revenue')
            )
            ->groupBy('order_items.product_name')
            ->orderByDesc('total_revenue')
            ->limit(5)
            ->get();

        $lowStockItems = Product::where('distributor_id', $distributorId)
            ->whereColumn('stock_quantity', '<=', 'reorder_level')
            ->orderBy('stock_quantity')
            ->limit(5)
            ->get(['id', 'name', 'product_code', 'stock_quantity', 'reorder_level']);

        $topShops = Shop::where('distributor_id', $distributorId)
            ->withCount('orders')
            ->orderByDesc('credit_balance')
            ->orderByDesc('orders_count')
            ->limit(5)
            ->get();

        return [
            'trend' => $trend,
            'max_val' => max(1.0, (float) collect($trend)->flatMap(fn ($d) => [$d['orders'], $d['collected']])->max()),
            'month_grn_spend' => $monthGrnSpend,
            'month_collected' => $monthCollected,
            'pending_orders_count' => $pendingOrdersCount,
            'top_products' => $topProducts,
            'low_stock_items' => $lowStockItems,
            'top_shops' => $topShops,
            'urls' => [
                'new_order' => OrderResource::getUrl('create'),
                'direct_grn' => DirectGrn::getUrl(),
                'new_po' => PurchaseOrderResource::getUrl('create'),
                'shop_payments' => ShopPaymentResource::getUrl('index'),
                'supplier_payments' => SupplierPaymentResource::getUrl('index'),
                'stock' => StockResource::getUrl('index'),
                'shops' => ShopResource::getUrl('index'),
                'reports' => Reports::getUrl(),
            ],
        ];
    }
}
