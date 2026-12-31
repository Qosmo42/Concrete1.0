<?php

namespace App\Filament\Distributor\Widgets;

use App\Filament\Distributor\Pages\Reports;
use App\Filament\Distributor\Resources\OrderResource;
use App\Filament\Distributor\Resources\ShopPaymentResource;
use App\Filament\Distributor\Resources\StockResource;
use App\Filament\Distributor\Resources\SupplierPaymentResource;
use App\Models\Grn;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Shop;
use App\Models\ShopPayment;
use App\Models\StockBatch;
use App\Support\DistributorContext;
use Filament\Widgets\StatsOverviewWidget;
use Filament\Widgets\StatsOverviewWidget\Stat;
use Illuminate\Support\Facades\DB;

class DistributorStatsOverview extends StatsOverviewWidget
{
    protected static ?int $sort = 1;

    protected function getStats(): array
    {
        if (DistributorContext::isSalesRep()) {
            $repId = DistributorContext::currentSalesRep()?->id ?? 0;

            $outForDelivery = Order::forCurrentDistributor()
                ->where('sales_rep_id', $repId)
                ->where('status', Order::STATUS_OUT_FOR_DELIVERY)
                ->count();

            $deliveredCount = Order::forCurrentDistributor()
                ->where('sales_rep_id', $repId)
                ->where('status', Order::STATUS_DELIVERED)
                ->count();

            $pendingPayments = ShopPayment::forCurrentDistributor()
                ->where('status', ShopPayment::STATUS_PENDING)
                ->count();

            $lowStock = Product::forCurrentDistributor()
                ->whereColumn('stock_quantity', '<=', 'reorder_level')
                ->count();

            return [
                Stat::make('Out for Delivery', (string) $outForDelivery)
                    ->description('Assigned orders awaiting OTP')
                    ->descriptionIcon('heroicon-m-truck')
                    ->color($outForDelivery > 0 ? 'warning' : 'success')
                    ->url(OrderResource::getUrl('index')),

                Stat::make('Delivered Orders', (string) $deliveredCount)
                    ->description('Completed deliveries by you')
                    ->descriptionIcon('heroicon-m-check-badge')
                    ->color('success')
                    ->url(OrderResource::getUrl('index')),

                Stat::make('Pending Payments', (string) $pendingPayments)
                    ->description('Awaiting verification & approval')
                    ->descriptionIcon('heroicon-m-banknotes')
                    ->color($pendingPayments > 0 ? 'warning' : 'info')
                    ->url(ShopPaymentResource::getUrl('index')),

                Stat::make('Low Stock Items', (string) $lowStock)
                    ->description('Check warehouse stock levels')
                    ->descriptionIcon('heroicon-m-archive-box')
                    ->color($lowStock > 0 ? 'danger' : 'success')
                    ->url(StockResource::getUrl('index')),
            ];
        }

        $distributorId = (int) DistributorContext::id();
        $monthStart = now()->startOfMonth();

        $newOrders = Order::where('distributor_id', $distributorId)->where('status', Order::STATUS_PENDING)->count();
        $monthRevenue = (float) Order::where('distributor_id', $distributorId)
            ->where('status', '!=', Order::STATUS_CANCELLED)
            ->where('created_at', '>=', $monthStart)
            ->sum('total_amount');
        $todayRevenue = (float) Order::where('distributor_id', $distributorId)
            ->where('status', '!=', Order::STATUS_CANCELLED)
            ->whereDate('created_at', today())
            ->sum('total_amount');

        // Estimate Month Gross Profit from weighted average GRN batch cost
        $avgCosts = StockBatch::where('distributor_id', $distributorId)
            ->select(
                'product_id',
                DB::raw('CASE WHEN SUM(received_quantity) > 0 THEN SUM(unit_cost * received_quantity) / SUM(received_quantity) ELSE 0 END as avg_cost')
            )
            ->groupBy('product_id')
            ->pluck('avg_cost', 'product_id');

        $monthItems = OrderItem::query()
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('orders.distributor_id', $distributorId)
            ->where('orders.status', '!=', Order::STATUS_CANCELLED)
            ->where('orders.created_at', '>=', $monthStart)
            ->get(['order_items.product_id', 'order_items.quantity']);

        $monthCogs = 0.0;
        foreach ($monthItems as $it) {
            $monthCogs += (float) $it->quantity * (float) ($avgCosts[$it->product_id] ?? 0.0);
        }
        $monthProfit = round($monthRevenue - $monthCogs, 2);
        $marginPct = $monthRevenue > 0 ? round(($monthProfit / $monthRevenue) * 100, 1) : 0.0;

        $lowStock = Product::where('distributor_id', $distributorId)
            ->whereColumn('stock_quantity', '<=', 'reorder_level')
            ->count();
        $stockValue = (float) StockBatch::where('distributor_id', $distributorId)
            ->selectRaw('COALESCE(SUM(unit_cost * remaining_quantity), 0) as total')
            ->value('total');

        $outstandingCredit = (float) Shop::where('distributor_id', $distributorId)->sum('credit_balance');
        $supplierPayable = (float) Grn::where('distributor_id', $distributorId)
            ->where('payment_status', '!=', Grn::PAYMENT_PAID)
            ->selectRaw('COALESCE(SUM(CASE WHEN total_amount > paid_amount THEN total_amount - paid_amount ELSE 0 END), 0) as total')
            ->value('total');
        $pendingSlips = ShopPayment::where('distributor_id', $distributorId)->where('status', ShopPayment::STATUS_PENDING)->count();

        return [
            Stat::make('Month Wholesale Sales', 'LKR ' . number_format($monthRevenue, 2))
                ->description('Today: LKR ' . number_format($todayRevenue, 2) . ($newOrders > 0 ? " • {$newOrders} new order(s)" : ''))
                ->descriptionIcon('heroicon-m-shopping-bag')
                ->color($newOrders > 0 ? 'warning' : 'primary')
                ->url(OrderResource::getUrl('index')),

            Stat::make('Month Est. Gross Profit', 'LKR ' . number_format($monthProfit, 2))
                ->description("Margin: {$marginPct}% (based on GRN batch cost)")
                ->descriptionIcon('heroicon-m-arrow-trending-up')
                ->color($monthProfit >= 0 ? 'success' : 'danger')
                ->url(Reports::getUrl()),

            Stat::make('Warehouse Stock Value', 'LKR ' . number_format($stockValue, 2))
                ->description($lowStock > 0 ? "{$lowStock} product(s) at/below reorder level" : 'All stock levels healthy')
                ->descriptionIcon('heroicon-m-archive-box')
                ->color($lowStock > 0 ? 'danger' : 'success')
                ->url(StockResource::getUrl('index')),

            Stat::make('Shop Credit Receivable', 'LKR ' . number_format($outstandingCredit, 2))
                ->description('Supplier Payable: LKR ' . number_format($supplierPayable, 2) . ($pendingSlips > 0 ? " • {$pendingSlips} slip(s)" : ''))
                ->descriptionIcon('heroicon-m-banknotes')
                ->color($outstandingCredit > 0 || $supplierPayable > 0 ? 'warning' : 'info')
                ->url($pendingSlips > 0 ? ShopPaymentResource::getUrl('index') : SupplierPaymentResource::getUrl('index')),
        ];
    }
}
