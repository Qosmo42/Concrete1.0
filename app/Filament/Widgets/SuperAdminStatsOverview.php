<?php

namespace App\Filament\Widgets;

use App\Filament\Pages\ShopAnalytics;
use App\Filament\Resources\AdminOrderResource;
use App\Filament\Resources\AdminShopResource;
use App\Filament\Resources\DistributorResource;
use App\Models\Distributor;
use App\Models\OnboardingSubmission;
use App\Models\Order;
use App\Models\Shop;
use App\Models\ShopSale;
use Filament\Widgets\StatsOverviewWidget;
use Filament\Widgets\StatsOverviewWidget\Stat;

class SuperAdminStatsOverview extends StatsOverviewWidget
{
    protected static ?int $sort = 1;

    protected function getStats(): array
    {
        $pendingSubmissions = OnboardingSubmission::where('status', OnboardingSubmission::STATUS_PENDING)->count();
        $activeDistributors = Distributor::where('status', Distributor::STATUS_ACTIVE)->count();
        $totalDistributors = Distributor::count();
        $totalShops = Shop::count();
        $approvedShops = Shop::where('status', Shop::STATUS_APPROVED)->count();
        $totalOrders = Order::where('status', '!=', Order::STATUS_CANCELLED)->count();
        $platformGmv = (float) Order::where('status', '!=', Order::STATUS_CANCELLED)->sum('total_amount');

        $posRevenue = (float) ShopSale::where('status', ShopSale::STATUS_COMPLETED)->sum('total_amount');
        $posProfit = (float) ShopSale::where('status', ShopSale::STATUS_COMPLETED)->sum('profit_total');
        $posBills = ShopSale::where('status', ShopSale::STATUS_COMPLETED)->count();

        return [
            Stat::make('Platform Wholesale Volume', 'LKR ' . number_format($platformGmv, 2))
                ->description("{$totalOrders} total wholesale orders")
                ->descriptionIcon('heroicon-m-shopping-bag')
                ->color('primary')
                ->url(AdminOrderResource::getUrl('index')),

            Stat::make('Retail POS Volume', 'LKR ' . number_format($posRevenue, 2))
                ->description("{$posBills} bills • Gross Profit: LKR " . number_format($posProfit, 2))
                ->descriptionIcon('heroicon-m-banknotes')
                ->color('success')
                ->url(ShopAnalytics::getUrl()),

            Stat::make('Active Distributors', "{$activeDistributors} / {$totalDistributors}")
                ->description($pendingSubmissions > 0 ? "{$pendingSubmissions} onboarding request(s) pending" : 'All onboarding up to date')
                ->descriptionIcon('heroicon-m-check-badge')
                ->color($pendingSubmissions > 0 ? 'warning' : 'success')
                ->url(DistributorResource::getUrl('index')),

            Stat::make('Registered Shops', (string) $totalShops)
                ->description("{$approvedShops} approved retail accounts")
                ->descriptionIcon('heroicon-m-building-storefront')
                ->color('info')
                ->url(AdminShopResource::getUrl('index')),
        ];
    }
}
