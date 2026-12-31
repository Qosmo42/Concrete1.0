<?php

namespace App\Models;

use App\Models\Concerns\BelongsToDistributor;
use App\Services\ShopInventoryService;
use App\Support\BarcodeNormalizer;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Product extends Model
{
    use BelongsToDistributor;

    protected static function booted(): void
    {
        static::saving(function (Product $product): void {
            if ($product->isDirty('barcode')) {
                $product->barcode = BarcodeNormalizer::clean($product->barcode);
            }
        });

        static::updated(function (Product $product): void {
            if (! $product->wasChanged('barcode')) {
                return;
            }

            $oldBarcode = $product->getOriginal('barcode');

            app(ShopInventoryService::class)->syncDistributorProductBarcode(
                $product,
                is_string($oldBarcode) ? $oldBarcode : null,
            );
        });
    }

    protected $fillable = [
        'distributor_id',
        'product_category_id',
        'brand_id',
        'measurement_id',
        'barcode',
        'product_code',
        'name',
        'product_size',
        'images',
        'description',
        'wholesale_price',
        'selling_packaging_type',
        'items_per_pack',
        'pack_selling_price',
        'discount_percentage',
        'stock_quantity',
        'reorder_level',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'images' => 'array',
            'wholesale_price' => 'decimal:2',
            'items_per_pack' => 'decimal:2',
            'pack_selling_price' => 'decimal:2',
            'discount_percentage' => 'decimal:2',
            'stock_quantity' => 'decimal:2',
            'reorder_level' => 'decimal:2',
            'is_active' => 'boolean',
        ];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(ProductCategory::class, 'product_category_id');
    }

    public function brand(): BelongsTo
    {
        return $this->belongsTo(Brand::class);
    }

    public function measurement(): BelongsTo
    {
        return $this->belongsTo(Measurement::class);
    }

    public function stockBatches(): HasMany
    {
        return $this->hasMany(StockBatch::class);
    }

    public function grnItems(): HasMany
    {
        return $this->hasMany(GrnItem::class);
    }

    public function orderItems(): HasMany
    {
        return $this->hasMany(OrderItem::class);
    }

    public function getSizeWithDimensionAttribute(): string
    {
        $parts = array_filter([
            $this->product_size,
            $this->measurement?->symbol,
        ], fn ($v) => filled($v));

        return implode(' ', $parts);
    }

    public function getNetWholesalePriceAttribute(): float
    {
        $price = (float) $this->wholesale_price;
        $discount = (float) $this->discount_percentage;

        return round($price * (1 - ($discount / 100)), 2);
    }

    public function getPrimaryImageAttribute(): ?string
    {
        $images = $this->images;

        return is_array($images) && count($images) > 0 ? $images[0] : null;
    }

    public function syncStockFromBatches(): void
    {
        $total = (float) $this->stockBatches()->sum('remaining_quantity');
        $this->update(['stock_quantity' => max(0, $total)]);
    }
}
