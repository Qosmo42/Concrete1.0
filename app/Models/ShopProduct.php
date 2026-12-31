<?php

namespace App\Models;

use App\Support\BarcodeNormalizer;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ShopProduct extends Model
{
    protected static function booted(): void
    {
        static::saving(function (ShopProduct $shopProduct): void {
            if ($shopProduct->isDirty('barcode')) {
                $shopProduct->barcode = BarcodeNormalizer::clean($shopProduct->barcode);
            }
        });
    }

    protected $fillable = [
        'user_id',
        'barcode',
        'product_code',
        'name',
        'category_name',
        'brand_name',
        'size_with_dimension',
        'base_unit_label',
        'image',
        'stock_quantity',
        'retail_price',
        'discount_per_item',
        'allow_sub_unit_sale',
        'sub_unit_name',
        'sub_units_per_unit',
        'sub_unit_retail_price',
        'sub_unit_discount',
        'allow_pack_sale',
        'pack_name',
        'units_per_pack',
        'pack_retail_price',
        'pack_discount',
        'last_buying_cost',
        'low_stock_alert',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'stock_quantity' => 'decimal:4',
            'retail_price' => 'decimal:2',
            'discount_per_item' => 'decimal:2',
            'allow_sub_unit_sale' => 'boolean',
            'sub_units_per_unit' => 'decimal:2',
            'sub_unit_retail_price' => 'decimal:2',
            'sub_unit_discount' => 'decimal:2',
            'allow_pack_sale' => 'boolean',
            'units_per_pack' => 'decimal:2',
            'pack_retail_price' => 'decimal:2',
            'pack_discount' => 'decimal:2',
            'last_buying_cost' => 'decimal:2',
            'low_stock_alert' => 'decimal:2',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function links(): HasMany
    {
        return $this->hasMany(ShopProductLink::class);
    }

    public function batches(): HasMany
    {
        return $this->hasMany(ShopStockBatch::class);
    }

    public function movements(): HasMany
    {
        return $this->hasMany(ShopStockMovement::class);
    }

    public function syncStockFromBatches(): void
    {
        $total = round(max(0.0, (float) $this->batches()->sum('remaining_quantity')), 4);
        if ($total < 0.0005) {
            $total = 0.0;
        }
        $this->update(['stock_quantity' => $total]);
    }

    public function hasSubUnit(): bool
    {
        return (bool) $this->allow_sub_unit_sale
            && filled($this->sub_unit_name)
            && (float) $this->sub_units_per_unit > 1.0;
    }

    public function hasPackSale(): bool
    {
        return (bool) $this->allow_pack_sale
            && filled($this->pack_name)
            && (float) $this->units_per_pack > 1.0;
    }

    public function resolvedBaseUnitLabel(): string
    {
        if (filled($this->base_unit_label)) {
            $trimmed = trim((string) $this->base_unit_label);
            // Avoid duplicate label like "9 Box + 28 box" when selling by Pack/Box on top of unit stock
            if ($this->hasPackSale() && strcasecmp($trimmed, trim((string) $this->pack_name)) === 0) {
                return 'Unit';
            }

            return $trimmed;
        }

        if ($this->hasPackSale()) {
            return 'Unit';
        }

        $sizeDim = trim((string) ($this->size_with_dimension ?? ''));
        // Only infer bulk/counting unit when size is literally 1 (e.g. "1 kg", "1 L", "1 card").
        // Never infer unit from packaged net sizes like "5 kg", "500 ml", or "400 g".
        if ($sizeDim !== '' && preg_match('/^(?:1(?:\.0+)?\s+)?(kg|l|card|box|pack|bottle|tin|strip|piece)$/i', $sizeDim, $m)) {
            return strtolower($m[1]) === 'l' ? 'L' : $m[1];
        }

        return 'Unit';
    }

    public function formatStockBreakdown(): string
    {
        $stock = max(0.0, (float) $this->stock_quantity);
        $baseLabel = $this->resolvedBaseUnitLabel();

        if ($this->hasSubUnit()) {
            $ratio = (int) round((float) $this->sub_units_per_unit);
            $subLabel = trim((string) $this->sub_unit_name);
            $totalSub = (int) round($stock * $ratio);
            $whole = $ratio > 0 ? intdiv($totalSub, $ratio) : 0;
            $rem = $ratio > 0 ? ($totalSub % $ratio) : 0;

            if ($whole > 0 && $rem > 0) {
                return "{$whole} {$baseLabel} + {$rem} {$subLabel}";
            }
            if ($whole > 0) {
                return "{$whole} {$baseLabel}";
            }
            if ($rem > 0) {
                return "{$rem} {$subLabel}";
            }

            return "0 {$baseLabel}";
        }

        if ($this->hasPackSale()) {
            $packSize = (float) $this->units_per_pack;
            $packLabel = trim((string) $this->pack_name);
            $wholePacks = $packSize > 0 ? (int) floor(($stock + 0.0001) / $packSize) : 0;
            $remUnits = round($stock - ($wholePacks * $packSize), 3);
            if ($remUnits < 0.001) {
                $remUnits = 0.0;
            }
            $remFmt = rtrim(rtrim(number_format($remUnits, 3, '.', ''), '0'), '.');

            if ($wholePacks > 0 && $remUnits > 0) {
                return "{$wholePacks} {$packLabel} + {$remFmt} {$baseLabel}";
            }
            if ($wholePacks > 0) {
                return "{$wholePacks} {$packLabel}";
            }
            if ($remUnits > 0) {
                return "{$remFmt} {$baseLabel}";
            }

            return "0 {$packLabel}";
        }

        $fmt = rtrim(rtrim(number_format($stock, 3, '.', ''), '0'), '.');

        if (strtolower($baseLabel) === 'unit') {
            return $fmt === '1' ? '1 unit' : "{$fmt} units";
        }

        return "{$fmt} {$baseLabel}";
    }

    public static function generateProductCode(int $userId): string
    {
        $seq = static::where('user_id', $userId)->count() + 1;
        $code = 'SHP-' . str_pad((string) $seq, 4, '0', STR_PAD_LEFT);

        while (static::where('user_id', $userId)->where('product_code', $code)->exists()) {
            $seq++;
            $code = 'SHP-' . str_pad((string) $seq, 4, '0', STR_PAD_LEFT);
        }

        return $code;
    }
}
