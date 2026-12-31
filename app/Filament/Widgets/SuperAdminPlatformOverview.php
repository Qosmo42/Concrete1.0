<?php

namespace App\Filament\Widgets;

use App\Filament\Pages\DistributorAnalytics;
use App\Filament\Pages\ShopAnalytics;
use App\Filament\Resources\AdminOrderResource;
use App\Filament\Resources\OnboardingSubmissionResource;
use App\Models\Distributor;
use App\Models\Grn;
use App\Models\OnboardingSubmission;
use App\Models\Order;
use App\Models\Shop;
use App\Models\ShopSale;
use App\Models\User;
use Filament\Widgets\Widget;

class SuperAdminPlatformOverview extends Widget
{
    protected static bool $isLazy = false;

    protected static ?int $sort = 2;

    protected int | string | array $columnSpan = 'full';

    protected string $view = 'filament.widgets.super-admin-platform-overview';

    public function getOverviewData(): array
    {
        $sevenDaysAgo = now()->subDays(6)->startOfDay();
        $monthStart = now()->startOfMonth();

        $weekOrders = Order::where('status', '!=', Order::STATUS_CANCELLED)
            ->where('created_at', '>=', $sevenDaysAgo)
            ->get(['created_at', 'total_amount']);

        $weekPos = ShopSale::where('status', ShopSale::STATUS_COMPLETED)
            ->where('sold_at', '>=', $sevenDaysAgo)
            ->get(['sold_at', 'total_amount']);

        $trend = [];
        for ($i = 6; $i >= 0; $i--) {
            $day = now()->subDays($i);
            $key = $day->format('Y-m-d');
            $trend[] = [
                'label' => $day->format('D d'),
                'wholesale' => round((float) $weekOrders->filter(fn ($o) => $o->created_at?->format('Y-m-d') === $key)->sum('total_amount'), 2),
                'pos' => round((float) $weekPos->filter(fn ($s) => $s->sold_at?->format('Y-m-d') === $key)->sum('total_amount'), 2),
            ];
        }

        $monthWholesale = round((float) Order::where('status', '!=', Order::STATUS_CANCELLED)
            ->where('created_at', '>=', $monthStart)
            ->sum('total_amount'), 2);

        $monthPos = round((float) ShopSale::where('status', ShopSale::STATUS_COMPLETED)
            ->where('sold_at', '>=', $monthStart)
            ->sum('total_amount'), 2);

        $monthGrn = round((float) Grn::whereDate('received_date', '>=', $monthStart->toDateString())
            ->sum('total_amount'), 2);

        // Top 5 Distributors by wholesale volume
        $topDistributors = Distributor::withCount(['shops', 'orders'])
            ->get()
            ->map(function (Distributor $d): array {
                $rev = (float) Order::where('distributor_id', $d->id)
                    ->where('status', '!=', Order::STATUS_CANCELLED)
                    ->sum('total_amount');

                return [
                    'id' => $d->id,
                    'name' => $d->business_name,
                    'plan' => $d->subscription_plan,
                    'shops_count' => (int) $d->shops_count,
                    'orders_count' => (int) $d->orders_count,
                    'revenue' => round($rev, 2),
                    'analytics_url' => DistributorAnalytics::getUrl(['distributor_id' => $d->id]),
                ];
            })
            ->sortByDesc('revenue')
            ->take(5)
            ->values();

        // Top 5 Retail Shops by POS revenue
        $topShops = User::where('role', User::ROLE_SHOP_OWNER)
            ->with('shops')
            ->get()
            ->map(function (User $u): array {
                $primary = $u->shops->first();
                $posRev = (float) ShopSale::where('user_id', $u->id)
                    ->where('status', ShopSale::STATUS_COMPLETED)
                    ->sum('total_amount');
                $posProf = (float) ShopSale::where('user_id', $u->id)
                    ->where('status', ShopSale::STATUS_COMPLETED)
                    ->sum('profit_total');

                return [
                    'user_id' => $u->id,
                    'shop_name' => $primary?->shop_name ?? $u->name,
                    'owner_name' => $u->name,
                    'distributors_count' => $u->shops->pluck('distributor_id')->unique()->count(),
                    'pos_revenue' => round($posRev, 2),
                    'pos_profit' => round($posProf, 2),
                    'analytics_url' => ShopAnalytics::getUrl(['shop_user_id' => $u->id]),
                ];
            })
            ->sortByDesc('pos_revenue')
            ->take(5)
            ->values();

        return [
            'trend' => $trend,
            'max_val' => max(1.0, (float) collect($trend)->flatMap(fn ($d) => [$d['wholesale'], $d['pos']])->max()),
            'month_wholesale' => $monthWholesale,
            'month_pos' => $monthPos,
            'month_grn' => $monthGrn,
            'pending_submissions' => OnboardingSubmission::where('status', OnboardingSubmission::STATUS_PENDING)->count(),
            'top_distributors' => $topDistributors,
            'top_shops' => $topShops,
            'urls' => [
                'dist_analytics' => DistributorAnalytics::getUrl(),
                'shop_analytics' => ShopAnalytics::getUrl(),
                'submissions' => OnboardingSubmissionResource::getUrl('index'),
                'orders' => AdminOrderResource::getUrl('index'),
            ],
        ];
    }
}
