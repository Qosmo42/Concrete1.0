<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Distributor;
use App\Models\Grn;
use App\Models\OnboardingSubmission;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Shop;
use App\Models\ShopExpense;
use App\Models\ShopPayment;
use App\Models\ShopSale;
use App\Models\StockBatch;
use App\Models\SupplierPayment;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SuperAdminApiController extends Controller
{
    private function ensureSuperAdmin(Request $request): User
    {
        /** @var User|null $user */
        $user = $request->user();
        abort_unless($user && $user->isSuperAdmin(), 403, 'Super Admin privileges required.');

        return $user;
    }

    public function overview(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        return response()->json([
            'ok' => true,
            'summary' => [
                'platform_wholesale_volume' => round((float) Order::where('status', '!=', Order::STATUS_CANCELLED)->sum('total_amount'), 2),
                'platform_retail_pos_volume' => round((float) ShopSale::where('status', ShopSale::STATUS_COMPLETED)->sum('total_amount'), 2),
                'active_distributors' => Distributor::where('status', Distributor::STATUS_ACTIVE)->count(),
                'total_distributors' => Distributor::count(),
                'registered_shops' => User::where('role', User::ROLE_SHOP_OWNER)->count(),
                'pending_onboarding_submissions' => OnboardingSubmission::where('status', OnboardingSubmission::STATUS_PENDING)->count(),
                'total_orders' => Order::count(),
                'total_grns' => Grn::count(),
            ],
        ]);
    }

    public function submissions(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $status = $request->query('status');

        $submissions = OnboardingSubmission::query()
            ->when(filled($status), fn ($q) => $q->where('status', $status))
            ->latest()
            ->limit(100)
            ->get()
            ->map(fn (OnboardingSubmission $s) => [
                'id' => $s->id,
                'reference_id' => $s->reference_id,
                'business_name' => $s->business_name,
                'owner_name' => $s->owner_name,
                'personal_contact' => $s->personal_contact,
                'business_email' => $s->business_email,
                'industry' => $s->resolved_industry,
                'selected_plan' => $s->selected_plan,
                'status' => $s->status,
                'created_at' => $s->created_at?->toIso8601String(),
            ])
            ->values();

        return response()->json([
            'ok' => true,
            'submissions' => $submissions,
        ]);
    }

    public function distributors(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $distributors = Distributor::withCount(['shops', 'products', 'orders'])
            ->when(filled($request->query('status')), fn ($q) => $q->where('status', $request->query('status')))
            ->when(filled($request->query('plan')), fn ($q) => $q->where('subscription_plan', $request->query('plan')))
            ->orderBy('business_name')
            ->get()
            ->map(fn (Distributor $d) => [
                'id' => $d->id,
                'distributor_code' => $d->distributor_code,
                'business_name' => $d->business_name,
                'owner_name' => $d->owner_name,
                'business_email' => $d->business_email,
                'industry' => $d->resolved_industry,
                'subscription_plan' => $d->subscription_plan,
                'subscription_status' => $d->subscription_status,
                'status' => $d->status,
                'shops_count' => (int) $d->shops_count,
                'products_count' => (int) $d->products_count,
                'orders_count' => (int) $d->orders_count,
            ])
            ->values();

        return response()->json([
            'ok' => true,
            'distributors' => $distributors,
        ]);
    }

    public function shops(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $shops = Shop::with('distributor')
            ->when(filled($request->query('distributor_id')), fn ($q) => $q->where('distributor_id', (int) $request->query('distributor_id')))
            ->latest()
            ->limit(150)
            ->get()
            ->map(fn (Shop $s) => [
                'id' => $s->id,
                'shop_user_id' => $s->user_id,
                'shop_name' => $s->shop_name,
                'owner_name' => $s->owner_name,
                'contact_no' => $s->contact_no,
                'email' => $s->email,
                'location' => $s->location,
                'distributor_id' => $s->distributor_id,
                'distributor_name' => $s->distributor?->business_name,
                'credit_limit' => (float) $s->credit_limit,
                'credit_balance' => (float) $s->credit_balance,
                'status' => $s->status,
            ])
            ->values();

        return response()->json([
            'ok' => true,
            'shops' => $shops,
        ]);
    }

    public function orders(Request $request): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $orders = Order::with(['distributor', 'shop'])
            ->when(filled($request->query('distributor_id')), fn ($q) => $q->where('distributor_id', (int) $request->query('distributor_id')))
            ->when(filled($request->query('status')), fn ($q) => $q->where('status', $request->query('status')))
            ->latest()
            ->limit(150)
            ->get()
            ->map(fn (Order $o) => [
                'id' => $o->id,
                'order_number' => $o->order_number,
                'distributor_id' => $o->distributor_id,
                'distributor_name' => $o->distributor?->business_name,
                'shop_id' => $o->shop_id,
                'shop_name' => $o->shop?->shop_name,
                'payment_method' => $o->payment_method,
                'payment_status' => $o->payment_status,
                'status' => $o->status,
                'total_amount' => (float) $o->total_amount,
                'created_at' => $o->created_at?->toIso8601String(),
            ])
            ->values();

        return response()->json([
            'ok' => true,
            'orders' => $orders,
        ]);
    }

    public function distributorAnalytics(Request $request, Distributor $distributor): JsonResponse
    {
        $this->ensureSuperAdmin($request);

        $sales = round((float) Order::where('distributor_id', $distributor->id)
            ->where('status', '!=', Order::STATUS_CANCELLED)
            ->sum('total_amount'), 2);

        $grnSpend = round((float) Grn::where('distributor_id', $distributor->id)->sum('total_amount'), 2);
        $collections = round((float) ShopPayment::where('distributor_id', $distributor->id)
            ->where('status', ShopPayment::STATUS_APPROVED)
            ->sum('amount'), 2);
        $supplierPaid = round((float) SupplierPayment::where('distributor_id', $distributor->id)->sum('amount'), 2);

        $avgCostByProduct = StockBatch::where('distributor_id', $distributor->id)
            ->selectRaw('product_id, CASE WHEN SUM(received_quantity) > 0 THEN SUM(received_quantity * unit_cost) / SUM(received_quantity) ELSE 0 END as avg_cost')
            ->groupBy('product_id')
            ->pluck('avg_cost', 'product_id');

        $orderItems = OrderItem::join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('orders.distributor_id', $distributor->id)
            ->where('orders.status', '!=', Order::STATUS_CANCELLED)
            ->get(['order_items.product_id', 'order_items.quantity']);

        $cogs = round((float) $orderItems->sum(
            fn ($item) => (float) $item->quantity * (float) ($avgCostByProduct[$item->product_id] ?? 0)
        ), 2);
        $grossProfit = round($sales - $cogs, 2);
        $marginPct = $sales > 0 ? round(($grossProfit / $sales) * 100, 1) : 0.0;

        return response()->json([
            'ok' => true,
            'distributor' => [
                'id' => $distributor->id,
                'business_name' => $distributor->business_name,
                'subscription_plan' => $distributor->subscription_plan,
            ],
            'profit_and_loss' => [
                'wholesale_sales_revenue' => $sales,
                'estimated_cogs' => $cogs,
                'gross_profit' => $grossProfit,
                'gross_margin_pct' => $marginPct,
                'grn_purchases_total' => $grnSpend,
                'shop_collections' => $collections,
                'supplier_payments' => $supplierPaid,
                'net_cash_flow' => round($collections - $supplierPaid, 2),
            ],
        ]);
    }

    public function shopAnalytics(Request $request, User $shopUser): JsonResponse
    {
        $this->ensureSuperAdmin($request);
        abort_unless($shopUser->isShopOwner(), 404, 'Shop owner account not found.');

        $posSales = ShopSale::where('user_id', $shopUser->id)
            ->where('status', ShopSale::STATUS_COMPLETED)
            ->get(['total_amount', 'cost_total', 'profit_total']);

        $revenue = round((float) $posSales->sum('total_amount'), 2);
        $cogs = round((float) $posSales->sum('cost_total'), 2);
        $grossProfit = round((float) $posSales->sum('profit_total'), 2);
        $expenses = round((float) ShopExpense::where('user_id', $shopUser->id)->sum('amount'), 2);
        $netProfit = round($grossProfit - $expenses, 2);
        $netMarginPct = $revenue > 0 ? round(($netProfit / $revenue) * 100, 1) : 0.0;

        return response()->json([
            'ok' => true,
            'shop_owner' => [
                'id' => $shopUser->id,
                'name' => $shopUser->name,
                'email' => $shopUser->email,
            ],
            'profit_and_loss' => [
                'pos_sales_revenue' => $revenue,
                'fifo_cogs' => $cogs,
                'gross_profit' => $grossProfit,
                'operating_expenses' => $expenses,
                'net_profit' => $netProfit,
                'net_margin_pct' => $netMarginPct,
            ],
        ]);
    }
}
