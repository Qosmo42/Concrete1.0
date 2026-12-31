<?php

namespace App\Services;

use App\Models\ShopProduct;
use App\Models\ShopSale;
use App\Models\ShopSaleItem;
use App\Models\ShopStockBatch;
use App\Models\ShopStockMovement;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class ShopPosService
{
    /**
     * Create a POS customer sale, deduct shelf stock FIFO across shop_stock_batches,
     * compute exact FIFO Cost of Goods Sold & Gross Profit, and log stock movements.
     *
     * @param  array{
     *   customer_name?: ?string,
     *   customer_phone?: ?string,
     *   payment_method: string,
     *   discount_amount?: float,
     *   amount_tendered?: float,
     *   notes?: ?string,
     *   items: array<int, array{
     *     shop_product_id: int,
     *     quantity: float,
     *     unit_price: float,
     *     discount_amount?: float
     *   }>
     * }  $payload
     */
    public function createSale(User $user, array $payload): ShopSale
    {
        return DB::transaction(function () use ($user, $payload): ShopSale {
            $billNumber = ShopSale::generateBillNumber($user->id);

            $subtotal = 0.0;
            $itemDiscountTotal = 0.0;
            $costTotal = 0.0;
            $linePayloads = [];

            // Lock all involved products first and compute exact base-unit deductions
            $productIds = collect($payload['items'])->pluck('shop_product_id')->map(fn ($v) => (int) $v)->unique()->all();

            /** @var array<int, ShopProduct> $lockedProducts */
            $lockedProducts = [];
            foreach ($productIds as $pid) {
                $shopProduct = ShopProduct::where('user_id', $user->id)
                    ->lockForUpdate()
                    ->find($pid);

                if (! $shopProduct) {
                    throw new RuntimeException('One or more selected products do not exist in your shop stock.');
                }

                $lockedProducts[$pid] = $shopProduct;
            }

            // Pre-validate total base-unit demand across lines (handles Card + Tablet on same bill!)
            $requestedBaseByProduct = [];
            $resolvedLines = [];

            foreach ($payload['items'] as $row) {
                $pid = (int) $row['shop_product_id'];
                $shopProduct = $lockedProducts[$pid];
                $soldAsPack = ! empty($row['sold_as_pack']) && $shopProduct->hasPackSale();
                $soldAsSubUnit = ! $soldAsPack && ! empty($row['sold_as_sub_unit']) && $shopProduct->hasSubUnit();

                $displayQty = round((float) $row['quantity'], 4);
                if ($soldAsPack) {
                    $packRatio = max(1.0, (float) $shopProduct->units_per_pack);
                    $baseQty = round($displayQty * $packRatio, 4);
                    $unitLabel = trim((string) $shopProduct->pack_name);
                } elseif ($soldAsSubUnit) {
                    $ratio = max(1.0, (float) $shopProduct->sub_units_per_unit);
                    $baseQty = round($displayQty / $ratio, 4);
                    $unitLabel = trim((string) $shopProduct->sub_unit_name);
                } else {
                    $baseQty = $displayQty;
                    $unitLabel = $shopProduct->resolvedBaseUnitLabel();
                }

                $requestedBaseByProduct[$pid] = round(($requestedBaseByProduct[$pid] ?? 0.0) + $baseQty, 4);

                $resolvedLines[] = [
                    'product' => $shopProduct,
                    'sold_as_sub_unit' => $soldAsSubUnit,
                    'sold_as_pack' => $soldAsPack,
                    'unit_label' => $unitLabel,
                    'display_qty' => $displayQty,
                    'base_qty' => $baseQty,
                    'unit_price' => round(max(0, (float) $row['unit_price']), 2),
                    'discount_amount' => round(max(0, (float) ($row['discount_amount'] ?? 0)), 2),
                ];
            }

            foreach ($requestedBaseByProduct as $pid => $totalBaseNeeded) {
                $shopProduct = $lockedProducts[$pid];
                $available = round((float) $shopProduct->batches()->sum('remaining_quantity'), 4);
                if ($available + 0.0005 < $totalBaseNeeded) {
                    throw new RuntimeException(
                        "Insufficient shelf stock for {$shopProduct->name}. Available: {$shopProduct->formatStockBreakdown()}."
                    );
                }
            }

            foreach ($resolvedLines as $row) {
                /** @var ShopProduct $shopProduct */
                $shopProduct = $row['product'];
                $qty = $row['display_qty'];
                $baseQty = $row['base_qty'];
                $unitPrice = $row['unit_price'];
                $lineDiscount = $row['discount_amount'];

                $grossLine = round($qty * $unitPrice, 2);
                $lineDiscount = min($lineDiscount, $grossLine);
                $lineTotal = round($grossLine - $lineDiscount, 2);

                // Deduct FIFO in base units and calculate exact batch cost for this line
                $lineCost = $this->deductFifoAndComputeCost($shopProduct, $baseQty);
                $avgUnitCost = $qty > 0 ? round($lineCost / $qty, 2) : (float) $shopProduct->last_buying_cost;
                $lineProfit = round($lineTotal - $lineCost, 2);

                $subtotal += $grossLine;
                $itemDiscountTotal += $lineDiscount;
                $costTotal += $lineCost;

                $linePayloads[] = [
                    'shop_product_id' => $shopProduct->id,
                    'product_code' => $shopProduct->product_code,
                    'barcode' => $shopProduct->barcode,
                    'product_name' => $shopProduct->name,
                    'sold_as_sub_unit' => $row['sold_as_sub_unit'],
                    'sold_as_pack' => $row['sold_as_pack'],
                    'unit_label' => $row['unit_label'],
                    'quantity' => $qty,
                    'base_quantity' => $baseQty,
                    'unit_price' => $unitPrice,
                    'unit_cost' => $avgUnitCost,
                    'discount_amount' => $lineDiscount,
                    'line_total' => $lineTotal,
                    'line_cost' => $lineCost,
                    'line_profit' => $lineProfit,
                ];

                $qtyLabel = rtrim(rtrim(number_format($qty, 3, '.', ''), '0'), '.') . ' ' . $row['unit_label'];
                ShopStockMovement::create([
                    'user_id' => $user->id,
                    'shop_product_id' => $shopProduct->id,
                    'type' => ShopStockMovement::TYPE_SALE,
                    'quantity_change' => -$baseQty,
                    'unit_price' => $unitPrice,
                    'reference' => $billNumber,
                    'notes' => "POS Bill {$billNumber} ({$qtyLabel})"
                        . (filled($payload['customer_name'] ?? null) ? ' — ' . trim((string) $payload['customer_name']) : ''),
                ]);
            }

            foreach ($lockedProducts as $sp) {
                $sp->syncStockFromBatches();
            }

            $billExtraDiscount = round(max(0, (float) ($payload['discount_amount'] ?? 0)), 2);
            $afterItemDiscount = round($subtotal - $itemDiscountTotal, 2);
            $billExtraDiscount = min($billExtraDiscount, $afterItemDiscount);

            $totalDiscount = round($itemDiscountTotal + $billExtraDiscount, 2);
            $totalAmount = round(max(0, $subtotal - $totalDiscount), 2);
            $costTotal = round($costTotal, 2);
            $profitTotal = round($totalAmount - $costTotal, 2);

            $paymentMethod = $payload['payment_method'];
            $amountTendered = isset($payload['amount_tendered']) && $payload['amount_tendered'] !== ''
                ? round(max(0, (float) $payload['amount_tendered']), 2)
                : ($paymentMethod === ShopSale::METHOD_CREDIT ? 0.0 : $totalAmount);

            $changeAmount = $paymentMethod === ShopSale::METHOD_CASH
                ? round(max(0, $amountTendered - $totalAmount), 2)
                : 0.0;

            $sale = ShopSale::create([
                'user_id' => $user->id,
                'bill_number' => $billNumber,
                'customer_name' => filled($payload['customer_name'] ?? null) ? trim((string) $payload['customer_name']) : null,
                'customer_phone' => filled($payload['customer_phone'] ?? null) ? trim((string) $payload['customer_phone']) : null,
                'payment_method' => $paymentMethod,
                'subtotal' => round($subtotal, 2),
                'discount_amount' => $totalDiscount,
                'total_amount' => $totalAmount,
                'cost_total' => $costTotal,
                'profit_total' => $profitTotal,
                'amount_tendered' => $amountTendered,
                'change_amount' => $changeAmount,
                'status' => ShopSale::STATUS_COMPLETED,
                'notes' => filled($payload['notes'] ?? null) ? trim((string) $payload['notes']) : null,
                'sold_at' => now(),
            ]);

            foreach ($linePayloads as $line) {
                ShopSaleItem::create([
                    'shop_sale_id' => $sale->id,
                    ...$line,
                ]);
            }

            return $sale->load('items');
        });
    }

    /**
     * Void / refund a completed POS bill and optionally restock returned units into shelf stock.
     */
    public function voidSale(User $user, ShopSale $sale, bool $restock = true, ?string $reason = null): ShopSale
    {
        if ($sale->user_id !== $user->id) {
            throw new RuntimeException('Unauthorized access to this POS bill.');
        }

        if ($sale->status === ShopSale::STATUS_VOIDED) {
            throw new RuntimeException('This bill has already been voided.');
        }

        return DB::transaction(function () use ($user, $sale, $restock, $reason): ShopSale {
            $sale->load('items');

            if ($restock) {
                foreach ($sale->items as $item) {
                    if (! $item->shop_product_id) {
                        continue;
                    }

                    $shopProduct = ShopProduct::where('user_id', $user->id)
                        ->lockForUpdate()
                        ->find($item->shop_product_id);

                    if (! $shopProduct) {
                        continue;
                    }

                    $restockBaseQty = round((float) ($item->base_quantity ?: $item->quantity), 4);
                    $baseUnitCost = $restockBaseQty > 0
                        ? round((float) $item->line_cost / $restockBaseQty, 2)
                        : (float) $item->unit_cost;

                    ShopStockBatch::create([
                        'user_id' => $user->id,
                        'shop_product_id' => $shopProduct->id,
                        'distributor_id' => null,
                        'order_id' => null,
                        'order_item_id' => null,
                        'order_number' => 'REFUND-' . $sale->bill_number,
                        'distributor_name' => 'Customer Refund Restock',
                        'received_quantity' => $restockBaseQty,
                        'remaining_quantity' => $restockBaseQty,
                        'unit_cost' => $baseUnitCost,
                        'received_date' => now()->toDateString(),
                    ]);

                    ShopStockMovement::create([
                        'user_id' => $user->id,
                        'shop_product_id' => $shopProduct->id,
                        'type' => ShopStockMovement::TYPE_STOCK_IN,
                        'quantity_change' => $restockBaseQty,
                        'unit_price' => $baseUnitCost,
                        'reference' => $sale->bill_number,
                        'notes' => 'Void/Refund restock for ' . $sale->bill_number . ($reason ? " ({$reason})" : ''),
                    ]);

                    $shopProduct->syncStockFromBatches();
                }
            }

            $voidNote = trim(implode(' | ', array_filter([
                $sale->notes,
                'VOIDED: ' . ($reason ?: 'Customer refund / bill cancelled') . ($restock ? ' (Restocked)' : ''),
            ])));

            $sale->update([
                'status' => ShopSale::STATUS_VOIDED,
                'notes' => $voidNote,
            ]);

            return $sale->fresh('items');
        });
    }

    private function deductFifoAndComputeCost(ShopProduct $shopProduct, float $qtyNeeded): float
    {
        $remaining = $qtyNeeded;
        $totalCost = 0.0;

        $batches = $shopProduct->batches()
            ->where('remaining_quantity', '>', 0)
            ->orderBy('received_date')
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        foreach ($batches as $batch) {
            if ($remaining <= 0.0001) {
                break;
            }

            $available = (float) $batch->remaining_quantity;
            $take = min($available, $remaining);
            $left = round($available - $take, 4);
            if ($left < 0.0005) {
                $left = 0.0;
            }

            $batch->update([
                'remaining_quantity' => $left,
            ]);

            $totalCost += $take * (float) $batch->unit_cost;
            $remaining = round($remaining - $take, 4);
        }

        if ($remaining > 0.0005) {
            throw new RuntimeException("Insufficient batch stock available for {$shopProduct->name}.");
        }

        return round($totalCost, 2);
    }
}
