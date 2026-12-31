<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Models\Shop;
use App\Models\ShopExpense;
use App\Models\ShopPayment;
use App\Models\ShopProduct;
use App\Models\ShopSale;
use App\Models\ShopSaleItem;
use App\Models\User;
use App\Services\ShopInventoryService;
use App\Services\ShopPosService;
use App\Support\Code128Barcode;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\View\View;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ShopPosController extends Controller
{
    private function ensureShopOwner(Request $request): User
    {
        /** @var User|null $user */
        $user = $request->user();
        abort_unless($user && $user->isShopOwner(), 403, 'Only shop owner accounts can access this portal.');

        return $user;
    }

    private function publicUrl(?string $path): ?string
    {
        return \App\Support\MediaStorage::url($path);
    }

    private function formatSale(ShopSale $sale, bool $withBarcode = false): array
    {
        $payload = [
            'id' => $sale->id,
            'bill_number' => $sale->bill_number,
            'customer_name' => $sale->customer_name,
            'customer_phone' => $sale->customer_phone,
            'payment_method' => $sale->payment_method,
            'subtotal' => (float) $sale->subtotal,
            'discount_amount' => (float) $sale->discount_amount,
            'total_amount' => (float) $sale->total_amount,
            'cost_total' => (float) $sale->cost_total,
            'profit_total' => (float) $sale->profit_total,
            'amount_tendered' => (float) $sale->amount_tendered,
            'change_amount' => (float) $sale->change_amount,
            'status' => $sale->status,
            'notes' => $sale->notes,
            'sold_at' => $sale->sold_at?->toIso8601String(),
            'sold_at_human' => $sale->sold_at?->format('M d, Y h:i A'),
            'receipt_url' => route('shop.pos.receipt', ['sale' => $sale->id]),
            'items' => $sale->items->map(fn (ShopSaleItem $item) => [
                'id' => $item->id,
                'shop_product_id' => $item->shop_product_id,
                'product_code' => $item->product_code,
                'barcode' => $item->barcode,
                'product_name' => $item->product_name,
                'sold_as_sub_unit' => (bool) $item->sold_as_sub_unit,
                'sold_as_pack' => (bool) $item->sold_as_pack,
                'unit_label' => $item->unit_label ?: 'Unit',
                'quantity' => (float) $item->quantity,
                'unit_price' => (float) $item->unit_price,
                'unit_cost' => (float) $item->unit_cost,
                'discount_amount' => (float) $item->discount_amount,
                'line_total' => (float) $item->line_total,
                'line_cost' => (float) $item->line_cost,
                'line_profit' => (float) $item->line_profit,
            ])->values()->all(),
        ];

        if ($withBarcode) {
            $payload['barcode_svg'] = Code128Barcode::toSvg($sale->bill_number, 46, 1.5);
        }

        return $payload;
    }

    public function products(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);

        app(ShopInventoryService::class)->backfillDeliveredOrdersForUser($user);

        $products = ShopProduct::where('user_id', $user->id)
            ->orderBy('name')
            ->get()
            ->map(fn (ShopProduct $sp) => [
                'id' => $sp->id,
                'name' => $sp->name,
                'product_code' => $sp->product_code,
                'barcode' => $sp->barcode,
                'category_name' => $sp->category_name ?: 'General',
                'brand_name' => $sp->brand_name,
                'size_with_dimension' => $sp->size_with_dimension ?: '',
                'base_unit_label' => $sp->resolvedBaseUnitLabel(),
                'image' => $this->publicUrl($sp->image),
                'stock_quantity' => (float) $sp->stock_quantity,
                'stock_breakdown' => $sp->formatStockBreakdown(),
                'retail_price' => (float) $sp->retail_price,
                'discount_per_item' => (float) $sp->discount_per_item,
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
                'last_buying_cost' => (float) $sp->last_buying_cost,
                'low_stock_alert' => (float) $sp->low_stock_alert,
            ])
            ->values();

        return response()->json([
            'ok' => true,
            'products' => $products,
        ]);
    }

    public function storeSale(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);

        $validated = $request->validate([
            'customer_name' => ['nullable', 'string', 'max:120'],
            'customer_phone' => ['nullable', 'string', 'max:30'],
            'payment_method' => ['required', Rule::in([
                ShopSale::METHOD_CASH,
                ShopSale::METHOD_CARD,
                ShopSale::METHOD_BANK_TRANSFER,
                ShopSale::METHOD_CREDIT,
            ])],
            'discount_amount' => ['nullable', 'numeric', 'min:0'],
            'amount_tendered' => ['nullable', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:500'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.shop_product_id' => ['required', 'integer', 'exists:shop_products,id'],
            'items.*.sold_as_sub_unit' => ['nullable', 'boolean'],
            'items.*.sold_as_pack' => ['nullable', 'boolean'],
            'items.*.quantity' => ['required', 'numeric', 'min:0.001'],
            'items.*.unit_price' => ['required', 'numeric', 'min:0'],
            'items.*.discount_amount' => ['nullable', 'numeric', 'min:0'],
        ]);

        try {
            $sale = app(ShopPosService::class)->createSale($user, $validated);
        } catch (RuntimeException $e) {
            return response()->json([
                'ok' => false,
                'message' => $e->getMessage(),
            ], 422);
        }

        return response()->json([
            'ok' => true,
            'message' => "Bill {$sale->bill_number} completed successfully!",
            'sale' => $this->formatSale($sale, withBarcode: true),
        ], 201);
    }

    public function sales(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);

        $query = ShopSale::where('user_id', $user->id)
            ->with('items')
            ->latest('sold_at')
            ->latest('id');

        if ($request->filled('search')) {
            $q = trim((string) $request->string('search'));
            $query->where(function ($sub) use ($q): void {
                $sub->where('bill_number', 'like', "%{$q}%")
                    ->orWhere('customer_name', 'like', "%{$q}%")
                    ->orWhere('customer_phone', 'like', "%{$q}%")
                    ->orWhereHas('items', function ($itemQ) use ($q): void {
                        $itemQ->where('product_name', 'like', "%{$q}%")
                            ->orWhere('product_code', 'like', "%{$q}%")
                            ->orWhere('barcode', 'like', "%{$q}%");
                    });
            });
        }

        if ($request->filled('status') && $request->string('status')->toString() !== 'all') {
            $query->where('status', $request->string('status')->toString());
        }

        if ($request->filled('payment_method') && $request->string('payment_method')->toString() !== 'all') {
            $query->where('payment_method', $request->string('payment_method')->toString());
        }

        if ($request->filled('date_from')) {
            $query->whereDate('sold_at', '>=', $request->string('date_from')->toString());
        }

        if ($request->filled('date_to')) {
            $query->whereDate('sold_at', '<=', $request->string('date_to')->toString());
        }

        $sales = $query->limit(150)->get();

        $allCompleted = ShopSale::where('user_id', $user->id)
            ->where('status', ShopSale::STATUS_COMPLETED);

        $todayCompleted = (clone $allCompleted)->whereDate('sold_at', today());

        return response()->json([
            'ok' => true,
            'summary' => [
                'today_bills' => (clone $todayCompleted)->count(),
                'today_revenue' => round((float) (clone $todayCompleted)->sum('total_amount'), 2),
                'today_profit' => round((float) (clone $todayCompleted)->sum('profit_total'), 2),
                'total_bills' => (clone $allCompleted)->count(),
                'total_revenue' => round((float) (clone $allCompleted)->sum('total_amount'), 2),
                'total_profit' => round((float) (clone $allCompleted)->sum('profit_total'), 2),
            ],
            'sales' => $sales->map(fn (ShopSale $s) => $this->formatSale($s, withBarcode: false))->values()->all(),
        ]);
    }

    public function lookupBill(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        $billNo = \App\Support\BarcodeNormalizer::clean((string) $request->query('bill_number', '')) ?? '';

        if ($billNo === '') {
            return response()->json([
                'ok' => false,
                'message' => 'Enter or scan a bill barcode number to look up.',
            ], 422);
        }

        $sale = ShopSale::where('user_id', $user->id)
            ->whereRaw('LOWER(bill_number) = ?', [strtolower($billNo)])
            ->with('items')
            ->first();

        if (! $sale) {
            return response()->json([
                'ok' => false,
                'message' => "No bill found matching \"{$billNo}\".",
            ], 404);
        }

        return response()->json([
            'ok' => true,
            'sale' => $this->formatSale($sale, withBarcode: true),
        ]);
    }

    public function voidSale(Request $request, ShopSale $sale): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        abort_unless($sale->user_id === $user->id, 403);

        $validated = $request->validate([
            'restock' => ['nullable', 'boolean'],
            'reason' => ['nullable', 'string', 'max:255'],
        ]);

        try {
            $updated = app(ShopPosService::class)->voidSale(
                $user,
                $sale,
                (bool) ($validated['restock'] ?? true),
                $validated['reason'] ?? null,
            );
        } catch (RuntimeException $e) {
            return response()->json([
                'ok' => false,
                'message' => $e->getMessage(),
            ], 422);
        }

        return response()->json([
            'ok' => true,
            'message' => "Bill {$updated->bill_number} has been voided.",
            'sale' => $this->formatSale($updated, withBarcode: true),
        ]);
    }

    public function receipt(Request $request, ShopSale $sale): View
    {
        $user = $this->ensureShopOwner($request);
        abort_unless($sale->user_id === $user->id, 403);

        $sale->load('items');

        $primaryShop = Shop::where('user_id', $user->id)
            ->orWhereRaw('LOWER(email) = ?', [strtolower($user->email)])
            ->orderByRaw("CASE WHEN status = 'approved' THEN 0 ELSE 1 END")
            ->first();

        $rawLayout = (string) $request->query('layout', 'thermal');
        $layout = in_array($rawLayout, ['a4', 'thermal58', 'thermal'], true) ? $rawLayout : 'thermal';

        return view('shop.pos-receipt', [
            'sale' => $sale,
            'user' => $user,
            'shop' => $primaryShop,
            'shopLogoUrl' => $this->publicUrl($primaryShop?->shop_logo),
            'barcodeSvg' => Code128Barcode::toSvg($sale->bill_number, 54, 1.7),
            'layout' => $layout,
            'showLogo' => $request->query('logo', '1') !== '0',
            'showBarcode' => $request->query('barcode', '1') !== '0',
            'footerMessage' => trim((string) $request->query('footer', '')) ?: 'Thank you for shopping with us!',
            'autoPrint' => $request->boolean('print'),
        ]);
    }

    public function accounts(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        [$from, $to, $period] = $this->resolvePeriod($request);

        $data = $this->buildAccountsData($user, $from, $to, $period);

        return response()->json([
            'ok' => true,
            ...$data,
        ]);
    }

    public function storeExpense(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);

        $validated = $request->validate([
            'category' => ['required', Rule::in(array_keys(ShopExpense::CATEGORIES))],
            'title' => ['required', 'string', 'min:2', 'max:160'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'payment_method' => ['required', Rule::in(['cash', 'bank_transfer', 'card'])],
            'expense_date' => ['required', 'date'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $expense = ShopExpense::create([
            'user_id' => $user->id,
            'category' => $validated['category'],
            'title' => trim($validated['title']),
            'amount' => round((float) $validated['amount'], 2),
            'payment_method' => $validated['payment_method'],
            'expense_date' => $validated['expense_date'],
            'notes' => filled($validated['notes'] ?? null) ? trim((string) $validated['notes']) : null,
        ]);

        return response()->json([
            'ok' => true,
            'message' => "Expense {$expense->expense_ref} recorded.",
            'expense' => $expense,
        ], 201);
    }

    public function deleteExpense(Request $request, ShopExpense $expense): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        abort_unless($expense->user_id === $user->id, 403);

        $expense->delete();

        return response()->json([
            'ok' => true,
            'message' => 'Expense deleted.',
        ]);
    }

    public function credits(Request $request): JsonResponse
    {
        $user = $this->ensureShopOwner($request);

        return response()->json([
            'ok' => true,
            ...$this->buildCustomerCreditsPayload($user),
        ]);
    }

    public function settleCredit(Request $request, ShopSale $sale): JsonResponse
    {
        $user = $this->ensureShopOwner($request);
        abort_unless($sale->user_id === $user->id, 403);

        if ($sale->payment_method !== ShopSale::METHOD_CREDIT || $sale->status !== ShopSale::STATUS_COMPLETED) {
            return response()->json([
                'ok' => false,
                'message' => 'Only completed credit POS bills can be settled.',
            ], 422);
        }

        $due = $sale->credit_balance_due;
        if ($due <= 0.009) {
            return response()->json([
                'ok' => false,
                'message' => 'This credit bill is already fully settled.',
            ], 422);
        }

        $validated = $request->validate([
            'amount' => ['nullable', 'numeric', 'min:0.01'],
            'payment_method' => ['required', Rule::in([
                ShopSale::METHOD_CASH,
                ShopSale::METHOD_CARD,
                ShopSale::METHOD_BANK_TRANSFER,
            ])],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);

        $payAmount = isset($validated['amount']) && $validated['amount'] !== ''
            ? min($due, round((float) $validated['amount'], 2))
            : $due;

        $newPaid = round((float) $sale->credit_paid_amount + $payAmount, 2);
        $isSettled = ($sale->total_amount - $newPaid) <= 0.009;

        $noteAppend = 'Credit payment LKR ' . number_format($payAmount, 2) . ' (' . strtoupper(str_replace('_', ' ', $validated['payment_method'])) . ')'
            . (filled($validated['notes'] ?? null) ? ': ' . trim((string) $validated['notes']) : '');

        $sale->update([
            'credit_paid_amount' => $newPaid,
            'credit_settled_at' => $isSettled ? now() : $sale->credit_settled_at,
            'credit_payment_method' => $validated['payment_method'],
            'notes' => trim(implode(' | ', array_filter([$sale->notes, $noteAppend]))),
        ]);

        return response()->json([
            'ok' => true,
            'message' => $isSettled
                ? "Credit bill {$sale->bill_number} marked as fully paid!"
                : "Recorded LKR " . number_format($payAmount, 2) . " towards {$sale->bill_number}.",
            'sale' => $this->formatSale($sale->fresh('items')),
        ]);
    }

    private function buildCustomerCreditsPayload(User $user): array
    {
        $creditBills = ShopSale::where('user_id', $user->id)
            ->where('payment_method', ShopSale::METHOD_CREDIT)
            ->where('status', ShopSale::STATUS_COMPLETED)
            ->orderByDesc('sold_at')
            ->limit(100)
            ->get();

        $formatted = $creditBills->map(fn (ShopSale $s) => [
            'id' => $s->id,
            'bill_number' => $s->bill_number,
            'customer_name' => $s->customer_name ?: 'Walk-in Customer',
            'customer_phone' => $s->customer_phone,
            'total_amount' => (float) $s->total_amount,
            'credit_paid_amount' => (float) $s->credit_paid_amount,
            'balance_due' => $s->credit_balance_due,
            'credit_status' => $s->credit_status,
            'credit_payment_method' => $s->credit_payment_method,
            'sold_at_human' => $s->sold_at?->format('M d, Y h:i A'),
            'settled_at_human' => $s->credit_settled_at?->format('M d, Y h:i A'),
        ])->values();

        return [
            'total_receivable' => round((float) $formatted->sum('balance_due'), 2),
            'unpaid_count' => $formatted->where('balance_due', '>', 0)->count(),
            'bills' => $formatted->all(),
        ];
    }

    public function exportAccountsCsv(Request $request): StreamedResponse
    {
        $user = $this->ensureShopOwner($request);
        [$from, $to, $period] = $this->resolvePeriod($request);
        $data = $this->buildAccountsData($user, $from, $to, $period);

        $filename = 'bee2bix-shop-accounts-' . now()->format('Y-m-d') . '.csv';

        return response()->streamDownload(function () use ($data): void {
            $handle = fopen('php://output', 'w');

            fputcsv($handle, ['Bee2Bix Shop Accounts Statement', $data['period_label']]);
            fputcsv($handle, []);
            fputcsv($handle, ['Metric', 'Amount (LKR)']);
            fputcsv($handle, ['POS Sales Revenue', $data['pnl']['pos_revenue']]);
            fputcsv($handle, ['Cost of Goods Sold (COGS)', $data['pnl']['cogs']]);
            fputcsv($handle, ['Gross Profit', $data['pnl']['gross_profit']]);
            fputcsv($handle, ['Shop Operating Expenses', $data['pnl']['total_expenses']]);
            fputcsv($handle, ['Net Profit', $data['pnl']['net_profit']]);
            fputcsv($handle, ['Cash Sales', $data['cashflow']['cash_sales']]);
            fputcsv($handle, ['Cash Expenses', $data['cashflow']['cash_expenses']]);
            fputcsv($handle, ['Distributor Payments (All)', $data['wholesale']['payments_approved']]);
            fputcsv($handle, ['Outstanding Distributor Credit Payable', $data['wholesale']['outstanding_payable']]);
            fputcsv($handle, []);

            fputcsv($handle, ['Date', 'Direction', 'Category', 'Reference', 'Description', 'Method', 'Amount (LKR)']);
            foreach ($data['ledger'] as $row) {
                fputcsv($handle, [
                    $row['date'],
                    strtoupper($row['direction']),
                    $row['category'],
                    $row['reference'],
                    $row['description'],
                    strtoupper(str_replace('_', ' ', (string) $row['payment_method'])),
                    $row['direction'] === 'in' ? $row['amount'] : -$row['amount'],
                ]);
            }

            fclose($handle);
        }, $filename, [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }

    /**
     * @return array{0: ?Carbon, 1: ?Carbon, 2: string}
     */
    private function resolvePeriod(Request $request): array
    {
        $period = (string) $request->query('period', 'month');

        if ($period === 'today') {
            return [now()->startOfDay(), now()->endOfDay(), 'today'];
        }
        if ($period === 'week') {
            return [now()->startOfWeek(), now()->endOfDay(), 'week'];
        }
        if ($period === 'month') {
            return [now()->startOfMonth(), now()->endOfDay(), 'month'];
        }
        if ($period === 'custom' && $request->filled('from') && $request->filled('to')) {
            return [
                Carbon::parse($request->query('from'))->startOfDay(),
                Carbon::parse($request->query('to'))->endOfDay(),
                'custom',
            ];
        }

        return [null, null, 'all'];
    }

    private function buildAccountsData(User $user, ?Carbon $from, ?Carbon $to, string $period): array
    {
        $salesQuery = ShopSale::where('user_id', $user->id)
            ->where('status', ShopSale::STATUS_COMPLETED);
        $expensesQuery = ShopExpense::where('user_id', $user->id);

        if ($from && $to) {
            $salesQuery->whereBetween('sold_at', [$from, $to]);
            $expensesQuery
                ->whereDate('expense_date', '>=', $from->toDateString())
                ->whereDate('expense_date', '<=', $to->toDateString());
        }

        $sales = $salesQuery->orderByDesc('sold_at')->get();
        $expenses = $expensesQuery->orderByDesc('expense_date')->orderByDesc('id')->get();

        // Wholesale shops, orders & payments
        $shops = Shop::where('user_id', $user->id)
            ->orWhereRaw('LOWER(email) = ?', [strtolower($user->email)])
            ->get();
        $shopIds = $shops->pluck('id')->all();

        $distOrdersQuery = Order::whereIn('shop_id', $shopIds)
            ->where('status', '!=', Order::STATUS_CANCELLED);
        $distPaymentsQuery = ShopPayment::whereIn('shop_id', $shopIds)
            ->with('distributor');

        if ($from && $to) {
            $distOrdersQuery->whereBetween('created_at', [$from, $to]);
            $distPaymentsQuery
                ->whereDate('payment_date', '>=', $from->toDateString())
                ->whereDate('payment_date', '<=', $to->toDateString());
        }

        $distOrdersTotal = round((float) $distOrdersQuery->sum('total_amount'), 2);
        $distPayments = $distPaymentsQuery->orderByDesc('payment_date')->orderByDesc('id')->get();

        $distPaymentsApproved = round((float) $distPayments->where('status', ShopPayment::STATUS_APPROVED)->sum('amount'), 2);
        $distPaymentsPending = round((float) $distPayments->where('status', ShopPayment::STATUS_PENDING)->sum('amount'), 2);
        $distCashPaid = round((float) $distPayments->where('status', ShopPayment::STATUS_APPROVED)->where('payment_method', 'cash')->sum('amount'), 2);
        $outstandingPayable = round((float) $shops->sum('credit_balance'), 2);

        // P&L calculations
        $posRevenue = round((float) $sales->sum('total_amount'), 2);
        $cogs = round((float) $sales->sum('cost_total'), 2);
        $grossProfit = round($posRevenue - $cogs, 2);
        $totalExpenses = round((float) $expenses->sum('amount'), 2);
        $netProfit = round($grossProfit - $totalExpenses, 2);
        $grossMarginPct = $posRevenue > 0 ? round(($grossProfit / $posRevenue) * 100, 1) : 0.0;

        // Cashflow breakdown
        $cashSales = round((float) $sales->where('payment_method', ShopSale::METHOD_CASH)->sum('total_amount'), 2);
        $cardSales = round((float) $sales->where('payment_method', ShopSale::METHOD_CARD)->sum('total_amount'), 2);
        $bankSales = round((float) $sales->where('payment_method', ShopSale::METHOD_BANK_TRANSFER)->sum('total_amount'), 2);
        $creditSales = round((float) $sales->where('payment_method', ShopSale::METHOD_CREDIT)->sum('total_amount'), 2);
        $cashExpenses = round((float) $expenses->where('payment_method', 'cash')->sum('amount'), 2);
        $netCashFlow = round($cashSales - $cashExpenses - $distCashPaid, 2);

        // Daily breakdown
        $dailyMap = [];
        foreach ($sales as $s) {
            $d = $s->sold_at?->format('Y-m-d') ?? now()->toDateString();
            if (! isset($dailyMap[$d])) {
                $dailyMap[$d] = ['date' => $d, 'bills_count' => 0, 'revenue' => 0.0, 'cogs' => 0.0, 'gross_profit' => 0.0, 'expenses' => 0.0, 'net_profit' => 0.0];
            }
            $dailyMap[$d]['bills_count']++;
            $dailyMap[$d]['revenue'] += (float) $s->total_amount;
            $dailyMap[$d]['cogs'] += (float) $s->cost_total;
            $dailyMap[$d]['gross_profit'] += (float) $s->profit_total;
        }
        foreach ($expenses as $e) {
            $d = $e->expense_date?->format('Y-m-d') ?? now()->toDateString();
            if (! isset($dailyMap[$d])) {
                $dailyMap[$d] = ['date' => $d, 'bills_count' => 0, 'revenue' => 0.0, 'cogs' => 0.0, 'gross_profit' => 0.0, 'expenses' => 0.0, 'net_profit' => 0.0];
            }
            $dailyMap[$d]['expenses'] += (float) $e->amount;
        }
        krsort($dailyMap);
        $dailySummary = collect($dailyMap)->take(15)->map(function (array $row): array {
            $row['revenue'] = round($row['revenue'], 2);
            $row['cogs'] = round($row['cogs'], 2);
            $row['gross_profit'] = round($row['gross_profit'], 2);
            $row['expenses'] = round($row['expenses'], 2);
            $row['net_profit'] = round($row['gross_profit'] - $row['expenses'], 2);

            return $row;
        })->values()->all();

        // Unified Ledger (POS Sales + Expenses + Approved Wholesale Payments)
        $ledger = collect();

        foreach ($sales as $s) {
            $ledger->push([
                'sort_ts' => $s->sold_at?->timestamp ?? 0,
                'date' => $s->sold_at?->format('M d, Y h:i A') ?? '',
                'direction' => 'in',
                'category' => 'POS Sale',
                'reference' => $s->bill_number,
                'description' => $s->customer_name ? "Walk-in Sale ({$s->customer_name})" : 'Retail POS Sale',
                'payment_method' => $s->payment_method,
                'amount' => (float) $s->total_amount,
            ]);
        }

        foreach ($expenses as $e) {
            $ledger->push([
                'sort_ts' => $e->expense_date?->timestamp ?? 0,
                'date' => $e->expense_date?->format('M d, Y') ?? '',
                'direction' => 'out',
                'category' => ShopExpense::CATEGORIES[$e->category] ?? ucfirst($e->category),
                'reference' => $e->expense_ref,
                'description' => $e->title,
                'payment_method' => $e->payment_method,
                'amount' => (float) $e->amount,
            ]);
        }

        foreach ($distPayments->where('status', ShopPayment::STATUS_APPROVED) as $p) {
            $ledger->push([
                'sort_ts' => $p->payment_date?->timestamp ?? 0,
                'date' => $p->payment_date?->format('M d, Y') ?? '',
                'direction' => 'out',
                'category' => 'Distributor Payment',
                'reference' => $p->payment_reference,
                'description' => 'Paid to ' . ($p->distributor?->business_name ?? 'Distributor'),
                'payment_method' => $p->payment_method,
                'amount' => (float) $p->amount,
            ]);
        }

        $sortedLedger = $ledger
            ->sortByDesc('sort_ts')
            ->take(100)
            ->map(function (array $row): array {
                unset($row['sort_ts']);

                return $row;
            })
            ->values()
            ->all();

        $periodLabel = match ($period) {
            'today' => 'Today (' . now()->format('M d, Y') . ')',
            'week' => 'This Week',
            'month' => now()->format('F Y'),
            'custom' => ($from?->format('M d, Y') ?? '') . ' – ' . ($to?->format('M d, Y') ?? ''),
            default => 'All Time',
        };

        return [
            'period' => $period,
            'period_label' => $periodLabel,
            'expense_categories' => ShopExpense::CATEGORIES,
            'pnl' => [
                'bills_count' => $sales->count(),
                'pos_revenue' => $posRevenue,
                'cogs' => $cogs,
                'gross_profit' => $grossProfit,
                'gross_margin_pct' => $grossMarginPct,
                'total_expenses' => $totalExpenses,
                'net_profit' => $netProfit,
            ],
            'cashflow' => [
                'cash_sales' => $cashSales,
                'card_sales' => $cardSales,
                'bank_sales' => $bankSales,
                'credit_sales' => $creditSales,
                'cash_expenses' => $cashExpenses,
                'cash_distributor_payments' => $distCashPaid,
                'net_cash_flow' => $netCashFlow,
            ],
            'wholesale' => [
                'orders_total' => $distOrdersTotal,
                'payments_approved' => $distPaymentsApproved,
                'payments_pending' => $distPaymentsPending,
                'outstanding_payable' => $outstandingPayable,
            ],
            'daily_summary' => $dailySummary,
            'expenses' => $expenses->map(fn (ShopExpense $e) => [
                'id' => $e->id,
                'expense_ref' => $e->expense_ref,
                'category' => $e->category,
                'category_label' => ShopExpense::CATEGORIES[$e->category] ?? ucfirst($e->category),
                'title' => $e->title,
                'amount' => (float) $e->amount,
                'payment_method' => $e->payment_method,
                'expense_date' => $e->expense_date?->format('Y-m-d'),
                'expense_date_human' => $e->expense_date?->format('M d, Y'),
                'notes' => $e->notes,
            ])->values()->all(),
            'ledger' => $sortedLedger,
            'customer_credits' => $this->buildCustomerCreditsPayload($user),
        ];
    }
}
