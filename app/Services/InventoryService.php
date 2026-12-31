<?php

namespace App\Services;

use App\Models\Grn;
use App\Models\GrnItem;
use App\Models\Order;
use App\Models\Product;
use App\Models\PurchaseOrder;
use App\Models\ShopPayment;
use App\Models\ShopProduct;
use App\Models\ShopProductLink;
use App\Models\ShopReturn;
use App\Models\ShopStockMovement;
use App\Models\StockBatch;
use App\Models\SupplierReturn;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class InventoryService
{
    /**
     * Finalize a newly created GRN: compute totals, create GRN-wise stock batches,
     * increment product stock, and mark linked Purchase Order as received.
     */
    public function finalizeGrn(Grn $grn): void
    {
        DB::transaction(function () use ($grn): void {
            $grn->load('items.product');

            $grandTotal = 0.0;

            foreach ($grn->items as $item) {
                $packagingType = $item->packaging_type ?: 'unit';
                $itemsPerPack = max(1.0, (float) ($item->items_per_pack ?: 1));
                $rawPackQty = (float) ($item->pack_quantity ?: 0);
                $rawTotalQty = (float) ($item->quantity ?: 0);

                if ($packagingType === 'unit' && $itemsPerPack <= 1.0 && $rawPackQty <= 1.0 && $rawTotalQty > 1.0) {
                    $packQty = $rawTotalQty;
                } else {
                    $packQty = $rawPackQty > 0 ? $rawPackQty : max(1.0, $rawTotalQty);
                }

                $totalItems = round($packQty * $itemsPerPack, 2);

                $unitPrice = (float) $item->unit_price;
                $packPrice = (float) $item->pack_price;

                if ($packPrice > 0 && $unitPrice <= 0) {
                    $unitPrice = round($packPrice / $itemsPerPack, 2);
                } elseif ($unitPrice > 0 && $packPrice <= 0) {
                    $packPrice = round($unitPrice * $itemsPerPack, 2);
                }

                $lineTotal = $packPrice > 0
                    ? round($packPrice * $packQty, 2)
                    : round($unitPrice * $totalItems, 2);

                $sellingUnitPrice = (float) ($item->selling_unit_price ?? 0);
                $sellingPackPrice = (float) ($item->selling_pack_price ?? 0);

                if ($packagingType === 'unit') {
                    $sellingPackPrice = $sellingUnitPrice;
                } else {
                    if ($sellingPackPrice > 0 && $sellingUnitPrice <= 0) {
                        $sellingUnitPrice = round($sellingPackPrice / $itemsPerPack, 2);
                    } elseif ($sellingUnitPrice > 0 && $sellingPackPrice <= 0) {
                        $sellingPackPrice = round($sellingUnitPrice * $itemsPerPack, 2);
                    }
                }

                $item->update([
                    'packaging_type' => $packagingType,
                    'pack_quantity' => $packQty,
                    'items_per_pack' => $itemsPerPack,
                    'pack_price' => $packPrice,
                    'unit_price' => $unitPrice,
                    'quantity' => $totalItems,
                    'total_price' => $lineTotal,
                    'selling_pack_price' => $sellingPackPrice,
                    'selling_unit_price' => $sellingUnitPrice,
                ]);

                $grandTotal += $lineTotal;

                if ($item->stockBatch()->exists()) {
                    continue;
                }

                StockBatch::create([
                    'distributor_id' => $grn->distributor_id,
                    'product_id' => $item->product_id,
                    'grn_id' => $grn->id,
                    'grn_item_id' => $item->id,
                    'supplier_id' => $grn->supplier_id,
                    'grn_invoice_no' => $grn->grn_invoice_no,
                    'received_date' => $grn->received_date ?? now()->toDateString(),
                    'expiry_date' => $item->expiry_date,
                    'packaging_type' => $packagingType,
                    'pack_quantity' => $packQty,
                    'items_per_pack' => $itemsPerPack,
                    'pack_cost' => $packPrice,
                    'unit_cost' => $unitPrice,
                    'selling_pack_price' => $sellingPackPrice,
                    'selling_unit_price' => $sellingUnitPrice,
                    'received_quantity' => $totalItems,
                    'remaining_quantity' => $totalItems,
                ]);

                if ($item->product) {
                    if ($sellingUnitPrice > 0 || $sellingPackPrice > 0) {
                        $item->product->update([
                            'wholesale_price' => $sellingUnitPrice,
                            'selling_packaging_type' => $packagingType,
                            'items_per_pack' => $itemsPerPack,
                            'pack_selling_price' => $sellingPackPrice,
                        ]);
                    }

                    $item->product->syncStockFromBatches();
                }
            }

            $grn->update(['total_amount' => round($grandTotal, 2)]);

            if ($grn->purchase_order_id) {
                PurchaseOrder::where('id', $grn->purchase_order_id)->update([
                    'status' => PurchaseOrder::STATUS_RECEIVED,
                ]);
            }
        });
    }

    /**
     * Accept a shop order: verify stock, deduct FIFO from stock batches,
     * update product stock, and update shop credit balance for credit orders.
     */
    public function acceptOrder(Order $order): void
    {
        DB::transaction(function () use ($order): void {
            if ($order->status !== Order::STATUS_PENDING) {
                throw new RuntimeException('Only pending orders can be accepted.');
            }

            $order->load(['items.product', 'shop']);

            if (! $order->stock_deducted) {
                foreach ($order->items as $item) {
                    $product = Product::lockForUpdate()->find($item->product_id);
                    $qtyNeeded = (float) $item->quantity;

                    if (! $product || (float) $product->stock_quantity < $qtyNeeded) {
                        $available = $product ? (float) $product->stock_quantity : 0;
                        throw new RuntimeException(
                            "Insufficient stock for {$item->product_name}. Needed: {$qtyNeeded}, Available: {$available}."
                        );
                    }
                }

                foreach ($order->items as $item) {
                    $this->deductStockFifo(
                        (int) $order->distributor_id,
                        (int) $item->product_id,
                        (float) $item->quantity,
                    );
                }
            }

            if ($order->payment_method === Order::PAYMENT_CREDIT && $order->shop) {
                $order->shop->increment('credit_balance', (float) $order->total_amount);
            }

            $order->update([
                'status' => Order::STATUS_ACCEPTED,
                'stock_deducted' => true,
                'accepted_at' => now(),
            ]);
        });
    }

    public function markReadyForDelivery(Order $order): void
    {
        $order->update([
            'status' => Order::STATUS_READY,
            'invoice_number' => $order->generateInvoiceNumber(),
            'ready_at' => now(),
        ]);
    }

    public function dispatchOrder(Order $order, ?int $salesRepId = null): string
    {
        $otp = str_pad((string) random_int(100000, 999999), 6, '0', STR_PAD_LEFT);

        $order->update([
            'status' => Order::STATUS_OUT_FOR_DELIVERY,
            'sales_rep_id' => $salesRepId ?? $order->sales_rep_id,
            'delivery_otp' => $otp,
            'dispatched_at' => now(),
        ]);

        return $otp;
    }

    public function confirmDelivery(Order $order, ?string $otp = null): void
    {
        $normalizedOtp = self::extractDeliveryOtp($otp);

        if (filled($normalizedOtp) && filled($order->delivery_otp) && $normalizedOtp !== (string) $order->delivery_otp) {
            throw new RuntimeException('Invalid delivery OTP or QR code entered.');
        }

        $updates = [
            'status' => Order::STATUS_DELIVERED,
            'delivered_at' => now(),
        ];

        if ($order->payment_method === Order::PAYMENT_COD) {
            $updates['payment_status'] = Order::PAYMENT_STATUS_PAID;
        }

        $order->update($updates);

        app(ShopInventoryService::class)->syncDeliveredOrder($order->fresh());
    }

    /**
     * Extracts the 6-digit OTP from either a raw OTP ("123456")
     * or a scanned QR payload ("BEE2BIX-DELIVERY|ORD-...|123456").
     */
    public static function extractDeliveryOtp(?string $input): string
    {
        $raw = trim((string) ($input ?? ''));
        if ($raw === '') {
            return '';
        }

        if (str_starts_with(strtoupper($raw), 'BEE2BIX-DELIVERY|')) {
            $parts = explode('|', $raw);
            return trim((string) end($parts));
        }

        return $raw;
    }

    /**
     * Cancel / Reject a wholesale order (pending, accepted, or ready_for_delivery).
     * Automatically restores FIFO warehouse stock and reverses shop credit balance if already accepted.
     */
    public function cancelOrder(Order $order, ?string $reason = null): void
    {
        DB::transaction(function () use ($order, $reason): void {
            $order = Order::with(['items.product', 'shop'])->lockForUpdate()->findOrFail($order->id);

            if (in_array($order->status, [Order::STATUS_DELIVERED, Order::STATUS_CANCELLED], true)) {
                throw new RuntimeException('Delivered or already cancelled orders cannot be cancelled.');
            }

            if ($order->status === Order::STATUS_OUT_FOR_DELIVERY) {
                throw new RuntimeException('Orders already Out for Delivery cannot be cancelled directly.');
            }

            if ($order->stock_deducted) {
                foreach ($order->items as $item) {
                    $qty = round((float) $item->quantity, 2);
                    if ($qty <= 0 || ! $item->product_id) {
                        continue;
                    }

                    $latestBatch = StockBatch::where('distributor_id', $order->distributor_id)
                        ->where('product_id', $item->product_id)
                        ->orderByDesc('received_date')
                        ->orderByDesc('id')
                        ->lockForUpdate()
                        ->first();

                    if ($latestBatch) {
                        $latestBatch->increment('remaining_quantity', $qty);
                        $latestBatch->product?->syncStockFromBatches();
                    } else {
                        $item->product?->increment('stock_quantity', $qty);
                    }
                }

                if ($order->payment_method === Order::PAYMENT_CREDIT && $order->shop) {
                    $restoredBalance = max(0, round((float) $order->shop->credit_balance - (float) $order->total_amount, 2));
                    $order->shop->update(['credit_balance' => $restoredBalance]);
                }
            }

            $cancelNote = trim(implode(' | ', array_filter([
                $order->notes,
                'CANCELLED: ' . (filled($reason) ? trim((string) $reason) : 'Order cancelled'),
            ])));

            $order->update([
                'status' => Order::STATUS_CANCELLED,
                'stock_deducted' => false,
                'notes' => $cancelNote,
            ]);
        });
    }

    /**
     * Deduct stock across a specific batch (if chosen) or FIFO batches for a Supplier Return.
     */
    public function applySupplierReturn(SupplierReturn $return): void
    {
        DB::transaction(function () use ($return): void {
            $qty = (float) $return->quantity;

            if ($return->stock_batch_id) {
                $batch = StockBatch::lockForUpdate()->find($return->stock_batch_id);
                if (! $batch || (float) $batch->remaining_quantity < $qty) {
                    throw new RuntimeException('Selected GRN batch does not have enough remaining quantity for this return.');
                }

                $batch->update([
                    'remaining_quantity' => max(0, round((float) $batch->remaining_quantity - $qty, 2)),
                ]);
                $batch->product?->syncStockFromBatches();
            } else {
                $this->deductStockFifo(
                    (int) $return->distributor_id,
                    (int) $return->product_id,
                    $qty,
                );
            }
        });
    }

    /**
     * Approve a Shop Return: optionally restock resellable goods and reduce shop credit balance.
     */
    public function approveShopReturn(ShopReturn $return, bool $restock = false): void
    {
        DB::transaction(function () use ($return, $restock): void {
            if ($return->status === ShopReturn::STATUS_APPROVED) {
                return;
            }

            if ($restock && $return->condition === ShopReturn::CONDITION_RESELLABLE) {
                $latestBatch = StockBatch::where('distributor_id', $return->distributor_id)
                    ->where('product_id', $return->product_id)
                    ->latest('received_date')
                    ->first();

                if ($latestBatch) {
                    $latestBatch->increment('remaining_quantity', (float) $return->quantity);
                    $latestBatch->product?->syncStockFromBatches();
                } else {
                    $return->product?->increment('stock_quantity', (float) $return->quantity);
                }
            }

            if ($return->shop && (float) $return->total_amount > 0) {
                $newBalance = max(0, round((float) $return->shop->credit_balance - (float) $return->total_amount, 2));
                $return->shop->update(['credit_balance' => $newBalance]);
            }

            $return->update([
                'status' => ShopReturn::STATUS_APPROVED,
                'restocked' => $restock && $return->condition === ShopReturn::CONDITION_RESELLABLE,
            ]);

            // Auto-deduct returned quantity from the Shop Owner's own shelf inventory (if present)
            $this->deductApprovedReturnFromShopInventory($return);
        });
    }

    private function deductApprovedReturnFromShopInventory(ShopReturn $return): void
    {
        $return->loadMissing(['shop', 'product']);
        $shop = $return->shop;
        $shopUserId = $shop?->user_id;

        if (! $shopUserId && filled($shop?->email)) {
            $shopUserId = User::whereRaw('LOWER(email) = ?', [strtolower(trim((string) $shop->email))])
                ->where('role', User::ROLE_SHOP_OWNER)
                ->value('id');
        }

        if (! $shopUserId || ! $return->product_id) {
            return;
        }

        $shopProduct = ShopProductLink::where('user_id', $shopUserId)
            ->where('distributor_product_id', $return->product_id)
            ->first()?->shopProduct;

        if (! $shopProduct && filled($return->product?->barcode)) {
            $shopProduct = ShopProduct::where('user_id', $shopUserId)
                ->where('barcode', trim((string) $return->product->barcode))
                ->first();
        }

        if (! $shopProduct) {
            return;
        }

        $available = round((float) $shopProduct->batches()->sum('remaining_quantity'), 4);
        $qtyToDeduct = min($available, round((float) $return->quantity, 4));
        if ($qtyToDeduct < 0.01) {
            return;
        }

        app(ShopInventoryService::class)->recordMovement(
            $shopProduct,
            ShopStockMovement::TYPE_RETURN_OUT,
            $qtyToDeduct,
            (float) $return->unit_price,
            "Approved return {$return->return_no} ({$return->condition})",
        );
    }

    /**
     * Approve a Shop Payment and automatically deduct from the shop's credit balance.
     */
    public function approveShopPayment(ShopPayment $payment, ?User $approver = null): void
    {
        DB::transaction(function () use ($payment, $approver): void {
            if ($payment->status === ShopPayment::STATUS_APPROVED) {
                return;
            }

            $payment->load(['shop', 'order']);

            if ($payment->shop) {
                $newBalance = max(0, round((float) $payment->shop->credit_balance - (float) $payment->amount, 2));
                $payment->shop->update(['credit_balance' => $newBalance]);
            }

            if ($payment->order) {
                $approvedTotal = (float) $payment->order->payments()
                    ->where('status', ShopPayment::STATUS_APPROVED)
                    ->sum('amount') + (float) $payment->amount;

                $payment->order->update([
                    'payment_status' => $approvedTotal >= (float) $payment->order->total_amount
                        ? Order::PAYMENT_STATUS_PAID
                        : Order::PAYMENT_STATUS_PARTIAL,
                ]);
            }

            $payment->update([
                'status' => ShopPayment::STATUS_APPROVED,
                'approved_by' => $approver?->id,
                'approved_at' => now(),
            ]);
        });
    }

    private function deductStockFifo(int $distributorId, int $productId, float $quantity): void
    {
        $remainingToDeduct = $quantity;

        $batches = StockBatch::where('distributor_id', $distributorId)
            ->where('product_id', $productId)
            ->where('remaining_quantity', '>', 0)
            ->orderBy('received_date')
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        foreach ($batches as $batch) {
            if ($remainingToDeduct <= 0) {
                break;
            }

            $available = (float) $batch->remaining_quantity;
            $take = min($available, $remainingToDeduct);

            $batch->update([
                'remaining_quantity' => round($available - $take, 2),
            ]);

            $remainingToDeduct = round($remainingToDeduct - $take, 2);
        }

        if ($remainingToDeduct > 0.0001) {
            throw new RuntimeException('Insufficient batch stock available to complete deduction.');
        }

        Product::find($productId)?->syncStockFromBatches();
    }
}
