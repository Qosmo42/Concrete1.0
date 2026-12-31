<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ShopSaleItem extends Model
{
    protected $fillable = [
        'shop_sale_id',
        'shop_product_id',
        'product_code',
        'barcode',
        'product_name',
        'sold_as_sub_unit',
        'sold_as_pack',
        'unit_label',
        'quantity',
        'base_quantity',
        'unit_price',
        'unit_cost',
        'discount_amount',
        'line_total',
        'line_cost',
        'line_profit',
    ];

    protected function casts(): array
    {
        return [
            'sold_as_sub_unit' => 'boolean',
            'sold_as_pack' => 'boolean',
            'quantity' => 'decimal:4',
            'base_quantity' => 'decimal:4',
            'unit_price' => 'decimal:2',
            'unit_cost' => 'decimal:2',
            'discount_amount' => 'decimal:2',
            'line_total' => 'decimal:2',
            'line_cost' => 'decimal:2',
            'line_profit' => 'decimal:2',
        ];
    }

    public function sale(): BelongsTo
    {
        return $this->belongsTo(ShopSale::class, 'shop_sale_id');
    }

    public function shopProduct(): BelongsTo
    {
        return $this->belongsTo(ShopProduct::class);
    }
}
