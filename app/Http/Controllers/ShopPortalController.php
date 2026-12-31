<?php

namespace App\Http\Controllers;

use App\Models\Brand;
use App\Models\Distributor;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\ProductCategory;
use App\Models\Shop;
use App\Models\ShopExpense;
use App\Models\ShopPayment;
use App\Models\ShopProduct;
use App\Models\ShopReturn;
use App\Models\ShopSale;
use App\Models\ShopSaleItem;
use App\Models\ShopStockBatch;
use App\Models\ShopStockMovement;
use App\Models\User;
use App\Services\InventoryService;
use App\Services\ShopInventoryService;
use App\Support\Bee2BixConstants;
use App\Support\QrCodeSvg;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\View\View;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ShopPortalController extends Controller
{
    private function ensureShopOwner(Request $request): User
    {
        /** @var User|null $user */
        $user = $request->user();
        abort_unless($user && $user->isShopOwner(), 403, 'Only shop owner accounts can access this portal.');

        return $user;
    }

    /**
     * @return Collection<int, Shop>
     */
    private function getUserShops(User $user): Collection
    {
        return Shop::query()
            ->with('distributor')
            ->where(function ($query) use ($user): void {
                $query->where('user_id', $user->id)
                    ->orWhere('email', strtolower($user->email));
            })
            ->whereHas('distributor', fn ($q) => $q->where('status', Distributor::STATUS_ACTIVE))
            ->orderByRaw("CASE WHEN status = 'approved' THEN 0 WHEN status = 'pending' THEN 1 ELSE 2 END")
            ->orderBy('created_at', 'desc')
            ->get();
    }

    private function publicUrl(?string $path): ?string
    {
        return \App\Support\MediaStorage::url($path);
    }

    private function formatDistributorCard(Shop $shop): array
    {
        $distributor = $shop->distributor;

        return [
            'shop_id' => $shop->id,
            'distributor_id' => $distributor->id,
            'distributor_code' => $distributor->distributor_code,
            'business_name' => $distributor->business_name,
            'business_logo' => $this->publicUrl($distributor->business_logo),
            'industry' => $distributor->resolved_industry,
            'business_contact' => $distributor->business_contact,
            'business_email' => $distributor->business_email,
            'location_address' => $distributor->location_address,
            'shop_name' => $shop->shop_name,
            'shop_status' => $shop->status,
            'credit_limit' => (float) $shop->credit_limit,
            'credit_balance' => (float) $shop->credit_balance,
            'available_credit' => $shop->available_credit,
            'products_count' => Product::where('distributor_id', $distributor->id)
                ->where('is_active', true)
                ->count(),
            'in_stock_count' => Product::where('distributor_id', $distributor->id)
                ->where('is_active', true)
                ->where('stock_quantity', '>', 0)
                ->count(),
        ];
    }

    private function formatOrder(Order $order): array
    {
        return [
            'id' => $order->id,
            'order_number' => $order->order_number,
            'invoice_number' => $order->invoice_number,
            'invoice_url' => filled($order->invoice_number)
                ? route('shop.orders.invoice', ['order' => $order->id])
                : null,
            'distributor_id' => $order->distributor_id,
            'distributor_name' => $order->distributor?->business_name ?? 'Distributor',
            'distributor_logo' => $this->publicUrl($order->distributor?->business_logo),
            'distributor_industry' => $order->distributor?->resolved_industry,
            'distributor_address' => $order->distributor?->location_address,
            'distributor_contact' => $order->distributor?->business_contact,
            'distributor_email' => $order->distributor?->business_email,
            'shop_id' => $order->shop_id,
            'payment_method' => $order->payment_method,
            'payment_status' => $order->payment_status,
            'status' => $order->status,
            'subtotal' => (float) $order->subtotal,
            'discount_total' => (float) $order->discount_total,
            'total_amount' => (float) $order->total_amount,
            'delivery_otp' => $order->delivery_otp,
            'delivery_qr_payload' => ($order->status === Order::STATUS_OUT_FOR_DELIVERY && filled($order->delivery_otp))
                ? "BEE2BIX-DELIVERY|{$order->order_number}|{$order->delivery_otp}"
                : null,
            'delivery_qr_svg' => ($order->status === Order::STATUS_OUT_FOR_DELIVERY && filled($order->delivery_otp))
                ? QrCodeSvg::toSvg("BEE2BIX-DELIVERY|{$order->order_number}|{$order->delivery_otp}", 96)
                : null,
            'sales_rep_name' => $order->salesRep?->name,
            'sales_rep_phone' => $order->salesRep?->phone,
            'notes' => $order->notes,
            'created_at' => $order->created_at?->toIso8601String(),
            'created_at_human' => $order->created_at?->format('M d, Y h:i A'),
            'accepted_at' => $order->accepted_at?->format('M d, Y h:i A'),
            'ready_at' => $order->ready_at?->format('M d, Y h:i A'),
            'dispatched_at' => $order->dispatched_at?->format('M d, Y h:i A'),
            'delivered_at' => $order->delivered_at?->format('M d, Y h:i A'),
            'items' => $order->items->map(fn (OrderItem $item) => [
                'id' => $item->id,
                'product_id' => $item->product_id,
                'product_name' => $item->product_name,
                'unit_price' => (float) $item->unit_price,
                'discount_percentage' => (float) $item->discount_percentage,
                'quantity' => (float) $item->quantity,
                'line_total' => (float) $item->line_total,
            ])->values()->all(),
        ];
    }

    public function overview(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        $shops = $this->getUserShops($user);
        $shopIds = $shops->pluck('id')->all();

        $orders = Order::query()
            ->with(['distributor', 'salesRep', 'items'])
            ->whereIn('shop_id', $shopIds)
            ->latest()
            ->get();

        $activeStatuses = [
            Order::STATUS_PENDING,
            Order::STATUS_ACCEPTED,
            Order::STATUS_READY,
            Order::STATUS_OUT_FOR_DELIVERY,
        ];

        $outForDelivery = $orders->where('status', Order::STATUS_OUT_FOR_DELIVERY)->values();

        $pendingPaymentsCount = ShopPayment::whereIn('shop_id', $shopIds)
            ->where('status', ShopPayment::STATUS_PENDING)
            ->count();

        app(ShopInventoryService::class)->backfillDeliveredOrdersForUser($user);

        $approvedDistributorIds = $shops
            ->where('status', Shop::STATUS_APPROVED)
            ->pluck('distributor_id')
            ->all();

        $shopProducts = ShopProduct::where('user_id', $user->id)
            ->with(['links.distributor', 'links.distributorProduct'])
            ->get();

        $lowStockCount = $shopProducts->filter(
            fn (ShopProduct $sp): bool => (float) $sp->stock_quantity <= (float) $sp->low_stock_alert
        )->count();
        $outOfStockCount = $shopProducts->filter(
            fn (ShopProduct $sp): bool => (float) $sp->stock_quantity <= 0
        )->count();

        $stockValueCost = round((float) ShopStockBatch::where('user_id', $user->id)
            ->where('remaining_quantity', '>', 0)
            ->selectRaw('COALESCE(SUM(remaining_quantity * unit_cost), 0) as total')
            ->value('total'), 2);

        // POS & Accounts Metrics (Today + This Month + 7-Day Trend)
        $todaySales = ShopSale::where('user_id', $user->id)
            ->where('status', ShopSale::STATUS_COMPLETED)
            ->whereDate('sold_at', today())
            ->get();

        $todayPosRevenue = round((float) $todaySales->sum('total_amount'), 2);
        $todayPosProfit = round((float) $todaySales->sum('profit_total'), 2);
        $todayPosBills = $todaySales->count();
        $todayCashSales = round((float) $todaySales->where('payment_method', ShopSale::METHOD_CASH)->sum('total_amount'), 2);
        $todayNonCashSales = round($todayPosRevenue - $todayCashSales, 2);

        $todayExpenses = round((float) ShopExpense::where('user_id', $user->id)
            ->whereDate('expense_date', today())
            ->sum('amount'), 2);
        $todayNetProfit = round($todayPosProfit - $todayExpenses, 2);

        $monthStart = now()->startOfMonth();
        $monthSales = ShopSale::where('user_id', $user->id)
            ->where('status', ShopSale::STATUS_COMPLETED)
            ->where('sold_at', '>=', $monthStart)
            ->get();
        $monthPosRevenue = round((float) $monthSales->sum('total_amount'), 2);
        $monthPosProfit = round((float) $monthSales->sum('profit_total'), 2);
        $monthExpenses = round((float) ShopExpense::where('user_id', $user->id)
            ->whereDate('expense_date', '>=', $monthStart->toDateString())
            ->sum('amount'), 2);
        $monthNetProfit = round($monthPosProfit - $monthExpenses, 2);

        // 7-day POS trend
        $sevenDaysAgo = now()->subDays(6)->startOfDay();
        $weekSales = ShopSale::where('user_id', $user->id)
            ->where('status', ShopSale::STATUS_COMPLETED)
            ->where('sold_at', '>=', $sevenDaysAgo)
            ->get();

        $pos7DayTrend = [];
        for ($i = 6; $i >= 0; $i--) {
            $day = now()->subDays($i);
            $dayKey = $day->format('Y-m-d');
            $daySales = $weekSales->filter(fn (ShopSale $s) => $s->sold_at?->format('Y-m-d') === $dayKey);
            $pos7DayTrend[] = [
                'date' => $dayKey,
                'label' => $day->format('D d'),
                'revenue' => round((float) $daySales->sum('total_amount'), 2),
                'profit' => round((float) $daySales->sum('profit_total'), 2),
                'bills' => $daySales->count(),
            ];
        }

        // Top 5 POS selling products (last 30 days)
        $topSellingProducts = ShopSaleItem::query()
            ->join('shop_sales', 'shop_sales.id', '=', 'shop_sale_items.shop_sale_id')
            ->where('shop_sales.user_id', $user->id)
            ->where('shop_sales.status', ShopSale::STATUS_COMPLETED)
            ->where('shop_sales.sold_at', '>=', now()->subDays(30)->startOfDay())
            ->select(
                'shop_sale_items.product_name',
                'shop_sale_items.product_code',
                DB::raw('SUM(shop_sale_items.quantity) as qty_sold'),
                DB::raw('SUM(shop_sale_items.line_total) as revenue'),
                DB::raw('SUM(shop_sale_items.line_profit) as profit')
            )
            ->groupBy('shop_sale_items.product_name', 'shop_sale_items.product_code')
            ->orderByDesc('revenue')
            ->limit(5)
            ->get()
            ->map(fn ($row) => [
                'product_name' => $row->product_name,
                'product_code' => $row->product_code,
                'qty_sold' => round((float) $row->qty_sold, 2),
                'revenue' => round((float) $row->revenue, 2),
                'profit' => round((float) $row->profit, 2),
            ])
            ->values()
            ->all();

        // Recent 5 POS bills
        $recentPosSales = ShopSale::where('user_id', $user->id)
            ->withCount('items')
            ->latest('sold_at')
            ->latest('id')
            ->limit(5)
            ->get()
            ->map(fn (ShopSale $s) => [
                'id' => $s->id,
                'bill_number' => $s->bill_number,
                'customer_name' => $s->customer_name,
                'payment_method' => $s->payment_method,
                'total_amount' => (float) $s->total_amount,
                'profit_total' => (float) $s->profit_total,
                'items_count' => (int) $s->items_count,
                'status' => $s->status,
                'sold_at_human' => $s->sold_at?->format('M d, h:i A'),
                'receipt_url' => route('shop.pos.receipt', ['sale' => $s->id]),
            ])
            ->values()
            ->all();

        // Shelf stock watchlist (low stock first, then lowest remaining qty)
        $stockWatchlist = $shopProducts
            ->sortBy([
                fn (ShopProduct $a, ShopProduct $b) => ((float) $a->stock_quantity <= (float) $a->low_stock_alert ? 0 : 1)
                    <=> ((float) $b->stock_quantity <= (float) $b->low_stock_alert ? 0 : 1),
                fn (ShopProduct $a, ShopProduct $b) => (float) $a->stock_quantity <=> (float) $b->stock_quantity,
            ])
            ->take(6)
            ->map(function (ShopProduct $sp) use ($approvedDistributorIds): array {
                $bestLink = $sp->links
                    ->filter(fn ($l) => $l->distributor !== null && in_array($l->distributor_id, $approvedDistributorIds, true))
                    ->sortBy(fn ($l) => ($l->distributorProduct && $l->distributorProduct->net_wholesale_price > 0)
                        ? $l->distributorProduct->net_wholesale_price
                        : PHP_FLOAT_MAX)
                    ->first();

                return [
                    'id' => $sp->id,
                    'name' => $sp->name,
                    'product_code' => $sp->product_code,
                    'stock_quantity' => (float) $sp->stock_quantity,
                    'stock_breakdown' => $sp->formatStockBreakdown(),
                    'low_stock_alert' => (float) $sp->low_stock_alert,
                    'is_low_stock' => (float) $sp->stock_quantity <= (float) $sp->low_stock_alert,
                    'retail_price' => (float) $sp->retail_price,
                    'last_buying_cost' => (float) $sp->last_buying_cost,
                    'image' => $this->publicUrl($sp->image),
                    'best_distributor' => $bestLink ? [
                        'distributor_id' => $bestLink->distributor_id,
                        'distributor_name' => $bestLink->distributor->business_name,
                        'product_name' => $bestLink->distributorProduct?->name ?? $sp->name,
                        'wholesale_price' => $bestLink->distributorProduct ? $bestLink->distributorProduct->net_wholesale_price : 0.0,
                    ] : null,
                ];
            })
            ->values()
            ->all();

        return response()->json([
            'ok' => true,
            'summary' => [
                'connected_distributors' => $shops->count(),
                'approved_distributors' => $shops->where('status', Shop::STATUS_APPROVED)->count(),
                'total_orders' => $orders->count(),
                'active_orders' => $orders->whereIn('status', $activeStatuses)->count(),
                'out_for_delivery_count' => $outForDelivery->count(),
                'total_credit_limit' => (float) $shops->sum('credit_limit'),
                'total_credit_used' => (float) $shops->sum('credit_balance'),
                'total_available_credit' => (float) $shops->sum(fn (Shop $s) => $s->available_credit),
                'pending_payments_count' => $pendingPaymentsCount,
                'shop_products_count' => $shopProducts->count(),
                'low_stock_count' => $lowStockCount,
                'out_of_stock_count' => $outOfStockCount,
                'total_shelf_units' => (float) $shopProducts->sum('stock_quantity'),
                'stock_value_cost' => $stockValueCost,
                'today_pos_revenue' => $todayPosRevenue,
                'today_pos_profit' => $todayPosProfit,
                'today_pos_bills' => $todayPosBills,
                'today_cash_sales' => $todayCashSales,
                'today_non_cash_sales' => $todayNonCashSales,
                'today_expenses' => $todayExpenses,
                'today_net_profit' => $todayNetProfit,
                'month_pos_revenue' => $monthPosRevenue,
                'month_pos_profit' => $monthPosProfit,
                'month_expenses' => $monthExpenses,
                'month_net_profit' => $monthNetProfit,
            ],
            'distributors' => $shops->map(fn (Shop $s) => $this->formatDistributorCard($s))->values()->all(),
            'deliveries_today' => $outForDelivery->map(fn (Order $o) => $this->formatOrder($o))->values()->all(),
            'recent_orders' => $orders->take(4)->map(fn (Order $o) => $this->formatOrder($o))->values()->all(),
            'pos_7day_trend' => $pos7DayTrend,
            'top_selling_products' => $topSellingProducts,
            'recent_pos_sales' => $recentPosSales,
            'stock_watchlist' => $stockWatchlist,
        ]);
    }

    public function catalog(Request $request, Distributor $distributor): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        $shop = $this->getUserShops($user)->firstWhere('distributor_id', $distributor->id);

        if (! $shop) {
            return response()->json([
                'ok' => false,
                'message' => 'Your shop is not connected to this distributor.',
            ], 403);
        }

        if ($shop->status !== Shop::STATUS_APPROVED) {
            return response()->json([
                'ok' => false,
                'message' => 'Your shop account with ' . $distributor->business_name . ' is currently ' . $shop->status . '.',
            ], 403);
        }

        $categories = ProductCategory::where('distributor_id', $distributor->id)
            ->where('is_active', true)
            ->orderBy('name')
            ->get(['id', 'name']);

        $brands = Brand::where('distributor_id', $distributor->id)
            ->where('is_active', true)
            ->orderBy('name')
            ->get()
            ->map(fn (Brand $b) => [
                'id' => $b->id,
                'name' => $b->name,
                'logo' => $this->publicUrl($b->logo),
            ]);

        $products = Product::where('distributor_id', $distributor->id)
            ->where('is_active', true)
            ->with(['category', 'brand', 'measurement'])
            ->orderBy('name')
            ->get()
            ->map(function (Product $p): array {
                $images = is_array($p->images)
                    ? array_values(array_filter(array_map(fn ($img) => $this->publicUrl($img), $p->images)))
                    : [];

                $packagingType = $p->selling_packaging_type ?: 'unit';
                $packagingLabel = Bee2BixConstants::PACKAGING_TYPES[$packagingType] ?? ucfirst($packagingType);
                $itemsPerPack = max(1.0, (float) ($p->items_per_pack ?: 1));

                return [
                    'id' => $p->id,
                    'name' => $p->name,
                    'barcode' => $p->barcode,
                    'product_code' => $p->product_code,
                    'category_id' => $p->product_category_id,
                    'category_name' => $p->category?->name ?? 'General',
                    'brand_id' => $p->brand_id,
                    'brand_name' => $p->brand?->name,
                    'size_with_dimension' => $p->size_with_dimension,
                    'description' => $p->description,
                    'images' => $images,
                    'primary_image' => $images[0] ?? null,
                    'wholesale_price' => (float) $p->wholesale_price,
                    'discount_percentage' => (float) $p->discount_percentage,
                    'net_wholesale_price' => $p->net_wholesale_price,
                    'selling_packaging_type' => $packagingType,
                    'packaging_label' => $packagingLabel,
                    'items_per_pack' => $itemsPerPack,
                    'pack_selling_price' => (float) $p->pack_selling_price,
                    'stock_quantity' => (float) $p->stock_quantity,
                ];
            });

        return response()->json([
            'ok' => true,
            'distributor' => $this->formatDistributorCard($shop),
            'categories' => $categories,
            'brands' => $brands,
            'products' => $products,
        ]);
    }

    public function orders(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        $shopIds = $this->getUserShops($user)->pluck('id')->all();

        $query = Order::query()
            ->with(['distributor', 'salesRep', 'items'])
            ->whereIn('shop_id', $shopIds)
            ->latest();

        if ($request->filled('status') && $request->string('status')->toString() !== 'all') {
            $query->where('status', $request->string('status')->toString());
        }

        if ($request->filled('distributor_id')) {
            $query->where('distributor_id', $request->integer('distributor_id'));
        }

        $orders = $query->get()->map(fn (Order $o) => $this->formatOrder($o))->values();

        return response()->json([
            'ok' => true,
            'orders' => $orders,
        ]);
    }

    public function placeOrder(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);

        $validated = $request->validate([
            'distributor_id' => ['required', 'integer', 'exists:distributors,id'],
            'payment_method' => ['required', Rule::in([Order::PAYMENT_COD, Order::PAYMENT_CREDIT])],
            'notes' => ['nullable', 'string', 'max:500'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:products,id'],
            'items.*.quantity' => ['required', 'numeric', 'min:1'],
        ]);

        $shop = $this->getUserShops($user)->firstWhere('distributor_id', (int) $validated['distributor_id']);

        if (! $shop || $shop->status !== Shop::STATUS_APPROVED) {
            return response()->json([
                'ok' => false,
                'message' => 'Your shop is not approved to place orders with this distributor.',
            ], 403);
        }

        $productIds = collect($validated['items'])->pluck('product_id')->unique()->all();
        $products = Product::where('distributor_id', $shop->distributor_id)
            ->where('is_active', true)
            ->whereIn('id', $productIds)
            ->get()
            ->keyBy('id');

        $linePayloads = [];
        $subtotal = 0.0;
        $discountTotal = 0.0;

        foreach ($validated['items'] as $row) {
            $product = $products->get((int) $row['product_id']);
            if (! $product) {
                return response()->json([
                    'ok' => false,
                    'message' => 'One or more selected products are no longer available.',
                ], 422);
            }

            $qty = round((float) $row['quantity'], 2);
            if ((float) $product->stock_quantity < $qty) {
                return response()->json([
                    'ok' => false,
                    'message' => "Insufficient stock for {$product->name}. Available: "
                        . rtrim(rtrim(number_format((float) $product->stock_quantity, 2, '.', ''), '0'), '.') . '.',
                ], 422);
            }

            $unitPrice = (float) $product->wholesale_price;
            $discPct = (float) $product->discount_percentage;
            $gross = round($unitPrice * $qty, 2);
            $disc = round($gross * ($discPct / 100), 2);
            $lineTotal = round($gross - $disc, 2);

            $subtotal += $gross;
            $discountTotal += $disc;

            $linePayloads[] = [
                'product_id' => $product->id,
                'product_name' => $product->name,
                'unit_price' => $unitPrice,
                'discount_percentage' => $discPct,
                'quantity' => $qty,
                'line_total' => $lineTotal,
            ];
        }

        $totalAmount = round($subtotal - $discountTotal, 2);

        if ($validated['payment_method'] === Order::PAYMENT_CREDIT) {
            $available = $shop->available_credit;
            if ($totalAmount > $available) {
                return response()->json([
                    'ok' => false,
                    'code' => 'CREDIT_LIMIT_EXCEEDED',
                    'message' => 'Credit limit exceeded! Order total is LKR '
                        . number_format($totalAmount, 2)
                        . ', but your available credit with '
                        . $shop->distributor->business_name
                        . ' is LKR ' . number_format($available, 2) . '.',
                ], 422);
            }
        }

        $order = DB::transaction(function () use ($shop, $validated, $subtotal, $discountTotal, $totalAmount, $linePayloads): Order {
            $order = Order::create([
                'distributor_id' => $shop->distributor_id,
                'shop_id' => $shop->id,
                'payment_method' => $validated['payment_method'],
                'payment_status' => Order::PAYMENT_STATUS_UNPAID,
                'status' => Order::STATUS_PENDING,
                'subtotal' => round($subtotal, 2),
                'discount_total' => round($discountTotal, 2),
                'total_amount' => $totalAmount,
                'notes' => $validated['notes'] ?? null,
            ]);

            foreach ($linePayloads as $line) {
                OrderItem::create([
                    'order_id' => $order->id,
                    ...$line,
                ]);
            }

            return $order->load(['distributor', 'salesRep', 'items']);
        });

        return response()->json([
            'ok' => true,
            'message' => "Order {$order->order_number} submitted successfully!",
            'order' => $this->formatOrder($order),
        ], 201);
    }

    public function confirmReceived(Request $request, Order $order): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        $shopIds = $this->getUserShops($user)->pluck('id')->all();

        abort_unless(in_array($order->shop_id, $shopIds, true), 403);

        if ($order->status === Order::STATUS_DELIVERED) {
            $order->load(['distributor', 'salesRep', 'items']);

            return response()->json([
                'ok' => true,
                'already_delivered' => true,
                'message' => "Order {$order->order_number} was already confirmed as delivered and synced to your stock!",
                'order' => $this->formatOrder($order),
            ]);
        }

        if (! in_array($order->status, [Order::STATUS_OUT_FOR_DELIVERY, Order::STATUS_READY], true)) {
            return response()->json([
                'ok' => false,
                'message' => 'This order is not ready for delivery confirmation yet.',
            ], 422);
        }

        app(InventoryService::class)->confirmDelivery($order);
        $order->refresh()->load(['distributor', 'salesRep', 'items']);

        return response()->json([
            'ok' => true,
            'message' => "Order {$order->order_number} marked as received!",
            'order' => $this->formatOrder($order),
        ]);
    }

    public function cancelOrder(Request $request, Order $order): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        $shopIds = $this->getUserShops($user)->pluck('id')->all();

        abort_unless(in_array($order->shop_id, $shopIds, true), 403);

        if ($order->status !== Order::STATUS_PENDING) {
            return response()->json([
                'ok' => false,
                'message' => 'Only pending orders can be cancelled by the shop owner. Please contact the distributor for accepted orders.',
            ], 422);
        }

        $validated = $request->validate([
            'reason' => ['nullable', 'string', 'max:255'],
        ]);

        app(InventoryService::class)->cancelOrder(
            $order,
            $validated['reason'] ?? 'Cancelled by Shop Owner',
        );

        $order->refresh()->load(['distributor', 'salesRep', 'items']);

        return response()->json([
            'ok' => true,
            'message' => "Order {$order->order_number} cancelled.",
            'order' => $this->formatOrder($order),
        ]);
    }

    public function deliveriesPulse(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        $shopIds = $this->getUserShops($user)->pluck('id')->all();

        $outgoing = Order::query()
            ->with(['distributor', 'salesRep'])
            ->whereIn('shop_id', $shopIds)
            ->where('status', Order::STATUS_OUT_FOR_DELIVERY)
            ->orderByDesc('dispatched_at')
            ->orderByDesc('id')
            ->get();

        $latest = $outgoing->first();

        return response()->json([
            'ok' => true,
            'count' => $outgoing->count(),
            'delivery_ids' => $outgoing->pluck('id')->values()->all(),
            'latest_delivery' => $latest ? [
                'id' => $latest->id,
                'order_number' => $latest->order_number,
                'distributor_name' => $latest->distributor?->business_name ?? 'Distributor',
                'total_amount' => (float) $latest->total_amount,
                'delivery_otp' => $latest->delivery_otp,
                'sales_rep_name' => $latest->salesRep?->name,
                'dispatched_at_human' => $latest->dispatched_at?->format('h:i A'),
            ] : null,
        ]);
    }

    public function invoice(Request $request, Order $order): View
    {
        $user = $this->ensureShopOwner($request);
        $shopIds = $this->getUserShops($user)->pluck('id')->all();

        abort_unless(in_array($order->shop_id, $shopIds, true), 403);

        $order->load(['shop', 'salesRep', 'items.product.measurement', 'distributor']);

        return view('distributor.invoice', [
            'order' => $order,
            'distributor' => $order->distributor,
        ]);
    }

    public function payments(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        $shops = $this->getUserShops($user);
        $shopIds = $shops->pluck('id')->all();

        $payments = ShopPayment::query()
            ->with(['distributor', 'order'])
            ->whereIn('shop_id', $shopIds)
            ->latest()
            ->get()
            ->map(fn (ShopPayment $p) => [
                'id' => $p->id,
                'payment_reference' => $p->payment_reference,
                'distributor_id' => $p->distributor_id,
                'distributor_name' => $p->distributor?->business_name ?? 'Distributor',
                'order_number' => $p->order?->order_number,
                'amount' => (float) $p->amount,
                'payment_method' => $p->payment_method,
                'bank_slip_url' => $this->publicUrl($p->bank_slip),
                'payment_date' => $p->payment_date?->format('M d, Y'),
                'status' => $p->status,
                'notes' => $p->notes,
            ])
            ->values();

        return response()->json([
            'ok' => true,
            'distributors' => $shops->map(fn (Shop $s) => $this->formatDistributorCard($s))->values()->all(),
            'payments' => $payments,
        ]);
    }

    public function orderPaymentsSummary(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);

        return response()->json([
            'ok' => true,
            ...$this->buildOrderPaymentsSummaryPayload($user, $request),
        ]);
    }

    public function exportOrderPaymentsSummaryCsv(Request $request): StreamedResponse
    {
        $user = $this->ensureShopOwner($request);
        $payload = $this->buildOrderPaymentsSummaryPayload($user, $request);
        $filename = 'bee2bix-order-payments-summary-' . now()->format('Y-m-d') . '.csv';

        return response()->streamDownload(function () use ($payload): void {
            $handle = fopen('php://output', 'w');

            fputcsv($handle, ['Bee2Bix Shop Order Payments Summary', $payload['period_label'], $payload['selected_distributor_name']]);
            fputcsv($handle, []);
            fputcsv($handle, ['Order No', 'Invoice No', 'Date', 'Distributor', 'Order Status', 'Payment Method', 'Payment Status', 'Order Total (LKR)', 'Paid (LKR)', 'Pending Approval (LKR)', 'Balance Due (LKR)', 'Payment References']);

            foreach ($payload['orders'] as $o) {
                $refs = collect($o['payments'])->map(fn (array $p) => $p['payment_reference'] . ' (' . strtoupper($p['status']) . ': LKR ' . number_format($p['amount'], 2) . ')')->implode('; ');
                fputcsv($handle, [
                    $o['order_number'],
                    $o['invoice_number'] ?? '',
                    $o['created_at_human'] ?? '',
                    $o['distributor_name'],
                    strtoupper(str_replace('_', ' ', $o['status'])),
                    strtoupper($o['payment_method']),
                    strtoupper($o['payment_status']),
                    $o['total_amount'],
                    $o['paid_amount'],
                    $o['pending_amount'],
                    $o['balance_due'],
                    $refs,
                ]);
            }

            fclose($handle);
        }, $filename, [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }

    private function buildOrderPaymentsSummaryPayload(User $user, Request $request): array
    {
        $allShops = $this->getUserShops($user);

        $rawDistributorId = (string) $request->query('distributor_id', 'all');
        $selectedDistributorId = ($rawDistributorId !== '' && $rawDistributorId !== 'all' && is_numeric($rawDistributorId))
            ? (int) $rawDistributorId
            : null;

        $filteredShops = $selectedDistributorId
            ? $allShops->where('distributor_id', $selectedDistributorId)->values()
            : $allShops;

        $shopIds = $filteredShops->pluck('id')->all();

        $period = (string) $request->query('period', 'all');
        $customFrom = $request->query('from');
        $customTo = $request->query('to');

        [$start, $end, $periodLabel] = match ($period) {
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

        $orders = Order::query()
            ->with(['distributor', 'payments' => fn ($q) => $q->latest()])
            ->whereIn('shop_id', $shopIds)
            ->where('status', '!=', Order::STATUS_CANCELLED)
            ->when($start && $end, fn ($q) => $q->whereBetween('created_at', [$start, $end]))
            ->latest()
            ->get();

        $payments = ShopPayment::query()
            ->with(['distributor', 'order'])
            ->whereIn('shop_id', $shopIds)
            ->when($start && $end, fn ($q) => $q
                ->whereDate('payment_date', '>=', $start->toDateString())
                ->whereDate('payment_date', '<=', $end->toDateString()))
            ->latest('payment_date')
            ->latest('id')
            ->get();

        $formattedOrders = $orders->map(function (Order $order): array {
            $orderTotal = round((float) $order->total_amount, 2);
            $linkedApproved = round((float) $order->payments->where('status', ShopPayment::STATUS_APPROVED)->sum('amount'), 2);
            $linkedPending = round((float) $order->payments->where('status', ShopPayment::STATUS_PENDING)->sum('amount'), 2);

            if ($order->payment_method === Order::PAYMENT_COD && $order->payment_status === Order::PAYMENT_STATUS_PAID) {
                $paidAmount = max($orderTotal, $linkedApproved);
            } else {
                $paidAmount = $linkedApproved;
            }
            $balanceDue = round(max(0.0, $orderTotal - $paidAmount), 2);

            return [
                'id' => $order->id,
                'order_number' => $order->order_number,
                'invoice_number' => $order->invoice_number,
                'invoice_url' => filled($order->invoice_number)
                    ? route('shop.orders.invoice', ['order' => $order->id])
                    : null,
                'distributor_id' => $order->distributor_id,
                'distributor_name' => $order->distributor?->business_name ?? 'Distributor',
                'distributor_logo' => $this->publicUrl($order->distributor?->business_logo),
                'status' => $order->status,
                'payment_method' => $order->payment_method,
                'payment_status' => $order->payment_status,
                'total_amount' => $orderTotal,
                'paid_amount' => $paidAmount,
                'pending_amount' => $linkedPending,
                'balance_due' => $balanceDue,
                'created_at_human' => $order->created_at?->format('M d, Y h:i A'),
                'payments' => $order->payments->map(fn (ShopPayment $p) => [
                    'id' => $p->id,
                    'payment_reference' => $p->payment_reference,
                    'amount' => round((float) $p->amount, 2),
                    'payment_method' => $p->payment_method,
                    'payment_date' => $p->payment_date?->format('M d, Y'),
                    'status' => $p->status,
                    'bank_slip_url' => $this->publicUrl($p->bank_slip),
                    'notes' => $p->notes,
                ])->values()->all(),
            ];
        })->values();

        $generalPayments = $payments
            ->filter(fn (ShopPayment $p) => $p->order_id === null)
            ->map(fn (ShopPayment $p) => [
                'id' => $p->id,
                'payment_reference' => $p->payment_reference,
                'distributor_id' => $p->distributor_id,
                'distributor_name' => $p->distributor?->business_name ?? 'Distributor',
                'amount' => round((float) $p->amount, 2),
                'payment_method' => $p->payment_method,
                'payment_date' => $p->payment_date?->format('M d, Y'),
                'status' => $p->status,
                'bank_slip_url' => $this->publicUrl($p->bank_slip),
                'notes' => $p->notes,
            ])
            ->values();

        // Distributor-wise breakdown across all connected distributors (for the selected period)
        $allShopIds = $allShops->pluck('id')->all();
        $allPeriodOrders = $selectedDistributorId
            ? Order::whereIn('shop_id', $allShopIds)
                ->where('status', '!=', Order::STATUS_CANCELLED)
                ->when($start && $end, fn ($q) => $q->whereBetween('created_at', [$start, $end]))
                ->get()
            : $orders;

        $allPeriodPayments = $selectedDistributorId
            ? ShopPayment::whereIn('shop_id', $allShopIds)
                ->when($start && $end, fn ($q) => $q
                    ->whereDate('payment_date', '>=', $start->toDateString())
                    ->whereDate('payment_date', '<=', $end->toDateString()))
                ->get()
            : $payments;

        $distributorBreakdown = $allShops->map(function (Shop $shop) use ($allPeriodOrders, $allPeriodPayments): array {
            $dOrders = $allPeriodOrders->where('shop_id', $shop->id);
            $dPayments = $allPeriodPayments->where('shop_id', $shop->id);

            $codPaid = round((float) $dOrders
                ->where('payment_method', Order::PAYMENT_COD)
                ->where('payment_status', Order::PAYMENT_STATUS_PAID)
                ->sum('total_amount'), 2);
            $creditOrdered = round((float) $dOrders
                ->where('payment_method', Order::PAYMENT_CREDIT)
                ->sum('total_amount'), 2);
            $approvedSlips = round((float) $dPayments
                ->where('status', ShopPayment::STATUS_APPROVED)
                ->sum('amount'), 2);
            $pendingSlips = round((float) $dPayments
                ->where('status', ShopPayment::STATUS_PENDING)
                ->sum('amount'), 2);

            return [
                'distributor_id' => $shop->distributor_id,
                'business_name' => $shop->distributor?->business_name ?? 'Distributor',
                'business_logo' => $this->publicUrl($shop->distributor?->business_logo),
                'orders_count' => $dOrders->count(),
                'total_ordered' => round((float) $dOrders->sum('total_amount'), 2),
                'cod_paid' => $codPaid,
                'credit_ordered' => $creditOrdered,
                'approved_payments' => $approvedSlips,
                'pending_payments' => $pendingSlips,
                'credit_limit' => round((float) $shop->credit_limit, 2),
                'credit_balance' => round((float) $shop->credit_balance, 2),
                'available_credit' => $shop->available_credit,
            ];
        })->values();

        // Top-level summary metrics for the selected distributor(s) & period
        $totalOrdered = round((float) $orders->sum('total_amount'), 2);
        $codOrders = $orders->where('payment_method', Order::PAYMENT_COD);
        $creditOrders = $orders->where('payment_method', Order::PAYMENT_CREDIT);
        $codPaidAmount = round((float) $codOrders->where('payment_status', Order::PAYMENT_STATUS_PAID)->sum('total_amount'), 2);
        $approvedPaymentsTotal = round((float) $payments->where('status', ShopPayment::STATUS_APPROVED)->sum('amount'), 2);
        $pendingPayments = $payments->where('status', ShopPayment::STATUS_PENDING);
        $rejectedPayments = $payments->where('status', ShopPayment::STATUS_REJECTED);

        // Avoid double-counting COD orders that also have a linked approved ShopPayment
        $approvedCodLinked = round((float) $payments
            ->where('status', ShopPayment::STATUS_APPROVED)
            ->filter(fn (ShopPayment $p) => $p->order && $p->order->payment_method === Order::PAYMENT_COD && $p->order->payment_status === Order::PAYMENT_STATUS_PAID)
            ->sum('amount'), 2);
        $totalSettled = round($codPaidAmount + max(0.0, $approvedPaymentsTotal - $approvedCodLinked), 2);
        $settlementRatePct = $totalOrdered > 0 ? min(100.0, round(($totalSettled / $totalOrdered) * 100, 1)) : 0.0;

        $selectedDist = $selectedDistributorId
            ? $allShops->firstWhere('distributor_id', $selectedDistributorId)?->distributor?->business_name
            : null;

        return [
            'period' => $period,
            'period_label' => $periodLabel,
            'selected_distributor_id' => $selectedDistributorId,
            'selected_distributor_name' => $selectedDist ?: 'All Distributors',
            'distributors' => $allShops->map(fn (Shop $s) => $this->formatDistributorCard($s))->values()->all(),
            'summary' => [
                'total_orders' => $orders->count(),
                'total_ordered_amount' => $totalOrdered,
                'cod_orders_count' => $codOrders->count(),
                'cod_orders_amount' => round((float) $codOrders->sum('total_amount'), 2),
                'credit_orders_count' => $creditOrders->count(),
                'credit_orders_amount' => round((float) $creditOrders->sum('total_amount'), 2),
                'total_paid_amount' => $totalSettled,
                'approved_payments_count' => $payments->where('status', ShopPayment::STATUS_APPROVED)->count(),
                'approved_payments_amount' => $approvedPaymentsTotal,
                'pending_payments_count' => $pendingPayments->count(),
                'pending_payments_amount' => round((float) $pendingPayments->sum('amount'), 2),
                'rejected_payments_count' => $rejectedPayments->count(),
                'outstanding_credit_balance' => round((float) $filteredShops->sum('credit_balance'), 2),
                'credit_limit' => round((float) $filteredShops->sum('credit_limit'), 2),
                'available_credit' => round((float) $filteredShops->sum(fn (Shop $s) => $s->available_credit), 2),
                'settlement_rate_pct' => $settlementRatePct,
            ],
            'distributor_breakdown' => $distributorBreakdown->all(),
            'orders' => $formattedOrders->all(),
            'general_payments' => $generalPayments->all(),
        ];
    }

    public function submitPayment(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);

        $validated = $request->validate([
            'distributor_id' => ['required', 'integer', 'exists:distributors,id'],
            'order_id' => ['nullable', 'integer', 'exists:orders,id'],
            'amount' => ['required', 'numeric', 'min:1'],
            'payment_method' => ['required', Rule::in(['bank_transfer', 'cash', 'cheque'])],
            'payment_date' => ['required', 'date'],
            'payment_reference' => ['nullable', 'string', 'max:60'],
            'notes' => ['nullable', 'string', 'max:500'],
            'bank_slip' => ['nullable', 'file', 'max:2048', 'mimetypes:image/png,image/jpeg,image/webp'],
        ]);

        $shop = $this->getUserShops($user)->firstWhere('distributor_id', (int) $validated['distributor_id']);
        if (! $shop) {
            return response()->json([
                'ok' => false,
                'message' => 'You are not connected to this distributor.',
            ], 403);
        }

        $orderId = null;
        if (filled($validated['order_id'] ?? null)) {
            $order = Order::where('id', (int) $validated['order_id'])
                ->where('shop_id', $shop->id)
                ->first();
            $orderId = $order?->id;
        }

        $slipPath = null;
        if ($request->hasFile('bank_slip') && $request->file('bank_slip')->isValid()) {
            $slipPath = $request->file('bank_slip')->store('bank-slips', \App\Support\MediaStorage::disk());
        }

        $payment = ShopPayment::create([
            'distributor_id' => $shop->distributor_id,
            'shop_id' => $shop->id,
            'order_id' => $orderId,
            'payment_reference' => filled($validated['payment_reference'] ?? null)
                ? trim((string) $validated['payment_reference'])
                : null,
            'amount' => round((float) $validated['amount'], 2),
            'payment_method' => $validated['payment_method'],
            'bank_slip' => $slipPath,
            'payment_date' => $validated['payment_date'],
            'status' => ShopPayment::STATUS_PENDING,
            'notes' => $validated['notes'] ?? null,
        ]);

        return response()->json([
            'ok' => true,
            'message' => "Payment {$payment->payment_reference} submitted! Your credit balance will update once the distributor approves it.",
        ], 201);
    }

    public function returns(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        $shops = $this->getUserShops($user);
        $shopIds = $shops->pluck('id')->all();

        $returns = ShopReturn::query()
            ->with(['distributor', 'product', 'order'])
            ->whereIn('shop_id', $shopIds)
            ->latest()
            ->get()
            ->map(fn (ShopReturn $r) => [
                'id' => $r->id,
                'return_no' => $r->return_no,
                'distributor_name' => $r->distributor?->business_name ?? 'Distributor',
                'order_number' => $r->order?->order_number,
                'product_name' => $r->product?->name ?? 'Product',
                'quantity' => (float) $r->quantity,
                'unit_price' => (float) $r->unit_price,
                'total_amount' => (float) $r->total_amount,
                'condition' => $r->condition,
                'reason' => $r->reason,
                'return_date' => $r->return_date?->format('M d, Y'),
                'status' => $r->status,
            ])
            ->values();

        return response()->json([
            'ok' => true,
            'returns' => $returns,
        ]);
    }

    public function submitReturn(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);

        $validated = $request->validate([
            'distributor_id' => ['required', 'integer', 'exists:distributors,id'],
            'order_id' => ['nullable', 'integer', 'exists:orders,id'],
            'product_id' => ['required', 'integer', 'exists:products,id'],
            'quantity' => ['required', 'numeric', 'min:1'],
            'condition' => ['required', Rule::in([
                ShopReturn::CONDITION_RESELLABLE,
                ShopReturn::CONDITION_DAMAGED,
                ShopReturn::CONDITION_EXPIRED,
            ])],
            'reason' => ['required', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $shop = $this->getUserShops($user)->firstWhere('distributor_id', (int) $validated['distributor_id']);
        if (! $shop) {
            return response()->json([
                'ok' => false,
                'message' => 'You are not connected to this distributor.',
            ], 403);
        }

        $product = Product::where('distributor_id', $shop->distributor_id)
            ->find($validated['product_id']);

        if (! $product) {
            return response()->json([
                'ok' => false,
                'message' => 'Selected product does not belong to this distributor.',
            ], 422);
        }

        $orderId = null;
        if (filled($validated['order_id'] ?? null)) {
            $order = Order::where('id', (int) $validated['order_id'])
                ->where('shop_id', $shop->id)
                ->first();
            $orderId = $order?->id;
        }

        $return = ShopReturn::create([
            'distributor_id' => $shop->distributor_id,
            'shop_id' => $shop->id,
            'order_id' => $orderId,
            'product_id' => $product->id,
            'quantity' => round((float) $validated['quantity'], 2),
            'unit_price' => $product->net_wholesale_price,
            'condition' => $validated['condition'],
            'reason' => trim($validated['reason']),
            'return_date' => now()->toDateString(),
            'status' => ShopReturn::STATUS_PENDING,
            'notes' => $validated['notes'] ?? null,
        ]);

        return response()->json([
            'ok' => true,
            'message' => "Return request {$return->return_no} submitted for distributor review.",
        ], 201);
    }

    public function profile(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        $shops = $this->getUserShops($user);
        $primaryShop = $shops->first();

        return response()->json([
            'ok' => true,
            'profile' => [
                'name' => $user->name,
                'email' => $user->email,
                'phone' => $user->phone,
                'avatar_url' => $this->publicUrl($user->avatar),
                'shop_name' => $primaryShop?->shop_name ?? $user->name,
                'shop_logo_url' => $this->publicUrl($primaryShop?->shop_logo),
                'owner_name' => $primaryShop?->owner_name ?? $user->name,
                'contact_no' => $primaryShop?->contact_no ?? ($user->phone ?? ''),
                'location' => $primaryShop?->location ?? '',
            ],
            'distributors' => $shops->map(fn (Shop $s) => $this->formatDistributorCard($s))->values()->all(),
        ]);
    }

    public function updateProfile(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);

        $validated = $request->validate([
            'shop_name' => ['required', 'string', 'min:2', 'max:120'],
            'owner_name' => ['required', 'string', 'min:2', 'max:100'],
            'contact_no' => ['required', 'string', 'min:7', 'max:30'],
            'location' => ['required', 'string', 'min:3', 'max:255'],
            'email' => ['required', 'email', 'max:120', Rule::unique('users', 'email')->ignore($user->id)],
            'shop_logo' => ['nullable', 'file', 'max:1023', 'mimetypes:image/png,image/jpeg,image/webp,image/svg+xml'],
        ], [
            'shop_logo.max' => 'Shop logo must be smaller than 1 MB.',
        ]);

        $newEmail = strtolower(trim($validated['email']));
        $logoPath = null;

        if ($request->hasFile('shop_logo') && $request->file('shop_logo')->isValid()) {
            $logoPath = $request->file('shop_logo')->store('shop-logos', \App\Support\MediaStorage::disk());
        }

        DB::transaction(function () use ($user, $validated, $newEmail, $logoPath): void {
            $oldEmail = strtolower($user->email);

            $user->update([
                'name' => trim($validated['owner_name']),
                'email' => $newEmail,
                'phone' => trim($validated['contact_no']),
            ]);

            $shopUpdates = [
                'shop_name' => trim($validated['shop_name']),
                'owner_name' => trim($validated['owner_name']),
                'contact_no' => trim($validated['contact_no']),
                'location' => trim($validated['location']),
                'email' => $newEmail,
            ];

            if ($logoPath !== null) {
                $shopUpdates['shop_logo'] = $logoPath;
            }

            Shop::where('user_id', $user->id)
                ->orWhere('email', $oldEmail)
                ->update($shopUpdates);
        });

        $user->refresh();
        $primaryShop = $this->getUserShops($user)->first();

        return response()->json([
            'ok' => true,
            'message' => 'Shop profile updated successfully!',
            'profile' => [
                'name' => $user->name,
                'email' => $user->email,
                'phone' => $user->phone,
                'avatar_url' => $this->publicUrl($user->avatar),
                'shop_name' => $primaryShop?->shop_name ?? $user->name,
                'shop_logo_url' => $this->publicUrl($primaryShop?->shop_logo),
                'owner_name' => $primaryShop?->owner_name ?? $user->name,
                'contact_no' => $primaryShop?->contact_no ?? ($user->phone ?? ''),
                'location' => $primaryShop?->location ?? '',
            ],
        ]);
    }

    public function updatePassword(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);

        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        if (! Hash::check($validated['current_password'], $user->password)) {
            return response()->json([
                'ok' => false,
                'message' => 'Your current password is incorrect.',
            ], 422);
        }

        $user->update([
            'password' => Hash::make($validated['password']),
        ]);

        return response()->json([
            'ok' => true,
            'message' => 'Your password has been updated successfully!',
        ]);
    }

    public function stock(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);

        app(ShopInventoryService::class)->backfillDeliveredOrdersForUser($user);

        $approvedDistributorIds = $this->getUserShops($user)
            ->where('status', Shop::STATUS_APPROVED)
            ->pluck('distributor_id')
            ->all();

        $shopProducts = ShopProduct::where('user_id', $user->id)
            ->with([
                'links.distributor',
                'links.distributorProduct',
                'batches' => fn ($q) => $q->orderByDesc('received_date')->orderByDesc('id'),
                'movements' => fn ($q) => $q->latest()->limit(15),
            ])
            ->orderBy('name')
            ->get();

        $formatted = $shopProducts->map(function (ShopProduct $sp) use ($approvedDistributorIds): array {
            $stockQty = (float) $sp->stock_quantity;
            $lastCost = (float) $sp->last_buying_cost;
            $retailPrice = (float) $sp->retail_price;
            $discountPerItem = (float) $sp->discount_per_item;
            $netRetailPrice = max(0.0, round($retailPrice - $discountPerItem, 2));
            $lowAlert = (float) $sp->low_stock_alert;

            $stockValueCost = (float) $sp->batches->sum(
                fn (ShopStockBatch $b) => (float) $b->remaining_quantity * (float) $b->unit_cost
            );

            $linkedDistributors = $sp->links
                ->filter(fn ($link) => $link->distributor !== null)
                ->map(function ($link) use ($approvedDistributorIds): array {
                    $dp = $link->distributorProduct;

                    return [
                        'distributor_id' => $link->distributor_id,
                        'distributor_name' => $link->distributor->business_name,
                        'distributor_product_id' => $link->distributor_product_id,
                        'distributor_product_name' => $dp?->name ?? '',
                        'wholesale_price' => $dp ? $dp->net_wholesale_price : 0.0,
                        'distributor_stock' => $dp ? (float) $dp->stock_quantity : 0.0,
                        'can_order' => in_array($link->distributor_id, $approvedDistributorIds, true),
                    ];
                })
                ->sortBy(fn (array $d) => $d['wholesale_price'] > 0 ? $d['wholesale_price'] : PHP_FLOAT_MAX)
                ->values()
                ->all();

            return [
                'id' => $sp->id,
                'name' => $sp->name,
                'product_code' => $sp->product_code,
                'barcode' => $sp->barcode,
                'category_name' => $sp->category_name ?: 'General',
                'brand_name' => $sp->brand_name,
                'size_with_dimension' => $sp->size_with_dimension ?: '',
                'base_unit_label' => $sp->resolvedBaseUnitLabel(),
                'image' => $this->publicUrl($sp->image),
                'stock_quantity' => $stockQty,
                'stock_breakdown' => $sp->formatStockBreakdown(),
                'last_buying_cost' => $lastCost,
                'retail_price' => $retailPrice,
                'discount_per_item' => $discountPerItem,
                'allow_sub_unit_sale' => (bool) $sp->allow_sub_unit_sale,
                'sub_unit_name' => $sp->sub_unit_name,
                'sub_units_per_unit' => (float) $sp->sub_units_per_unit,
                'sub_unit_retail_price' => (float) $sp->sub_unit_retail_price,
                'sub_unit_discount' => (float) $sp->sub_unit_discount,
                'allow_pack_sale' => (bool) $sp->allow_pack_sale,
                'pack_name' => $sp->pack_name,
                'units_per_pack' => (float) $sp->units_per_pack,
                'pack_retail_price' => (float) $sp->pack_retail_price,
                'pack_discount' => (float) $sp->pack_discount,
                'profit_per_unit' => $retailPrice > 0 ? round($netRetailPrice - $lastCost, 2) : null,
                'low_stock_alert' => $lowAlert,
                'is_low_stock' => $stockQty <= $lowAlert,
                'stock_value_cost' => round($stockValueCost, 2),
                'notes' => $sp->notes,
                'linked_distributors' => $linkedDistributors,
                'batches' => $sp->batches->map(fn (ShopStockBatch $b) => [
                    'id' => $b->id,
                    'order_number' => $b->order_number ?: 'MANUAL',
                    'distributor_name' => $b->distributor_name ?: 'Manual Entry',
                    'received_quantity' => (float) $b->received_quantity,
                    'remaining_quantity' => (float) $b->remaining_quantity,
                    'unit_cost' => (float) $b->unit_cost,
                    'received_date' => $b->received_date?->format('M d, Y'),
                    'expiry_date' => $b->expiry_date?->format('M d, Y'),
                ])->values()->all(),
                'recent_movements' => $sp->movements->map(fn (ShopStockMovement $m) => [
                    'id' => $m->id,
                    'type' => $m->type,
                    'quantity_change' => (float) $m->quantity_change,
                    'unit_price' => (float) $m->unit_price,
                    'reference' => $m->reference,
                    'notes' => $m->notes,
                    'created_at' => $m->created_at?->format('M d, Y h:i A'),
                ])->values()->all(),
            ];
        })->values();

        return response()->json([
            'ok' => true,
            'summary' => [
                'total_products' => $formatted->count(),
                'total_units' => round((float) $formatted->sum('stock_quantity'), 2),
                'stock_value_cost' => round((float) $formatted->sum('stock_value_cost'), 2),
                'low_stock_count' => $formatted->where('is_low_stock', true)->count(),
                'multi_distributor_count' => $formatted->filter(
                    fn (array $p) => count($p['linked_distributors']) > 1
                )->count(),
            ],
            'products' => $formatted->all(),
        ]);
    }

    public function updateStockProduct(Request $request, ShopProduct $shopProduct): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        abort_unless($shopProduct->user_id === $user->id, 403);

        $validated = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:255'],
            'product_code' => [
                'nullable',
                'string',
                'max:60',
                Rule::unique('shop_products', 'product_code')
                    ->where(fn ($q) => $q->where('user_id', $user->id))
                    ->ignore($shopProduct->id),
            ],
            'barcode' => [
                'nullable',
                'string',
                'max:100',
                Rule::unique('shop_products', 'barcode')
                    ->where(fn ($q) => $q->where('user_id', $user->id))
                    ->ignore($shopProduct->id),
            ],
            'base_unit_label' => ['nullable', 'string', 'max:40'],
            'retail_price' => ['required', 'numeric', 'min:0'],
            'discount_per_item' => ['nullable', 'numeric', 'min:0'],
            'allow_sub_unit_sale' => ['nullable', 'boolean'],
            'sub_unit_name' => ['nullable', 'required_if:allow_sub_unit_sale,true,1', 'string', 'max:40'],
            'sub_units_per_unit' => ['nullable', 'numeric', 'min:1'],
            'sub_unit_retail_price' => ['nullable', 'numeric', 'min:0'],
            'sub_unit_discount' => ['nullable', 'numeric', 'min:0'],
            'allow_pack_sale' => ['nullable', 'boolean'],
            'pack_name' => ['nullable', 'required_if:allow_pack_sale,true,1', 'string', 'max:40'],
            'units_per_pack' => ['nullable', 'numeric', 'min:1'],
            'pack_retail_price' => ['nullable', 'numeric', 'min:0'],
            'pack_discount' => ['nullable', 'numeric', 'min:0'],
            'low_stock_alert' => ['required', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $productCode = filled($validated['product_code'] ?? null)
            ? strtoupper(trim((string) $validated['product_code']))
            : null;
        $barcode = filled($validated['barcode'] ?? null) ? trim((string) $validated['barcode']) : null;
        $retailPrice = round((float) $validated['retail_price'], 2);
        $discountPerItem = round(min($retailPrice > 0 ? $retailPrice : PHP_FLOAT_MAX, max(0, (float) ($validated['discount_per_item'] ?? 0))), 2);

        $allowSubUnit = (bool) ($validated['allow_sub_unit_sale'] ?? false);
        $subUnitsPerUnit = $allowSubUnit ? max(2.0, round((float) ($validated['sub_units_per_unit'] ?? 1), 2)) : 1.0;
        $subUnitPrice = $allowSubUnit ? round(max(0, (float) ($validated['sub_unit_retail_price'] ?? 0)), 2) : 0.0;
        $subUnitDiscount = $allowSubUnit
            ? round(min($subUnitPrice > 0 ? $subUnitPrice : PHP_FLOAT_MAX, max(0, (float) ($validated['sub_unit_discount'] ?? 0))), 2)
            : 0.0;

        $allowPack = (bool) ($validated['allow_pack_sale'] ?? false);
        $unitsPerPack = $allowPack ? max(2.0, round((float) ($validated['units_per_pack'] ?? 1), 2)) : 1.0;
        $packRetailPrice = $allowPack ? round(max(0, (float) ($validated['pack_retail_price'] ?? 0)), 2) : 0.0;
        $packDiscount = $allowPack
            ? round(min($packRetailPrice > 0 ? $packRetailPrice : PHP_FLOAT_MAX, max(0, (float) ($validated['pack_discount'] ?? 0))), 2)
            : 0.0;

        $shopProduct->update([
            'name' => trim($validated['name']),
            'product_code' => $productCode,
            'barcode' => $barcode,
            'base_unit_label' => filled($validated['base_unit_label'] ?? null) ? trim((string) $validated['base_unit_label']) : null,
            'retail_price' => $retailPrice,
            'discount_per_item' => $discountPerItem,
            'allow_sub_unit_sale' => $allowSubUnit,
            'sub_unit_name' => $allowSubUnit && filled($validated['sub_unit_name'] ?? null) ? trim((string) $validated['sub_unit_name']) : null,
            'sub_units_per_unit' => $subUnitsPerUnit,
            'sub_unit_retail_price' => $subUnitPrice,
            'sub_unit_discount' => $subUnitDiscount,
            'allow_pack_sale' => $allowPack,
            'pack_name' => $allowPack && filled($validated['pack_name'] ?? null) ? trim((string) $validated['pack_name']) : null,
            'units_per_pack' => $unitsPerPack,
            'pack_retail_price' => $packRetailPrice,
            'pack_discount' => $packDiscount,
            'low_stock_alert' => round((float) $validated['low_stock_alert'], 2),
            'notes' => $validated['notes'] ?? null,
        ]);

        return response()->json([
            'ok' => true,
            'message' => "Updated \"{$shopProduct->name}\" settings.",
        ]);
    }

    public function recordStockMovement(Request $request, ShopProduct $shopProduct): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        abort_unless($shopProduct->user_id === $user->id, 403);

        $validated = $request->validate([
            'type' => ['required', Rule::in([
                ShopStockMovement::TYPE_SALE,
                ShopStockMovement::TYPE_DAMAGE,
                ShopStockMovement::TYPE_STOCK_IN,
                ShopStockMovement::TYPE_ADJUSTMENT,
            ])],
            'quantity' => ['required', 'numeric', 'min:0.01'],
            'unit_price' => ['nullable', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);

        try {
            app(ShopInventoryService::class)->recordMovement(
                $shopProduct,
                $validated['type'],
                (float) $validated['quantity'],
                isset($validated['unit_price']) && $validated['unit_price'] !== ''
                    ? (float) $validated['unit_price']
                    : null,
                $validated['notes'] ?? null,
            );
        } catch (RuntimeException $e) {
            return response()->json([
                'ok' => false,
                'message' => $e->getMessage(),
            ], 422);
        }

        return response()->json([
            'ok' => true,
            'message' => 'Shop stock updated successfully!',
        ]);
    }

    public function mergeStockProducts(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);

        $validated = $request->validate([
            'source_product_id' => ['required', 'integer', 'different:target_product_id'],
            'target_product_id' => ['required', 'integer'],
        ]);

        $source = ShopProduct::where('user_id', $user->id)->find($validated['source_product_id']);
        $target = ShopProduct::where('user_id', $user->id)->find($validated['target_product_id']);

        if (! $source || ! $target) {
            return response()->json([
                'ok' => false,
                'message' => 'Both selected products must belong to your shop inventory.',
            ], 404);
        }

        try {
            $merged = app(ShopInventoryService::class)->mergeProducts($source, $target);
        } catch (RuntimeException $e) {
            return response()->json([
                'ok' => false,
                'message' => $e->getMessage(),
            ], 422);
        }

        return response()->json([
            'ok' => true,
            'message' => "Products merged into \"{$merged->name}\"! Future deliveries from both distributors will now auto-combine here.",
        ]);
    }
}
