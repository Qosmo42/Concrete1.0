<?php

namespace App\Services;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Shop;
use App\Models\ShopProduct;
use App\Models\ShopProductLink;
use App\Models\ShopStockBatch;
use App\Models\ShopStockMovement;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class ShopInventoryService
{
    /**
     * Automatically add delivered order items into the Shop Owner's own master inventory
     * using 3-tier smart matching:
     *   1) Existing distributor_product_id link (remembers previous merges & deliveries)
     *   2) Exact barcode match across any distributor (auto-merges identical factory barcodes)
     *   3) Create a new ShopProduct + link (can later be 1-click merged if unbarcoded duplicate)
     */
    public function syncDeliveredOrder(Order $order): void
    {
        if ($order->status !== Order::STATUS_DELIVERED) {
            return;
        }

        if (ShopStockBatch::where('order_id', $order->id)->exists()) {
            return;
        }

        $order->loadMissing([
            'shop',
            'distributor',
            'items.product.category',
            'items.product.brand',
            'items.product.measurement',
        ]);

        $shopOwnerUserId = $this->resolveShopOwnerUserId($order->shop);
        if (! $shopOwnerUserId) {
            return;
        }

        DB::transaction(function () use ($order, $shopOwnerUserId): void {
            // Re-check inside lock/transaction for idempotency
            if (ShopStockBatch::where('order_id', $order->id)->exists()) {
                return;
            }

            $receivedDate = ($order->delivered_at ?? now())->toDateString();
            $distributorName = $order->distributor?->business_name ?? 'Distributor';

            foreach ($order->items as $item) {
                $qty = round((float) $item->quantity, 2);
                if ($qty <= 0) {
                    continue;
                }

                $netUnitCost = $qty > 0
                    ? round((float) $item->line_total / $qty, 2)
                    : (float) $item->unit_price;

                $shopProduct = $this->resolveOrCreateShopProduct(
                    $shopOwnerUserId,
                    $order,
                    $item,
                    $netUnitCost,
                );

                ShopStockBatch::create([
                    'user_id' => $shopOwnerUserId,
                    'shop_product_id' => $shopProduct->id,
                    'distributor_id' => $order->distributor_id,
                    'order_id' => $order->id,
                    'order_item_id' => $item->id,
                    'order_number' => $order->order_number,
                    'distributor_name' => $distributorName,
                    'received_quantity' => $qty,
                    'remaining_quantity' => $qty,
                    'unit_cost' => $netUnitCost,
                    'received_date' => $receivedDate,
                ]);

                ShopStockMovement::create([
                    'user_id' => $shopOwnerUserId,
                    'shop_product_id' => $shopProduct->id,
                    'type' => ShopStockMovement::TYPE_STOCK_IN,
                    'quantity_change' => $qty,
                    'unit_price' => $netUnitCost,
                    'reference' => $order->order_number,
                    'notes' => "Delivered from {$distributorName}",
                ]);

                $updates = ['last_buying_cost' => $netUnitCost];
                if (! $shopProduct->image && $item->product && is_array($item->product->images) && filled($item->product->images[0] ?? null)) {
                    $updates['image'] = $item->product->images[0];
                }
                if (blank($shopProduct->barcode) && filled($item->product?->barcode)) {
                    $candidateBarcode = trim((string) $item->product->barcode);
                    $taken = ShopProduct::where('user_id', $shopProduct->user_id)
                        ->where('id', '!=', $shopProduct->id)
                        ->where('barcode', $candidateBarcode)
                        ->exists();
                    if (! $taken) {
                        $updates['barcode'] = $candidateBarcode;
                    }
                }
                $shopProduct->update($updates);
                $shopProduct->syncStockFromBatches();
            }
        });
    }

    /**
     * Propagate a Distributor Product barcode update to all linked Shop Products
     * across connected retail shops without violating per-shop unique barcode constraints.
     */
    public function syncDistributorProductBarcode(Product $product, ?string $oldBarcode = null): int
    {
        $newBarcode = filled($product->barcode) ? trim((string) $product->barcode) : null;
        $oldTrimmed = filled($oldBarcode) ? trim((string) $oldBarcode) : null;

        if ($newBarcode === $oldTrimmed) {
            return 0;
        }

        $links = ShopProductLink::query()
            ->where('distributor_product_id', $product->id)
            ->with(['shopProduct' => fn ($q) => $q->withCount('links')])
            ->get();

        $updatedCount = 0;

        foreach ($links as $link) {
            $shopProduct = $link->shopProduct;
            if (! $shopProduct) {
                continue;
            }

            $currentBarcode = filled($shopProduct->barcode) ? trim((string) $shopProduct->barcode) : null;
            if ($currentBarcode === $newBarcode) {
                continue;
            }

            // Update if shop product still has the old distributor barcode, is blank,
            // or is linked exclusively to this single distributor product.
            $shouldUpdate = $currentBarcode === $oldTrimmed
                || $currentBarcode === null
                || (int) $shopProduct->links_count <= 1;

            if (! $shouldUpdate) {
                continue;
            }

            if ($newBarcode !== null) {
                $collision = ShopProduct::where('user_id', $shopProduct->user_id)
                    ->where('id', '!=', $shopProduct->id)
                    ->where('barcode', $newBarcode)
                    ->exists();

                if ($collision) {
                    continue;
                }
            }

            $shopProduct->update(['barcode' => $newBarcode]);
            $updatedCount++;
        }

        return $updatedCount;
    }

    /**
     * Backfill any already-delivered orders for a Shop Owner that predate Shop Inventory.
     */
    public function backfillDeliveredOrdersForUser(User $user): void
    {
        $shopIds = Shop::query()
            ->where(function ($q) use ($user): void {
                $q->where('user_id', $user->id)
                    ->orWhereRaw('LOWER(email) = ?', [strtolower($user->email)]);
            })
            ->pluck('id');

        if ($shopIds->isEmpty()) {
            return;
        }

        $syncedOrderIds = ShopStockBatch::where('user_id', $user->id)
            ->whereNotNull('order_id')
            ->distinct()
            ->pluck('order_id');

        $unsyncedOrders = Order::whereIn('shop_id', $shopIds)
            ->where('status', Order::STATUS_DELIVERED)
            ->when($syncedOrderIds->isNotEmpty(), fn ($q) => $q->whereNotIn('id', $syncedOrderIds))
            ->orderBy('delivered_at')
            ->orderBy('id')
            ->get();

        foreach ($unsyncedOrders as $order) {
            $this->syncDeliveredOrder($order);
        }
    }

    /**
     * Record a Sale / Stock-Out, Damage, or Manual Stock-In with FIFO batch deduction.
     */
    public function recordMovement(
        ShopProduct $shopProduct,
        string $type,
        float $quantity,
        ?float $unitPrice = null,
        ?string $notes = null,
    ): ShopStockMovement {
        $qty = round(abs($quantity), 2);
        if ($qty <= 0) {
            throw new RuntimeException('Quantity must be greater than zero.');
        }

        return DB::transaction(function () use ($shopProduct, $type, $qty, $unitPrice, $notes): ShopStockMovement {
            $shopProduct = ShopProduct::lockForUpdate()->findOrFail($shopProduct->id);

            $isStockIn = $type === ShopStockMovement::TYPE_STOCK_IN;

            if ($isStockIn) {
                $cost = $unitPrice !== null ? round($unitPrice, 2) : (float) $shopProduct->last_buying_cost;

                ShopStockBatch::create([
                    'user_id' => $shopProduct->user_id,
                    'shop_product_id' => $shopProduct->id,
                    'distributor_id' => null,
                    'order_id' => null,
                    'order_item_id' => null,
                    'order_number' => 'MANUAL-IN',
                    'distributor_name' => 'Manual Stock-In',
                    'received_quantity' => $qty,
                    'remaining_quantity' => $qty,
                    'unit_cost' => $cost,
                    'received_date' => now()->toDateString(),
                ]);

                if ($cost > 0) {
                    $shopProduct->update(['last_buying_cost' => $cost]);
                }

                $movement = ShopStockMovement::create([
                    'user_id' => $shopProduct->user_id,
                    'shop_product_id' => $shopProduct->id,
                    'type' => ShopStockMovement::TYPE_STOCK_IN,
                    'quantity_change' => $qty,
                    'unit_price' => $cost,
                    'reference' => 'MANUAL-IN',
                    'notes' => $notes ?: 'Manual stock addition',
                ]);

                $shopProduct->syncStockFromBatches();

                return $movement;
            }

            // Deduct FIFO across remaining batches (sale / damage / return_out / adjustment)
            $availableTotal = (float) $shopProduct->batches()->sum('remaining_quantity');
            if ($availableTotal + 0.0001 < $qty) {
                throw new RuntimeException(
                    'Insufficient shelf stock. Available: '
                    . rtrim(rtrim(number_format($availableTotal, 2, '.', ''), '0'), '.') . ' units.'
                );
            }

            $remainingToDeduct = $qty;
            $batches = $shopProduct->batches()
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

            $effectivePrice = $unitPrice !== null
                ? round($unitPrice, 2)
                : ($type === ShopStockMovement::TYPE_SALE ? (float) $shopProduct->retail_price : (float) $shopProduct->last_buying_cost);

            $movement = ShopStockMovement::create([
                'user_id' => $shopProduct->user_id,
                'shop_product_id' => $shopProduct->id,
                'type' => $type,
                'quantity_change' => -$qty,
                'unit_price' => $effectivePrice,
                'reference' => strtoupper($type),
                'notes' => $notes ?: match ($type) {
                    ShopStockMovement::TYPE_SALE => 'Daily shop sale',
                    ShopStockMovement::TYPE_DAMAGE => 'Damaged / expired stock write-off',
                    ShopStockMovement::TYPE_RETURN_OUT => 'Returned to distributor',
                    default => 'Stock-out adjustment',
                },
            ]);

            $shopProduct->syncStockFromBatches();

            return $movement;
        });
    }

    /**
     * Merge a duplicate ShopProduct ($source) into a master ShopProduct ($target).
     * Moves all batches, movements, and distributor product links so future deliveries
     * from BOTH distributors automatically combine under $target.
     */
    public function mergeProducts(ShopProduct $source, ShopProduct $target): ShopProduct
    {
        if ($source->id === $target->id) {
            throw new RuntimeException('Cannot merge a product into itself.');
        }

        if ($source->user_id !== $target->user_id) {
            throw new RuntimeException('Products must belong to the same shop owner.');
        }

        return DB::transaction(function () use ($source, $target): ShopProduct {
            $source = ShopProduct::lockForUpdate()->findOrFail($source->id);
            $target = ShopProduct::lockForUpdate()->findOrFail($target->id);

            $sourceName = $source->name;
            $sourceStock = (float) $source->stock_quantity;
            $sourceBarcode = $source->barcode;
            $sourceProductCode = $source->product_code;
            $sourceImage = $source->image;

            // Move batches, movements, and distributor links to target
            ShopStockBatch::where('shop_product_id', $source->id)
                ->update(['shop_product_id' => $target->id]);

            ShopStockMovement::where('shop_product_id', $source->id)
                ->update(['shop_product_id' => $target->id]);

            ShopProductLink::where('shop_product_id', $source->id)
                ->update(['shop_product_id' => $target->id]);

            // Delete source BEFORE adopting barcode/code so unique indexes never collide
            $source->delete();

            $targetUpdates = [];
            if (blank($target->barcode) && filled($sourceBarcode)) {
                $targetUpdates['barcode'] = $sourceBarcode;
            }
            if (blank($target->product_code) && filled($sourceProductCode)) {
                $targetUpdates['product_code'] = $sourceProductCode;
            }
            if (blank($target->image) && filled($sourceImage)) {
                $targetUpdates['image'] = $sourceImage;
            }
            if (! empty($targetUpdates)) {
                $target->update($targetUpdates);
            }

            ShopStockMovement::create([
                'user_id' => $target->user_id,
                'shop_product_id' => $target->id,
                'type' => ShopStockMovement::TYPE_MERGE,
                'quantity_change' => 0,
                'unit_price' => (float) $target->last_buying_cost,
                'reference' => 'MERGE',
                'notes' => "Merged \"{$sourceName}\" (" . rtrim(rtrim(number_format($sourceStock, 2, '.', ''), '0'), '.') . ' units) into this product',
            ]);

            $target->syncStockFromBatches();

            return $target->fresh();
        });
    }

    private function resolveOrCreateShopProduct(
        int $userId,
        Order $order,
        OrderItem $item,
        float $netUnitCost,
    ): ShopProduct {
        /** @var Product|null $distProduct */
        $distProduct = $item->product;

        // Tier 1: Existing distributor product link
        if ($distProduct) {
            $existingLink = ShopProductLink::where('user_id', $userId)
                ->where('distributor_product_id', $distProduct->id)
                ->first();

            if ($existingLink && $existingLink->shopProduct) {
                return $existingLink->shopProduct;
            }
        }

        // Tier 2: Exact factory barcode match across ANY distributor
        $barcode = filled($distProduct?->barcode) ? trim((string) $distProduct->barcode) : null;
        if ($barcode !== null) {
            $matchedByBarcode = ShopProduct::where('user_id', $userId)
                ->where('barcode', $barcode)
                ->first();

            if ($matchedByBarcode) {
                if ($distProduct) {
                    ShopProductLink::firstOrCreate(
                        [
                            'user_id' => $userId,
                            'distributor_product_id' => $distProduct->id,
                        ],
                        [
                            'shop_product_id' => $matchedByBarcode->id,
                            'distributor_id' => $order->distributor_id,
                        ],
                    );
                }

                return $matchedByBarcode;
            }
        }

        // Tier 3: Create a new ShopProduct in the Shop Owner's master stock
        $primaryImage = ($distProduct && is_array($distProduct->images) && filled($distProduct->images[0] ?? null))
            ? $distProduct->images[0]
            : null;

        $packType = strtolower(trim((string) ($distProduct?->selling_packaging_type ?? 'unit')));
        $itemsPerPack = (float) ($distProduct?->items_per_pack ?? 1);
        $autoPackEnabled = $packType !== '' && $packType !== 'unit' && $itemsPerPack > 1.0;

        $shopProduct = ShopProduct::create([
            'user_id' => $userId,
            'barcode' => $barcode,
            'product_code' => ShopProduct::generateProductCode($userId),
            'name' => $distProduct?->name ?: $item->product_name,
            'category_name' => $distProduct?->category?->name,
            'brand_name' => $distProduct?->brand?->name,
            'size_with_dimension' => $distProduct?->size_with_dimension ?: null,
            'base_unit_label' => $autoPackEnabled ? 'Unit' : null,
            'image' => $primaryImage,
            'stock_quantity' => 0,
            'retail_price' => 0,
            'allow_pack_sale' => $autoPackEnabled,
            'pack_name' => $autoPackEnabled ? ucfirst($packType) : null,
            'units_per_pack' => $autoPackEnabled ? round($itemsPerPack, 2) : 1,
            'pack_retail_price' => 0,
            'pack_discount' => 0,
            'last_buying_cost' => $netUnitCost,
            'low_stock_alert' => 5,
        ]);

        if ($distProduct) {
            ShopProductLink::create([
                'user_id' => $userId,
                'shop_product_id' => $shopProduct->id,
                'distributor_id' => $order->distributor_id,
                'distributor_product_id' => $distProduct->id,
            ]);
        }

        return $shopProduct;
    }

    private function resolveShopOwnerUserId(?Shop $shop): ?int
    {
        if (! $shop) {
            return null;
        }

        if ($shop->user_id) {
            return (int) $shop->user_id;
        }

        if (filled($shop->email)) {
            $user = User::whereRaw('LOWER(email) = ?', [strtolower(trim($shop->email))])
                ->where('role', User::ROLE_SHOP_OWNER)
                ->first();

            if ($user) {
                return (int) $user->id;
            }
        }

        return null;
    }
}
