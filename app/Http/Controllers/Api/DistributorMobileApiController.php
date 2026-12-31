<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Distributor;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\SalesRep;
use App\Models\Shop;
use App\Models\ShopPayment;
use App\Models\User;
use App\Services\InventoryService;
use App\Support\MediaStorage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use RuntimeException;

class DistributorMobileApiController extends Controller
{
    /**
     * @return array{user: User, distributor: Distributor, sales_rep: ?SalesRep, is_owner: bool}
     */
    private function resolveContext(Request $request, bool $ownerOnly = false): array
    {
        /** @var User|null $user */
        $user = $request->user();

        abort_unless($user && ($user->isDistributor() || $user->isSalesRep()), 403, 'Distributor or Sales Rep account required.');

        if ($ownerOnly) {
            abort_unless($user->isDistributor(), 403, 'This endpoint is restricted to Distributor Owners.');
        }

        $salesRep = $user->isSalesRep() ? $user->salesRep : null;
        $distributor = $user->isDistributor() ? $user->distributor : $salesRep?->distributor;

        abort_unless($distributor !== null, 403, 'No active distributor profile linked to this account.');

        return [
            'user' => $user,
            'distributor' => $distributor,
            'sales_rep' => $salesRep,
            'is_owner' => $user->isDistributor(),
        ];
    }

    private function publicUrl(?string $path): ?string
    {
        return MediaStorage::url($path);
    }

    private function applyPeriodFilter(Builder $query, Request $request, string $column): void
    {
        $period = strtolower(trim((string) $request->query('period', 'all')));

        if ($period === '' || $period === 'all') {
            return;
        }

        if ($period === 'today') {
            $query->whereDate($column, today());

            return;
        }

        if ($period === 'week') {
            $query->whereDate($column, '>=', now()->startOfWeek()->toDateString())
                ->whereDate($column, '<=', today()->toDateString());

            return;
        }

        if ($period === 'month') {
            $query->whereYear($column, now()->year)
                ->whereMonth($column, now()->month);

            return;
        }

        if ($period === 'year') {
            $query->whereYear($column, now()->year);

            return;
        }

        if ($period === 'custom') {
            $from = $request->query('from');
            $to = $request->query('to');
            if (filled($from)) {
                try {
                    $query->whereDate($column, '>=', Carbon::parse((string) $from)->toDateString());
                } catch (\Throwable) {
                }
            }
            if (filled($to)) {
                try {
                    $query->whereDate($column, '<=', Carbon::parse((string) $to)->toDateString());
                } catch (\Throwable) {
                }
            }
        }
    }

    public function dashboard(Request $request): JsonResponse
    {
        $ctx = $this->resolveContext($request);
        $distributor = $ctx['distributor'];

        if (! $ctx['is_owner']) {
            $repId = $ctx['sales_rep']?->id ?? 0;
            $base = Order::where('distributor_id', $distributor->id)->where('sales_rep_id', $repId);

            return response()->json([
                'ok' => true,
                'role' => User::ROLE_SALES_REP,
                'distributor' => [
                    'id' => $distributor->id,
                    'business_name' => $distributor->business_name,
                ],
                'summary' => [
                    'out_for_delivery' => (clone $base)->where('status', Order::STATUS_OUT_FOR_DELIVERY)->count(),
                    'delivered_today' => (clone $base)->where('status', Order::STATUS_DELIVERED)->whereDate('delivered_at', today())->count(),
                    'total_delivered' => (clone $base)->where('status', Order::STATUS_DELIVERED)->count(),
                    'pending_payments' => ShopPayment::where('distributor_id', $distributor->id)->where('status', ShopPayment::STATUS_PENDING)->count(),
                    'in_stock_products' => Product::where('distributor_id', $distributor->id)->where('stock_quantity', '>', 0)->count(),
                ],
            ]);
        }

        $monthStart = now()->startOfMonth();

        return response()->json([
            'ok' => true,
            'role' => User::ROLE_DISTRIBUTOR,
            'distributor' => [
                'id' => $distributor->id,
                'distributor_code' => $distributor->distributor_code,
                'business_name' => $distributor->business_name,
                'subscription_plan' => $distributor->subscription_plan,
            ],
            'summary' => [
                'month_sales' => round((float) Order::where('distributor_id', $distributor->id)
                    ->where('status', '!=', Order::STATUS_CANCELLED)
                    ->where('created_at', '>=', $monthStart)
                    ->sum('total_amount'), 2),
                'pending_orders' => Order::where('distributor_id', $distributor->id)->where('status', Order::STATUS_PENDING)->count(),
                'out_for_delivery' => Order::where('distributor_id', $distributor->id)->where('status', Order::STATUS_OUT_FOR_DELIVERY)->count(),
                'pending_payments' => ShopPayment::where('distributor_id', $distributor->id)->where('status', ShopPayment::STATUS_PENDING)->count(),
                'total_shops' => Shop::where('distributor_id', $distributor->id)->count(),
                'shop_credit_receivable' => round((float) Shop::where('distributor_id', $distributor->id)->sum('credit_balance'), 2),
                'low_stock_products' => Product::where('distributor_id', $distributor->id)->whereColumn('stock_quantity', '<=', 'reorder_level')->count(),
            ],
        ]);
    }

    public function pendingOrdersPulse(Request $request): JsonResponse
    {
        $ctx = $this->resolveContext($request, ownerOnly: true);
        $distributorId = $ctx['distributor']->id;

        $pendingQuery = Order::where('distributor_id', $distributorId)
            ->where('status', Order::STATUS_PENDING);

        $latest = (clone $pendingQuery)->with('shop')->latest('id')->first();

        return response()->json([
            'ok' => true,
            'pending_count' => (clone $pendingQuery)->count(),
            'latest_order' => $latest ? [
                'id' => $latest->id,
                'order_number' => $latest->order_number,
                'shop_name' => $latest->shop?->shop_name ?? 'Retail Shop',
                'total_amount' => (float) $latest->total_amount,
                'payment_method' => $latest->payment_method,
            ] : null,
        ]);
    }

    public function stock(Request $request): JsonResponse
    {
        $ctx = $this->resolveContext($request);
        $distributor = $ctx['distributor'];

        $search = trim((string) $request->query('search', ''));

        $products = Product::where('distributor_id', $distributor->id)
            ->with(['category', 'brand', 'measurement'])
            ->when($search !== '', function ($q) use ($search): void {
                $q->where(function ($sub) use ($search): void {
                    $sub->where('name', 'like', "%{$search}%")
                        ->orWhere('product_code', 'like', "%{$search}%")
                        ->orWhere('barcode', 'like', "%{$search}%");
                });
            })
            ->orderBy('name')
            ->get()
            ->map(fn (Product $p) => [
                'id' => $p->id,
                'product_code' => $p->product_code,
                'barcode' => $p->barcode,
                'name' => $p->name,
                'category' => $p->category?->name,
                'brand' => $p->brand?->name,
                'size' => $p->size_with_dimension,
                'image_url' => $this->publicUrl($p->primary_image),
                'description' => $p->description,
                'stock_quantity' => (float) $p->stock_quantity,
                'reorder_level' => (float) $p->reorder_level,
                'is_low_stock' => (float) $p->stock_quantity <= (float) $p->reorder_level,
                'wholesale_price' => (float) $p->wholesale_price,
                'discount_percentage' => (float) $p->discount_percentage,
                'selling_packaging_type' => $p->selling_packaging_type ?: 'unit',
                'items_per_pack' => (float) ($p->items_per_pack ?: 1),
                'pack_selling_price' => (float) $p->pack_selling_price,
            ])
            ->values();

        return response()->json([
            'ok' => true,
            'products' => $products,
        ]);
    }

    public function orders(Request $request): JsonResponse
    {
        $ctx = $this->resolveContext($request);
        $status = $request->query('status');

        $query = Order::where('distributor_id', $ctx['distributor']->id)
            ->with(['shop', 'salesRep', 'distributor', 'items.product.measurement'])
            ->when(filled($status), fn ($q) => $q->where('status', $status))
            ->latest();

        if (! $ctx['is_owner']) {
            $query->where('sales_rep_id', $ctx['sales_rep']?->id ?? 0);
        }

        $dateCol = $status === Order::STATUS_DELIVERED ? 'delivered_at' : 'created_at';
        $this->applyPeriodFilter($query, $request, $dateCol);

        $orders = $query->limit(250)->get()->map(fn (Order $o) => $this->formatOrder($o, $ctx['is_owner']))->values();

        return response()->json([
            'ok' => true,
            'orders' => $orders,
        ]);
    }

    public function showOrder(Request $request, Order $order): JsonResponse
    {
        $ctx = $this->resolveContext($request);
        abort_unless($order->distributor_id === $ctx['distributor']->id, 403);

        if (! $ctx['is_owner']) {
            abort_unless($order->sales_rep_id === ($ctx['sales_rep']?->id ?? 0), 403);
        }

        $order->load(['shop', 'salesRep', 'distributor', 'items.product.measurement']);

        return response()->json([
            'ok' => true,
            'order' => $this->formatOrder($order, $ctx['is_owner']),
        ]);
    }

    public function acceptOrder(Request $request, Order $order): JsonResponse
    {
        $ctx = $this->resolveContext($request, ownerOnly: true);
        abort_unless($order->distributor_id === $ctx['distributor']->id, 403);

        if ($order->status !== Order::STATUS_PENDING) {
            return response()->json(['ok' => false, 'message' => 'Only pending orders can be accepted.'], 422);
        }

        try {
            app(InventoryService::class)->acceptOrder($order);
        } catch (RuntimeException $e) {
            return response()->json(['ok' => false, 'message' => $e->getMessage()], 422);
        }

        $order->refresh()->load(['shop', 'salesRep', 'items']);

        return response()->json([
            'ok' => true,
            'message' => "Order {$order->order_number} accepted and stock deducted.",
            'order' => $this->formatOrder($order, true),
        ]);
    }

    public function markReady(Request $request, Order $order): JsonResponse
    {
        $ctx = $this->resolveContext($request, ownerOnly: true);
        abort_unless($order->distributor_id === $ctx['distributor']->id, 403);

        if ($order->status !== Order::STATUS_ACCEPTED) {
            return response()->json(['ok' => false, 'message' => 'Order must be accepted before marking ready.'], 422);
        }

        app(InventoryService::class)->markReadyForDelivery($order);
        $order->refresh()->load(['shop', 'salesRep', 'items']);

        return response()->json([
            'ok' => true,
            'message' => "Order {$order->order_number} is ready for delivery (Invoice {$order->invoice_number}).",
            'order' => $this->formatOrder($order, true),
        ]);
    }

    public function dispatchOrder(Request $request, Order $order): JsonResponse
    {
        $ctx = $this->resolveContext($request, ownerOnly: true);
        abort_unless($order->distributor_id === $ctx['distributor']->id, 403);

        if (! in_array($order->status, [Order::STATUS_ACCEPTED, Order::STATUS_READY], true)) {
            return response()->json(['ok' => false, 'message' => 'Order must be accepted or ready before dispatch.'], 422);
        }

        $validated = $request->validate([
            'sales_rep_id' => ['nullable', 'integer', 'exists:sales_reps,id'],
        ]);

        $repId = null;
        if (filled($validated['sales_rep_id'] ?? null)) {
            $rep = SalesRep::where('distributor_id', $ctx['distributor']->id)->find($validated['sales_rep_id']);
            if (! $rep) {
                return response()->json(['ok' => false, 'message' => 'Selected sales rep does not belong to your distributor.'], 422);
            }
            $repId = $rep->id;
        }

        app(InventoryService::class)->dispatchOrder($order, $repId);
        $order->refresh()->load(['shop', 'salesRep', 'items']);

        return response()->json([
            'ok' => true,
            'message' => "Order {$order->order_number} dispatched with delivery OTP.",
            'order' => $this->formatOrder($order, true),
        ]);
    }

    public function confirmDelivery(Request $request, Order $order): JsonResponse
    {
        $ctx = $this->resolveContext($request);
        abort_unless($order->distributor_id === $ctx['distributor']->id, 403);

        if (! $ctx['is_owner']) {
            abort_unless($order->sales_rep_id === ($ctx['sales_rep']?->id ?? 0), 403, 'This order is not assigned to you.');
        }

        if ($order->status !== Order::STATUS_OUT_FOR_DELIVERY) {
            return response()->json(['ok' => false, 'message' => 'Only Out for Delivery orders can be confirmed.'], 422);
        }

        $validated = $request->validate([
            'otp' => [$ctx['is_owner'] ? 'nullable' : 'required', 'string', 'max:120'],
        ]);

        $otp = InventoryService::extractDeliveryOtp($validated['otp'] ?? '');

        if ($otp !== '' && filled($order->delivery_otp) && $otp !== $order->delivery_otp) {
            return response()->json([
                'ok' => false,
                'message' => 'Invalid delivery OTP or QR code. Please verify with the shop owner.',
            ], 422);
        }

        if (! $ctx['is_owner'] && $otp !== $order->delivery_otp) {
            return response()->json([
                'ok' => false,
                'message' => 'Invalid delivery OTP or QR code.',
            ], 422);
        }

        app(InventoryService::class)->confirmDelivery($order, $otp !== '' ? $otp : null);
        $order->refresh()->load(['shop', 'salesRep', 'items']);

        return response()->json([
            'ok' => true,
            'message' => "Order {$order->order_number} delivered and synced to shop inventory.",
            'order' => $this->formatOrder($order, $ctx['is_owner']),
        ]);
    }

    public function cancelOrder(Request $request, Order $order): JsonResponse
    {
        $ctx = $this->resolveContext($request, ownerOnly: true);
        abort_unless($order->distributor_id === $ctx['distributor']->id, 403);

        $validated = $request->validate([
            'reason' => ['nullable', 'string', 'max:255'],
        ]);

        try {
            app(InventoryService::class)->cancelOrder($order, $validated['reason'] ?? null);
        } catch (RuntimeException $e) {
            return response()->json(['ok' => false, 'message' => $e->getMessage()], 422);
        }

        $order->refresh()->load(['shop', 'salesRep', 'items']);

        return response()->json([
            'ok' => true,
            'message' => "Order {$order->order_number} cancelled successfully.",
            'order' => $this->formatOrder($order, true),
        ]);
    }

    public function shopPayments(Request $request): JsonResponse
    {
        $ctx = $this->resolveContext($request);
        $status = $request->query('status');

        $query = ShopPayment::where('distributor_id', $ctx['distributor']->id)
            ->with(['shop', 'order'])
            ->when(filled($status), fn ($q) => $q->where('status', $status))
            ->latest();

        $this->applyPeriodFilter($query, $request, 'payment_date');

        $payments = $query
            ->limit(250)
            ->get()
            ->map(fn (ShopPayment $p) => [
                'id' => $p->id,
                'payment_reference' => $p->payment_reference,
                'shop_id' => $p->shop_id,
                'shop_name' => $p->shop?->shop_name,
                'order_number' => $p->order?->order_number,
                'amount' => (float) $p->amount,
                'payment_method' => $p->payment_method,
                'payment_date' => $p->payment_date?->toDateString(),
                'bank_slip_url' => $this->publicUrl($p->bank_slip),
                'status' => $p->status,
                'notes' => $p->notes,
            ])
            ->values();

        return response()->json([
            'ok' => true,
            'payments' => $payments,
        ]);
    }

    public function storeShopPayment(Request $request): JsonResponse
    {
        $ctx = $this->resolveContext($request);

        $validated = $request->validate([
            'shop_id' => ['required', 'integer', 'exists:shops,id'],
            'order_id' => ['nullable', 'integer', 'exists:orders,id'],
            'amount' => ['required', 'numeric', 'min:1'],
            'payment_method' => ['required', 'in:bank_transfer,cash,cheque'],
            'payment_date' => ['nullable', 'date'],
            'payment_reference' => ['nullable', 'string', 'max:100'],
            'bank_slip' => ['nullable', 'image', 'max:2048'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $shop = Shop::where('distributor_id', $ctx['distributor']->id)
            ->find($validated['shop_id']);

        if (! $shop) {
            return response()->json([
                'ok' => false,
                'message' => 'Selected retail shop does not belong to your distributor.',
            ], 422);
        }

        $orderId = null;
        if (filled($validated['order_id'] ?? null)) {
            $order = Order::where('distributor_id', $ctx['distributor']->id)
                ->where('shop_id', $shop->id)
                ->find($validated['order_id']);
            if (! $order) {
                return response()->json([
                    'ok' => false,
                    'message' => 'Selected order does not match this shop.',
                ], 422);
            }
            $orderId = $order->id;
        }

        $slipPath = null;
        if ($request->hasFile('bank_slip')) {
            $slipPath = $request->file('bank_slip')->store('bank-slips', MediaStorage::disk());
        }

        $payment = ShopPayment::create([
            'distributor_id' => $ctx['distributor']->id,
            'shop_id' => $shop->id,
            'order_id' => $orderId,
            'payment_reference' => filled($validated['payment_reference'] ?? null)
                ? trim((string) $validated['payment_reference'])
                : null,
            'amount' => round((float) $validated['amount'], 2),
            'payment_method' => $validated['payment_method'],
            'payment_date' => $validated['payment_date'] ?? now()->toDateString(),
            'bank_slip' => $slipPath,
            'status' => ShopPayment::STATUS_PENDING,
            'notes' => $validated['notes'] ?? null,
        ]);

        app(InventoryService::class)->approveShopPayment($payment, $ctx['user']);
        $payment->refresh()->load(['shop', 'order']);

        return response()->json([
            'ok' => true,
            'message' => "Payment {$payment->payment_reference} recorded and credited to {$shop->shop_name}.",
            'payment' => [
                'id' => $payment->id,
                'payment_reference' => $payment->payment_reference,
                'shop_id' => $payment->shop_id,
                'shop_name' => $payment->shop?->shop_name,
                'order_number' => $payment->order?->order_number,
                'amount' => (float) $payment->amount,
                'payment_method' => $payment->payment_method,
                'payment_date' => $payment->payment_date?->toDateString(),
                'bank_slip_url' => $this->publicUrl($payment->bank_slip),
                'status' => $payment->status,
                'notes' => $payment->notes,
            ],
        ], 201);
    }

    public function approvePayment(Request $request, ShopPayment $payment): JsonResponse
    {
        $ctx = $this->resolveContext($request);
        abort_unless($payment->distributor_id === $ctx['distributor']->id, 403);

        if ($payment->status !== ShopPayment::STATUS_PENDING) {
            return response()->json(['ok' => false, 'message' => 'Payment is already processed.'], 422);
        }

        app(InventoryService::class)->approveShopPayment($payment, $ctx['user']);
        $payment->refresh();

        return response()->json([
            'ok' => true,
            'message' => "Payment {$payment->payment_reference} approved and shop credit balance updated.",
            'status' => $payment->status,
        ]);
    }

    public function rejectPayment(Request $request, ShopPayment $payment): JsonResponse
    {
        $ctx = $this->resolveContext($request);
        abort_unless($payment->distributor_id === $ctx['distributor']->id, 403);

        if ($payment->status !== ShopPayment::STATUS_PENDING) {
            return response()->json(['ok' => false, 'message' => 'Payment is already processed.'], 422);
        }

        $validated = $request->validate([
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $payment->update([
            'status' => ShopPayment::STATUS_REJECTED,
            'approved_by' => $ctx['user']->id,
            'approved_at' => now(),
            'notes' => filled($validated['notes'] ?? null) ? $validated['notes'] : $payment->notes,
        ]);

        return response()->json([
            'ok' => true,
            'message' => "Payment {$payment->payment_reference} rejected.",
            'status' => $payment->status,
        ]);
    }

    public function shops(Request $request): JsonResponse
    {
        $ctx = $this->resolveContext($request);

        $shops = Shop::where('distributor_id', $ctx['distributor']->id)
            ->orderBy('shop_name')
            ->get()
            ->map(fn (Shop $s) => [
                'id' => $s->id,
                'shop_name' => $s->shop_name,
                'owner_name' => $s->owner_name,
                'contact_no' => $s->contact_no,
                'email' => $s->email,
                'location' => $s->location,
                'status' => $s->status,
                'credit_limit' => (float) $s->credit_limit,
                'credit_balance' => (float) $s->credit_balance,
                'available_credit' => $s->available_credit,
            ])
            ->values();

        return response()->json([
            'ok' => true,
            'shops' => $shops,
        ]);
    }

    public function salesReps(Request $request): JsonResponse
    {
        $ctx = $this->resolveContext($request, ownerOnly: true);

        $reps = SalesRep::where('distributor_id', $ctx['distributor']->id)
            ->orderBy('name')
            ->get()
            ->map(fn (SalesRep $r) => [
                'id' => $r->id,
                'name' => $r->name,
                'id_no' => $r->id_no,
                'email' => $r->email,
                'phone' => $r->phone,
                'is_active' => (bool) $r->is_active,
            ])
            ->values();

        return response()->json([
            'ok' => true,
            'sales_reps' => $reps,
        ]);
    }

    private function formatOrder(Order $order, bool $includeOtp): array
    {
        $dist = $order->distributor;

        return [
            'id' => $order->id,
            'order_number' => $order->order_number,
            'invoice_number' => $order->invoice_number,
            'distributor_name' => $dist?->business_name,
            'distributor_logo' => $this->publicUrl($dist?->business_logo),
            'distributor_industry' => $dist?->industry_type,
            'distributor_address' => $dist?->location,
            'distributor_phone' => $dist?->contact_number,
            'distributor_email' => $dist?->email,
            'shop_id' => $order->shop_id,
            'shop_name' => $order->shop?->shop_name,
            'shop_owner_name' => $order->shop?->owner_name,
            'shop_contact' => $order->shop?->contact_no,
            'shop_email' => $order->shop?->email,
            'shop_location' => $order->shop?->location,
            'sales_rep_id' => $order->sales_rep_id,
            'sales_rep_name' => $order->salesRep?->name,
            'payment_method' => $order->payment_method,
            'payment_status' => $order->payment_status,
            'status' => $order->status,
            'subtotal' => (float) $order->subtotal,
            'discount_total' => (float) $order->discount_total,
            'total_amount' => (float) $order->total_amount,
            'delivery_otp' => $includeOtp ? $order->delivery_otp : null,
            'notes' => $order->notes,
            'created_at' => $order->created_at?->toIso8601String(),
            'delivered_at' => $order->delivered_at?->toIso8601String(),
            'items' => $order->items->map(fn (OrderItem $i) => [
                'id' => $i->id,
                'product_id' => $i->product_id,
                'product_name' => $i->product_name,
                'product_code' => $i->product?->product_code,
                'barcode' => $i->product?->barcode,
                'size' => $i->product?->size_with_dimension,
                'quantity' => (float) $i->quantity,
                'unit_price' => (float) $i->unit_price,
                'discount_percentage' => (float) $i->discount_percentage,
                'line_total' => (float) $i->line_total,
            ])->values()->all(),
        ];
    }
}
