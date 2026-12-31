<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ShopStockMovement extends Model
{
    public const TYPE_STOCK_IN = 'stock_in';
    public const TYPE_SALE = 'sale';
    public const TYPE_DAMAGE = 'damage';
    public const TYPE_ADJUSTMENT = 'adjustment';
    public const TYPE_RETURN_OUT = 'return_out';
    public const TYPE_MERGE = 'merge';

    protected $fillable = [
        'user_id',
        'shop_product_id',
        'type',
        'quantity_change',
        'unit_price',
        'reference',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'quantity_change' => 'decimal:2',
            'unit_price' => 'decimal:2',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function shopProduct(): BelongsTo
    {
        return $this->belongsTo(ShopProduct::class);
    }
}
